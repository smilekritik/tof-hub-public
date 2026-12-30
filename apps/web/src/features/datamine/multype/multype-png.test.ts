// @vitest-environment node
import {crc32, inflateSync} from 'node:zlib';
import {describe, expect, it} from 'vitest';
import {pngOutput, positionColumns} from './multype-png';
import {encodeBands} from './png-bands';

describe('Multype PNG layout', () => {
  it('improves resolution for broad tables while keeping the native fallback bounded', () => {
    const table = {width: 14900, height: 3800};
    const full = pngOutput(table, true);
    expect(full.width).toBeGreaterThan(16384);
    expect(full.width * full.height).toBeLessThanOrEqual(180_000_000);
    expect(pngOutput(table, false).width).toBeLessThanOrEqual(16384);
    expect(pngOutput({width: 700, height: 320}, true).scale).toBe(3);
  });

  it('encodes a continuous RGB image including the last partial strip', async () => {
    const width = 2000, height = 1001;
    const starts: number[] = [];
    const file = await encodeBands(width, height, (y, rows) => {
      starts.push(y);
      const pixels = new Uint8ClampedArray(width * rows * 4);
      pixels.set([12, 34, 56, 255], pixels.length - 4);
      return pixels;
    });
    expect(starts).toEqual([0, 1000]);
    const data = Buffer.from(await file.arrayBuffer());
    expect(data.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
    const parts: Buffer[] = [];
    for (let i = 8; i < data.length;) {
      const end = i + 8 + data.readUInt32BE(i);
      expect(data.readUInt32BE(end)).toBe(crc32(data.subarray(i + 4, end)));
      if (data.toString('ascii', i + 4, i + 8) === 'IDAT') parts.push(data.subarray(i + 8, end));
      i = end + 4;
    }
    const pixels = inflateSync(Buffer.concat(parts));
    const stride = 1 + width * 3;
    expect(pixels.length).toBe(height * stride);
    expect([...pixels.subarray(1000 * stride - 3, 1000 * stride + 1)]).toEqual([12, 34, 56, 0]);
    expect([...pixels.subarray(-3)]).toEqual([12, 34, 56]);
  });
  it('keeps the calculator grid aligned including shorter columns', () => {
    const layout = positionColumns([[{height: 45}], [{height: 60}, {height: 72}]]);
    expect(layout.wrap).toBe(false);
    expect(layout.blocks[0].y).toBe(layout.blocks[1].y);
    expect(layout.blocks[0].x).toBeLessThan(layout.blocks[1].x);
  });

  it('retains the entire scan in order, splitting long columns only between cells', () => {
    const columns = Array.from({length: 329}, (_, i) =>
      Array.from({length: i ? 31 : 483}, (_, j) => ({id: i + '/' + j, height: j % 3 ? 48 : 64})));
    const layout = positionColumns(columns);
    expect(layout.wrap).toBe(true);
    expect(layout.blocks.filter(block => block.index === 0).length).toBeGreaterThan(1);
    expect(layout.blocks.flatMap(block => block.rows)).toEqual(columns.flat());
    const bottoms = new Map<number, number>();
    for (const block of layout.blocks) {
      expect(block.y).toBeGreaterThanOrEqual(bottoms.get(block.x) ?? 0);
      expect(block.y + block.height).toBeLessThan(layout.height);
      bottoms.set(block.x, block.y + block.height);
    }
  });
});
