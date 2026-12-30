import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { once } from 'node:events';

// One OS-owned lock across checkouts. No stale marker after a crash or reboot.
// The Windows deployment controller opens the same pipe with one instance.
export async function withGameDataLock<T>(work: () => Promise<T>): Promise<T> {
  if (process.platform !== 'win32') return work();
  const lock = createServer(socket => socket.destroy());
  try {
    lock.listen('\\\\.\\pipe\\tof-hub-game-data-v1');
    await once(lock, 'listening');
  } catch (error) {
    throw new Error('Cannot reserve game data I/O. Finish export, Multype, apply or deployment first.', { cause: error });
  }
  try {
    // A native child may survive an abrupt termination of its Node parent.
    const list = execFileSync(join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tasklist.exe'),
      ['/FI', 'IMAGENAME eq UnrealExporter.exe', '/FO', 'CSV', '/NH'],
      { windowsHide: true, encoding: 'utf8', timeout: 10000 });
    if (/^"UnrealExporter\.exe",/im.test(list)) throw Error('UnrealExporter is still running. Wait for it to finish.');
    return await work();
  } finally {
    await new Promise<void>(resolve => lock.close(() => resolve()));
  }
}
