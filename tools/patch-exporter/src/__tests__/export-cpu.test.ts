import assert from 'node:assert/strict';
import { it } from 'node:test';
import { exportCpu } from '../export-cpu';

it('reserves the first two logical CPUs where possible and never wraps a Windows mask', () => {
  assert.deepEqual(exportCpu(1), { jobs: 1, mask: '1' });
  assert.deepEqual(exportCpu(2), { jobs: 1, mask: '2' });
  assert.deepEqual(exportCpu(3), { jobs: 1, mask: '4' });
  assert.deepEqual(exportCpu(16), { jobs: 14, mask: 'FFFC' });
  assert.deepEqual(exportCpu(64), { jobs: 62, mask: 'FFFFFFFFFFFFFFFC' });
  assert.deepEqual(exportCpu(96), { jobs: 94, mask: null });
});
