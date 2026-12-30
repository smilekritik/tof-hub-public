import os from 'node:os';

// A Windows affinity mask covers one processor group. On larger hosts
// keep the worker budget without pinning the process to a single group.
export function exportCpu(count = os.availableParallelism()) {
  const jobs = Math.max(1, count - 2);
  const mask = count > 64 ? null : (((1n << BigInt(jobs)) - 1n) << BigInt(count - jobs)).toString(16).toUpperCase();
  return { jobs, mask };
}
