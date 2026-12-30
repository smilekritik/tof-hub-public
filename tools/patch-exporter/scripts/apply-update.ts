import {collectArchiveEntries} from '../src/archive';
import {forEachDiskBatch} from '../src/disk-batches';
import { withGameDataLock } from '../src/game-data-lock';
import {readSimulacraSnapshot, updateSimulacraHistory} from './simulacra-history';
import {encounterForecasts} from './encounter-forecast';
import {updateOowForecast} from './oow-forecast';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { hashTree, MANIFEST_NAME, type UpdateManifest } from '../src/release-package';
import { checkCatalog, readCatalog } from '../src/catalog-check';
import {readCosmeticJournal, updateCosmeticJournal} from '../../../scripts/generators/update-cosmetic-discoveries';

/**
 * Applies a tof-update-* release to this repository: a release folder (the exporter's default)
 * or a tof-update-*.zip (`--zip`). Its entries are apps/web/public/... plus maintainer reports at
 * tools/patch-exporter/pre-release/; public files listed under `deleted` are removed.
 *
 *   pnpm --filter @tof-hub/tof-exporter apply-update -- <tof-update-* folder or .zip>
 *
 * Copying the folder (or extracting the ZIP) by hand with "replace" works too; it only leaves deleted files behind.
 */
const repoRoot = path.resolve(__dirname, '../../..');
const localDeploy = path.join(repoRoot, 'local-deploy');
const deployedManifest = path.join(localDeploy, MANIFEST_NAME);
const fileKey = (name: string) => process.platform === 'win32' ? name.toLowerCase() : name;

async function latestRelease(): Promise<string> {
  const output = path.join(repoRoot, 'tools/patch-exporter/dist/output');
  const candidates = fs.readdirSync(output, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && entry.name.startsWith('tof-update-'))
    .map(entry => path.join(output, entry.name))
    .map(dir => ({ dir, time: fs.statSync(path.join(dir, MANIFEST_NAME), { throwIfNoEntry: false })?.mtimeMs ?? 0 }))
    .filter(entry => entry.time > 0)
    .sort((a, b) => b.time - a.time);
  const release = candidates[0]?.dir;
  if (!release) throw new Error('No update folder found. Run the game exporter first.');
  console.log('Checking update:', release);
  const target: UpdateManifest = JSON.parse(fs.readFileSync(path.join(release, MANIFEST_NAME), 'utf8'));
  const previous: UpdateManifest | undefined = target.kind === 'delta' && fs.existsSync(deployedManifest)
    ? JSON.parse(fs.readFileSync(deployedManifest, 'utf8')) : undefined;
  if (!target.gameVersion || !Object.keys(target.files).length) throw new Error('Incomplete update manifest.');
  // A full release resets a stale baseline without inferring any deletions.
  if (target.kind === 'full') {
    if (target.packed !== Object.keys(target.files).length || target.deleted?.length) {
      throw new Error('Full updates must include every file and cannot declare deletions.');
    }
  } else if (target.kind !== 'delta' || !previous) {
    throw new Error('Missing update baseline. Rebuild the update with the game exporter.');
  }
  console.log('Checking SHA-256 before applying', previous?.gameVersion ?? 'full package', '->', target.gameVersion);
  const publicDir = 'apps/web/public';
  const currentDir = path.join(repoRoot, publicDir);
  checkCatalog(readCatalog(currentDir), readCatalog(path.join(release, publicDir), currentDir),
    process.argv.includes('--allow-catalog-removals'));
  const packed = await hashTree(path.join(release, publicDir), 2);
  if (Object.keys(packed).length !== target.packed) throw new Error('Incomplete update folder. Wait for export to finish.');
  const deleted = new Set(target.deleted ?? []);
  const retained = new Set(Object.keys(target.files).map(fileKey));
  if (retained.size !== Object.keys(target.files).length) throw new Error('Conflicting file names in update.');
  const needed = new Set([...deleted, ...Object.keys(target.files).filter(name => !packed[name])].map(fileKey));
  const current = await hashTree(currentDir, 2, (done, total) => {
    if (done % 5000 === 0 || done === total) console.log(`Checking project files: ${done}/${total}`);
  }, name => needed.has(fileKey(name)));
  const actual = new Map(Object.keys(current).map(name => [fileKey(name), current[name]]));
  for (const name of Object.keys(packed)) {
    if (!Object.hasOwn(target.files, name)) throw new Error('Unexpected update file: ' + name);
  }
  for (const [name, file] of Object.entries(target.files)) {
    if ((packed[name] ?? actual.get(fileKey(name)))?.sha256 !== file.sha256 || deleted.has(name)) {
      throw new Error('Update does not match this project. Run the game exporter again. File: ' + name);
    }
  }
  for (const name of deleted) {
    if (retained.has(fileKey(name))) continue;
    if (!fs.existsSync(path.join(repoRoot, publicDir, name))) continue;
    const existing = actual.get(fileKey(name));
    if (!existing || existing.sha256 !== previous?.files[name]?.sha256) {
      throw new Error('Refusing to remove an unmanaged or modified file: ' + name);
    }
  }
  for (const name of Object.keys(previous?.files ?? {})) {
    if (!target.files[name] && !deleted.has(name) && fs.existsSync(path.join(repoRoot, publicDir, name))) {
      throw new Error('Wrong update baseline. Run the game exporter again. File: ' + name);
    }
  }
  return release;
}

