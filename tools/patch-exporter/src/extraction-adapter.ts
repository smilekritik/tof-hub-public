import { extractMultypeBatches, multypeBuildId } from './multype-batches';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  compactExportPaths,
  type ExportMode,
  generateUnrealExporterConfig,
  loadExportRules,
  shardExportPaths,
  type UnrealExporterConfig,
  validateExportRequirements,
  type ExportValidationReport,
} from './selective-list';
import { type GameDiscoveryResult, detectGameRegion } from './discovery';
import { type ProcessRunner, DefaultProcessRunner } from './process-runner';
import { assertSafeInputOutputPaths } from './path-guards';

export interface ExtractionAdapterOptions {
  discovery: GameDiscoveryResult;
  outputDir: string;
  mode: ExportMode;
  aesKey?: string;
  unrealExporterExePath?: string;
  processRunner?: ProcessRunner;
  imageIgnoreList?: string[];
  customRulesPath?: string;
  timeoutMs?: number;
  skipSnapshotCheck?: boolean;
  workers?: number;
}

export interface ExtractionAdapterResult {
  success: boolean;
  outputDir: string;
  mode: ExportMode;
  configFilePath: string;
  copiedMappingFiles: string[];
  versionFile: string;
  validationReport: ExportValidationReport;
  durationMs: number;
}

/**
 * Finds UnrealExporter.exe binary.
 */
export function findUnrealExporterExecutable(candidateRoot?: string): string {
  const roots = [
    candidateRoot,
    path.resolve(__dirname, '../bin'),
    path.resolve(__dirname, '../../bin'),
    path.resolve(process.cwd(), 'tools/patch-exporter/bin'),
    path.resolve(process.cwd(), 'bin'),
  ].filter(Boolean) as string[];

  for (const root of roots) {
    const directExe = path.join(root, 'UnrealExporter.exe');
    if (fs.existsSync(directExe)) {
      return directExe;
    }
  }

  // Fallback to tools/patch-exporter/bin/UnrealExporter.exe
  return path.resolve(process.cwd(), 'tools/patch-exporter/bin/UnrealExporter.exe');
}

function extractionWorkerCount(options: ExtractionAdapterOptions): number {
  const requested = options.workers ?? (process.env.TOF_EXTRACT_WORKERS === undefined
    ? undefined : Number(process.env.TOF_EXTRACT_WORKERS));
  if (requested !== undefined && (!Number.isInteger(requested) || requested < 1 || requested > 8)) {
    throw new Error('Extraction workers must be an integer from 1 to 8.');
  }
  if (requested !== undefined) return requested;
  if (options.customRulesPath || options.mode !== 'Pic') return 1;
  // Each instance independently mounts the game index and has its own
  // texture decoder and .NET worker pool.
  return Math.max(1, Math.min(2, Math.floor(os.availableParallelism() / 4), Math.floor(os.freemem() / (4 * 1024 ** 3))));
}

function moveExportedFiles(source: string, target: string, files: fs.Dirent[]): void {
  const created = new Set<string>();
  for (const file of files) {
    const relativeDir = path.relative(source, file.parentPath);
    const targetDir = path.join(target, relativeDir);
    if (!created.has(targetDir)) {
      fs.mkdirSync(targetDir, { recursive: true });
      created.add(targetDir);
    }
    fs.renameSync(path.join(file.parentPath, file.name), path.join(targetDir, file.name));
  }
}

/**
 * Orchestrates game data extraction via UnrealExporter.
 */
export async function runExtractionAdapter(
  options: ExtractionAdapterOptions
): Promise<ExtractionAdapterResult> {
  const workers = extractionWorkerCount(options);
  const { canonicalOutput } = assertSafeInputOutputPaths(options.discovery.gamePath, options.outputDir);
  if (options.mode !== 'Full') return extractOnce(options, canonicalOutput, workers);

  // An old file must never satisfy a requirement for this run, even on a zero exit.
  const parent = path.dirname(canonicalOutput);
  fs.mkdirSync(parent, { recursive: true });
  const attempt = async (count: number) => {
    const scratch = fs.mkdtempSync(path.join(parent, '.extract-'));
    try {
      return await extractOnce(options, scratch, count, canonicalOutput);
    } catch (error) {
      fs.rmSync(scratch, { recursive: true, force: true });
      throw error;
    }
  };
  let result: ExtractionAdapterResult;
  if (workers > 1) {
    try {
      result = await attempt(workers);
      if (!result.success) {
        fs.rmSync(result.outputDir, { recursive: true, force: true });
        throw new Error(result.validationReport.results.filter(r => !r.found).map(r => r.label).join(', '));
      }
    } catch (error) {
      console.warn('[EXTRACT] Parallel extraction incomplete. Retrying with one process.', String(error));
      result = await attempt(1);
    }
  } else {
    result = await attempt(1);
  }
  if (!result.success) return result;

  const fresh = result.outputDir;
  const configFilePath = path.join(canonicalOutput, '.config/current-export-run.json');
  // Keep arbitrary prior output intact. Never recursively remove a caller-supplied directory.
  const backup = fresh + '-previous';
  const previous = fs.existsSync(canonicalOutput);
  if (previous) fs.renameSync(canonicalOutput, backup);
  try {
    fs.renameSync(fresh, canonicalOutput);
  } catch (error) {
    if (previous) fs.renameSync(backup, canonicalOutput);
    throw error;
  }
  if (previous) {
    if (fs.readdirSync(backup).length === 0) fs.rmdirSync(backup);
    else console.log('[EXTRACT] Previous raw export saved at', backup);
  }
  return { ...result, outputDir: canonicalOutput, configFilePath,
    versionFile: path.join(canonicalOutput, 'export-version.json') };
}

