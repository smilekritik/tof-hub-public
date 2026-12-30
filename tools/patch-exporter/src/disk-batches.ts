import { setTimeout as sleep } from 'node:timers/promises';

// Limit outstanding filesystem operations independently of CPU-bound workers.
// Batch wall time includes device queues, filesystem filters and large files.
export async function forEachDiskBatch<T>(entries: readonly T[], jobs: number, visit: (entry: T) => Promise<void>) {
  const batchSize = 128;
  let workers = Math.min(jobs, 2);
  for (let start = 0; start < entries.length; start += batchSize) {
    const end = Math.min(start + batchSize, entries.length);
    let next = start;
    const began = performance.now();
    const results = await Promise.allSettled(Array.from({length: workers}, async () => {
      while (next < end) await visit(entries[next++]);
    }));
    for (const result of results) if (result.status === 'rejected') throw result.reason;
    if (end === entries.length) break;
    const elapsed = performance.now() - began;
    workers = elapsed > 1000 ? 1 : Math.min(jobs, 2);
    await sleep(Math.min(2000, Math.max(25, elapsed / 4)));
  }
}