async function apply(release: string, local: boolean) {
  const fromFolder = fs.statSync(release).isDirectory();
  let manifestPath: string;
  if (fromFolder) {
    // The manifest stays in the release folder; everything else is copied over the repository root.
    manifestPath = path.join(path.resolve(release), 'tof-update-manifest.json');
    if (!fs.existsSync(manifestPath)) throw new Error(`${release} has no tof-update-manifest.json.`);
    const entries = local ? ['apps/web/public', 'tools/patch-exporter/pre-release'] : fs.readdirSync(release);
    for (const name of entries) {
      const source = path.join(release, name);
      if (name === MANIFEST_NAME || !fs.existsSync(source)) continue;
      if (local && name === 'apps/web/public') {
        const entries = collectArchiveEntries(source);
        await forEachDiskBatch(entries, 1, async entry => {
          const from = entry.source;
          const target = path.join(repoRoot, name, entry.name);
          await fs.promises.mkdir(path.dirname(target), {recursive:true});
          await fs.promises.copyFile(from, target);
        });
      } else {
        fs.cpSync(source, path.join(repoRoot, name), { recursive: true, force: true });
      }
    }
  } else {
    // Windows 10+ ships bsdtar, which reads ZIP (including ZIP64).
    execFileSync('tar', ['-xf', path.resolve(release), '-C', repoRoot], { stdio: 'inherit' });
    manifestPath = path.join(repoRoot, 'tof-update-manifest.json');
  }
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const retained = new Map(Object.keys(manifest.files).map(name => [fileKey(name), name]));
  if (process.platform === 'win32') {
    // Preserve the manifest spelling for subsequent deployment to case-sensitive hosts.
    const root = path.join(repoRoot, 'apps/web/public');
    for (const file of fs.readdirSync(root, { recursive: true, encoding: 'utf8' })) {
      const name = file.split(path.sep).join('/');
      const expected = retained.get(fileKey(name));
      if (expected && expected !== name && path.dirname(name) === path.dirname(expected)) {
        fs.renameSync(path.join(root, name), path.join(root, expected));
      }
    }
  }
  let removed = 0;
  for (const name of manifest.deleted ?? []) {
    // A case-only rename aliases the newly copied file on Windows.
    if (retained.has(fileKey(name))) continue;
    const file = path.join(repoRoot, 'apps', 'web', 'public', ...String(name).split('/'));
    if (!file.startsWith(path.join(repoRoot, 'apps', 'web', 'public'))) continue;
    if (fs.existsSync(file)) {
      fs.rmSync(file);
      removed++;
    }
  }
  // Keep generated update metadata with the local deployment output, not in the workspace root.
  fs.mkdirSync(localDeploy, { recursive: true });
  if (fromFolder) fs.copyFileSync(manifestPath, deployedManifest);
  else fs.renameSync(manifestPath, deployedManifest);
  console.log(`Applied ${manifest.kind} update ${manifest.gameVersion ?? ''}: ${manifest.packed} files written, ${removed} removed.`);
}

async function main() {
  const local = process.argv[2] === '--latest';
  const release = local ? await latestRelease() : process.argv[2];
  if (!release || !fs.existsSync(release)) throw new Error('Usage: apply-update <tof-update-* folder or .zip | --latest>');
  const dataRoot = path.join(repoRoot, 'apps/web/public/game-data');
  const before = readSimulacraSnapshot(dataRoot);
  const previous = readCosmeticJournal(dataRoot);
  await apply(release, local);
  updateCosmeticJournal(dataRoot, previous);
  updateSimulacraHistory(dataRoot, before);
  try {
    updateOowForecast(dataRoot, localDeploy);
  } catch (error) {
    console.warn('[OoW] Optional forecast failed:', error instanceof Error ? error.message : error);
  }
  await encounterForecasts(false);
}

withGameDataLock(main).catch(error => {
  console.error('[ERROR]', error.message);
  process.exitCode = 1;
});
