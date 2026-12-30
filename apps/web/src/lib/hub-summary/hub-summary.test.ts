import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { gameAsset } from '@tof-hub/game-assets';
import type { HubSummary } from './types';

// Invariants of the generated hub summary (scripts/generators/build-hub-summary.cjs).
const publicDir = path.resolve(import.meta.dirname, '../../../public');
const summary = JSON.parse(
  readFileSync(path.join(publicDir, 'game-data/hub-summary.json'), 'utf8')
) as HubSummary & { sources: Record<string, { sha256: string }> };

describe('hub summary data', () => {
  it('records the current content of its generated inputs', () => {
    const sources = Object.entries(summary.sources);
    expect(sources.length).toBeGreaterThan(0);
    for (const [name, { sha256 }] of sources) {
      const file = name.startsWith('src/')
        ? path.join(publicDir, '..', name)
        : path.join(publicDir, name.replace(/^public\//, ''));
      const hash = createHash('sha256').update(readFileSync(file)).digest('hex');
      expect(hash, name).toBe(sha256);
    }
  });

  it('counts all Multype memberships using the same snapshot as the table', () => {
    const scan = JSON.parse(readFileSync(path.join(publicDir, '../src/features/datamine/multype/generated/snapshot.json'), 'utf8'));
    const mapping: Record<string, Record<string, string[]>> = scan.mapping;
    const entries = Object.values(mapping).flatMap(group => Object.values(group)).flat();
    expect(summary.datamine.counts.multype).toBe(entries.length);
  });

  it('shows three different simulacra with the latest Altered one per server', () => {
    for (const mode of ['gacha', 'mmo'] as const) {
      const slots = summary.info.simulacra[mode];
      expect(slots).toHaveLength(3);
      expect(new Set(slots.map((slot) => slot.slug)).size).toBe(3);
      expect(slots[0]!.slot).toBe('latest');
      expect(slots[1]!.slot).toBe('previous');
      // The third slot is the latest Altered simulacrum unless it already holds one of the first two.
      const third = slots[2]!;
      if (third.slot === 'altered') expect(third.element).toBe('Altered');
      else expect(slots.slice(0, 2).some((slot) => slot.element === 'Altered')).toBe(true);
    }
  });

  it('keeps every FCE boss for the hub picker in ladder order', () => {
    const dataRoot = path.join(publicDir, 'game-data');
    const {standard} = JSON.parse(readFileSync(path.join(dataRoot, 'fce-cards.json'), 'utf8')) as {
      standard: Array<{slug: string; order: number; displayWebpUrl?: string; art?: string; preview?: string}>;
    };
    const orderedSlugs = standard.sort((a, b) => a.order - b.order).map(boss => boss.slug);
    expect(summary.datamine.counts.fce).toBe(orderedSlugs.length);
    expect(summary.datamine.fce.bosses.map(boss => boss.slug)).toEqual(orderedSlugs);
    const runtime = JSON.parse(readFileSync(path.join(dataRoot, 'runtime/hub-summary.json'), 'utf8')) as HubSummary;
    expect(runtime.datamine.fce).toEqual(summary.datamine.fce);
    expect(runtime.datamine.counts.fce).toBe(orderedSlugs.length);
    const mainHub = JSON.parse(readFileSync(path.join(dataRoot, 'main-hub.json'), 'utf8'));
    const runtimeMainHub = JSON.parse(readFileSync(path.join(dataRoot, 'runtime/main-hub.json'), 'utf8'));
    expect(runtimeMainHub).toEqual(mainHub);
    const latest = standard.at(-1)!;
    expect(mainHub.art.datamine).toBe(gameAsset(latest.displayWebpUrl || latest.art || latest.preview || ''));
    expect(summary.datamine.fce.bosses.every((boss) => boss.mechanic.en)).toBe(true);
  });

  it('plots ascending curves with the section page metrics', () => {
    for (const curve of [summary.datamine.bygone.curve, summary.datamine.seq.curve]) {
      const xs = curve.map(([x]) => x);
      expect(xs).toEqual([...xs].sort((a, b) => a - b));
    }
    expect(summary.datamine.bygone.curve.at(-1)![0]).toBe(summary.datamine.counts.bygone);
  });

  it('describes the final floor of every listed OOW season', () => {
    for (const mode of ['gacha', 'mmo'] as const) {
      for (const season of summary.datamine.oow[mode].seasons) {
        if (!season.finalFloor) continue;
        expect(season.finalFloor.floor).toBe(season.floorCount);
      }
    }
  });
});
