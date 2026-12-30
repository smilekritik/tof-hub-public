import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { withGameDataLock } from '../game-data-lock';
import { forEachDiskBatch } from '../disk-batches';

test('Windows excludes deployment and a second data job, then releases the lock after failure', {skip:process.platform !== 'win32'}, async () => {
  const probe = () => spawnSync('powershell.exe', ['-NoProfile','-Command',
    "try { $p=[IO.Pipes.NamedPipeServerStream]::new('tof-hub-game-data-v1',[IO.Pipes.PipeDirection]::InOut,1); $p.Dispose() } catch { exit 2 }"
  ]).status;
  await assert.rejects(withGameDataLock(async () => {
    await assert.rejects(withGameDataLock(async () => assert.fail('overlap')), /Cannot reserve/);
    assert.equal(probe(), 2);
    throw new Error('job failed');
  }), /job failed/);
  assert.equal(probe(), 0);
});

test('disk batches cap outstanding operations and drain their workers on failure', async () => {
  let active = 0, max = 0;
  const seen = new Set<number>();
  await assert.rejects(forEachDiskBatch(Array.from({length: 256}, (_, i) => i), 32, async i => {
    if (i === 3) throw new Error('read error');
    max = Math.max(max, ++active);
    await new Promise<void>(resolve => setImmediate(resolve));
    seen.add(i);
    --active;
  }), /read error/);
  assert.equal(max, 2);
  assert.equal(active, 0);
  assert.ok(!seen.has(128));
});
