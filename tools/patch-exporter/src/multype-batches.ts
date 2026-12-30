import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { shardExportPaths, type UnrealExporterConfig } from './selective-list';
import { forEachDiskBatch } from './disk-batches';

import type { GameClientVersionInfo } from './discovery';

// Discovery timestamps describe the invocation, not the installed build.
export function multypeBuildId({ version, appVersion, branch, section, clientName, hash }: GameClientVersionInfo) {
  return createHash('sha256').update(JSON.stringify([version, appVersion, branch, section, clientName, hash])).digest('hex');
}

// Each native call mounts the game once. Keep only one scratch partition and
// promote by rename on the same volume so payloads are never copied twice.
export async function extractMultypeBatches(
  config: UnrealExporterConfig, version: string, run: (file: string) => Promise<void>,
  count = 16, cooldown = 5000,
) {
  const root = config.OutputPath;
  const dir = path.join(root, '.config');
  const state = path.join(dir, 'multype-progress.txt');
  const scratch = root + '.pending';
  const parts = shardExportPaths(config.ExportPaths, count);
  const identity = createHash('sha256').update(JSON.stringify([version, config.GamePath, parts])).digest('hex');
  const saved = fs.existsSync(state) ? JSON.parse(fs.readFileSync(state, 'utf8')) : {identity, counts: []};
  if (saved.identity !== identity || !Array.isArray(saved.counts) || saved.counts.length > count ||
      !saved.counts.every((n: number) => Number.isSafeInteger(n) && n > 0)) {
    throw Error('Incompatible Multype checkpoint. Select a fresh output directory.');
  }
  if (!fs.existsSync(state)) {
    if (fs.readdirSync(root).some(name => name !== '.config')) throw Error('Multype needs a fresh output directory.');
    fs.writeFileSync(state, JSON.stringify(saved), {flag: 'wx'});
  }
  for (let index = saved.counts.length; index < count; index++) {
    console.log('[Multype] Partition', index + 1, '/', count);
    const file = path.join(dir, 'partition.json');
    const partial = fs.existsSync(scratch);
    if (partial) {
      // Never count leftovers as success on an interrupted retry.
      fs.renameSync(scratch, scratch + '.interrupted-' + Date.now());
    }
    fs.mkdirSync(scratch);
    fs.writeFileSync(file, JSON.stringify({...config, OutputPath:scratch, ExportPaths:parts[index]}));
    await run(file);
    const files = fs.readdirSync(scratch, {recursive:true, withFileTypes:true}).filter(f => f.isFile());
    if (!files.some(f => f.name.toLowerCase().endsWith('.json'))) throw Error('Empty Multype partition. No checkpoint advanced.');
    const created = new Set<string>();
    await forEachDiskBatch(files, 1, async entry => {
      const relative = path.relative(scratch, entry.parentPath);
      if (!/^(Hotta|Engine)([/\\]|$)/i.test(relative)) throw Error('Unexpected Multype output folder');
      const dest = path.join(root, relative);
      if (!created.has(dest)) {
        fs.mkdirSync(dest, {recursive:true});
        created.add(dest);
      }
      await fs.promises.rename(path.join(entry.parentPath, entry.name), path.join(dest, entry.name));
    });
    saved.counts.push(files.filter(f => f.name.toLowerCase().endsWith('.json')).length);
    fs.writeFileSync(state + '.tmp', JSON.stringify(saved));
    fs.renameSync(state + '.tmp', state);
    fs.rmSync(scratch, {recursive:true});
    if (index + 1 < count) await sleep(cooldown);
  }
  const expected = saved.counts.reduce((a: number, b: number) => a + b, 0);
  let actual = 0;
  for (const folder of ['Hotta','Engine']) {
    const target = path.join(root, folder);
    if (fs.existsSync(target)) for (const name of fs.readdirSync(target, {recursive:true, encoding:'utf8'})) {
      if (name.toLowerCase().endsWith('.json')) actual++;
    }
  }
  if (actual !== expected) throw Error('Incomplete Multype tree. Use a fresh output directory.');
}