async function extractOnce(options: ExtractionAdapterOptions, canonicalOutput: string, workers: number, destination = canonicalOutput): Promise<ExtractionAdapterResult> {
  const startTime = Date.now();
  const runner = options.processRunner ?? new DefaultProcessRunner();
  if (!fs.existsSync(canonicalOutput)) {
    fs.mkdirSync(canonicalOutput, { recursive: true });
  }

  // 1. Snapshot check for Pic mode (legacy parity: RUN_EXPORT_PIC requires previous text snapshot)
  if (options.mode === 'Pic' && !options.skipSnapshotCheck) {
    const hasPriorText =
      fs.existsSync(path.join(canonicalOutput, 'export-version.json')) ||
      fs.existsSync(path.join(canonicalOutput, 'text-manifest.json')) ||
      fs.existsSync(path.join(canonicalOutput, 'Hotta/Content/Localization/Game/en/Game.json')) ||
      fs.existsSync(path.join(canonicalOutput, 'MappingItemId.json'));
    if (!hasPriorText) {
      console.warn(
        `[WARNING] Pic mode requested but no prior text snapshot found in "${canonicalOutput}". For complete datamine generation, Text mode should be exported first.`
      );
    }
  }

  // Generate the UnrealExporter configuration.
  const rulesConfig = loadExportRules(options.customRulesPath);
  const region = detectGameRegion(options.discovery.versionInfo, options.discovery.gamePath);
  const aesKey = options.aesKey || rulesConfig.regionAesKeys?.[region] || rulesConfig.defaultAesKey;
  console.log(`[EXTRACT] Client region: ${region} (${options.discovery.versionInfo.branch}).`);
  const exporterConfig = generateUnrealExporterConfig({
    gamePaksPath: options.discovery.paksDir,
    outputPath: canonicalOutput,
    mode: options.mode,
    aesKey,
    rulesConfig,
    ignoredImagePaths: options.imageIgnoreList,
  });
  const originalPaths = exporterConfig.ExportPaths;
  // Arbitrary custom .NET rules retain their original matching semantics.
  const compactPaths = options.customRulesPath && workers === 1 ? originalPaths : compactExportPaths(originalPaths);
  exporterConfig.ExportPaths = compactPaths;

  const configDir = path.join(canonicalOutput, '.config');
  if (!fs.existsSync(configDir)) {
    fs.mkdirSync(configDir, { recursive: true });
  }
  const configFilePath = path.join(configDir, 'current-export-run.json');
  fs.writeFileSync(configFilePath, JSON.stringify(exporterConfig, null, 2), 'utf8');

  const exporterExe = options.unrealExporterExePath || findUnrealExporterExecutable();

  const exportWithConfig = async (file: string) => {
    const result = await runner.run(exporterExe, [file], {
      cwd: path.dirname(exporterExe),
      timeoutMs: options.timeoutMs,
      ...(options.mode === 'AdvancedMultype' ? {env: {...process.env, DOTNET_PROCESSOR_COUNT: '2'}} : {}),
      // v2.0.0 accesses Windows console handles. Pipes can cause it to quit with exit 0.
      ...(process.platform === 'win32' ? { stdio: 'inherit' as const, windowsHide: false } : {}),
    });
    if (result.exitCode !== 0 || /^\s*Error:/im.test(`${result.stdout}\n${result.stderr}`)) {
      throw new Error(`UnrealExporter failed with exit code ${result.exitCode}: ${result.stderr || result.stdout}`);
    }
  };
  if (options.mode === 'AdvancedMultype') {
    await extractMultypeBatches(exporterConfig, multypeBuildId(options.discovery.versionInfo), exportWithConfig);
  } else if (workers > 1 && compactPaths.length > 0 && compactPaths !== originalPaths) {
    const scratch = fs.mkdtempSync(path.join(configDir, 'parallel-'));
    try {
      const extractShard = async (ExportPaths: string[], name: string) => {
        const OutputPath = path.join(scratch, name);
        fs.mkdirSync(OutputPath);
        const config: UnrealExporterConfig = { ...exporterConfig, OutputPath, ExportPaths, ConfigTitle: `${exporterConfig.ConfigTitle} [${name}]` };
        const file = path.join(scratch, `${name}.json`);
        fs.writeFileSync(file, JSON.stringify(config), 'utf8');
        await exportWithConfig(file);
        const files = fs.readdirSync(OutputPath, { recursive: true, withFileTypes: true }).filter(entry => entry.isFile());
        return { OutputPath, files };
      };
      const shards = shardExportPaths(compactPaths, workers);
      console.log(`[EXTRACT] ${originalPaths.length} rules → ${compactPaths.length} regexes, ${workers} UnrealExporter processes.`);
      const results = await Promise.allSettled(shards.map((patterns, index) => extractShard(patterns, `shard-${index + 1}`)));
      let complete = results.map(result => {
        if (result.status === 'rejected') throw result.reason;
        return result.value;
      });
      if (options.mode === 'Full' && complete.some(shard => !shard.files.length)) throw new Error('Empty export partition.');
      // A shard can exit 0 on a fatal console error. Fresh output also
      // keeps a previous run's files from masking an empty worker.
      if (complete.some(({ files }) => files.length === 0)) {
        console.log('[EXTRACT] A worker produced no files. Retrying with one UnrealExporter process.');
        const fallback = await extractShard(compactPaths, 'single');
        if (fallback.files.length === 0) throw new Error('UnrealExporter produced no files. Check its native console output.');
        complete = [fallback];
      }
      for (const { OutputPath, files } of complete) moveExportedFiles(OutputPath, canonicalOutput, files);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  } else {
    await exportWithConfig(configFilePath);
    if (options.mode === 'Full' && fs.readdirSync(canonicalOutput).every(name => name === '.config')) {
      throw new Error('UnrealExporter produced no files. Check its native console output.');
    }
  }

  // Stamp the export only after extraction has succeeded.
  const copiedMappingFiles: string[] = [];
  if (options.discovery.configDir) {
    for (const mappingFile of options.discovery.mappingFiles) {
      const source = path.join(options.discovery.configDir, mappingFile);
      if (fs.existsSync(source)) {
        fs.copyFileSync(source, path.join(canonicalOutput, mappingFile));
        copiedMappingFiles.push(mappingFile);
      }
    }
  }
  const versionFile = path.join(canonicalOutput, 'export-version.json');
  fs.writeFileSync(versionFile, JSON.stringify(options.discovery.versionInfo, null, 2), 'utf8');
  if (options.discovery.versionInfo.sourceFile && fs.existsSync(options.discovery.versionInfo.sourceFile)) {
    fs.copyFileSync(options.discovery.versionInfo.sourceFile, path.join(canonicalOutput, 'config.xml'));
  }

  const validationReport = validateExportRequirements(canonicalOutput, options.mode, rulesConfig);

  const reportedOutput = validationReport.valid ? destination : canonicalOutput;
  validationReport.targetDir = reportedOutput;
  if (reportedOutput !== canonicalOutput) {
    fs.writeFileSync(configFilePath, JSON.stringify({ ...exporterConfig, OutputPath: reportedOutput }, null, 2));
  }
  const reportTextLines = [
    `Tower of Fantasy Datamine Export Validation (${options.mode} Mode)`,
    `Timestamp: ${validationReport.timestamp}`,
    `Target Directory: ${reportedOutput}`,
    `Status: ${validationReport.valid ? 'PASSED' : 'FAILED'} (${validationReport.passedChecks}/${validationReport.totalChecks} checks passed)`,
    '',
    ...validationReport.results.map((r) => `[${r.found ? 'OK' : 'MISSING'}] ${r.label}: ${r.detail}`),
  ];

  fs.writeFileSync(
    path.join(canonicalOutput, 'export-validation.txt'),
    reportTextLines.join('\n'),
    'utf8'
  );
  fs.writeFileSync(
    path.join(canonicalOutput, 'export-validation.json'),
    JSON.stringify(validationReport, null, 2),
    'utf8'
  );

  const runSummary = {
    timestamp: validationReport.timestamp,
    mode: options.mode,
    gamePath: options.discovery.gamePath,
    discoverySource: options.discovery.sourceType,
    clientVersion: options.discovery.versionInfo.version,
    clientBranch: options.discovery.versionInfo.branch,
    clientName: options.discovery.versionInfo.clientName,
    outputDir: reportedOutput,
    copiedMappingFiles,
    validationPassed: validationReport.valid,
    durationMs: Date.now() - startTime,
  };
  fs.writeFileSync(
    path.join(canonicalOutput, 'export-run-summary.json'),
    JSON.stringify(runSummary, null, 2),
    'utf8'
  );

  return {
    success: validationReport.valid,
    outputDir: canonicalOutput,
    mode: options.mode,
    configFilePath,
    copiedMappingFiles,
    versionFile,
    validationReport,
    durationMs: Date.now() - startTime,
  };
}
