import {mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {readCosmeticJournal, updateCosmeticJournal} from '../../scripts/generators/update-cosmetic-discoveries';
import {expect, it} from 'vitest';
import {newCosmeticKeys, observeCosmetics} from '../../packages/game-domain/src/cosmetic-discoveries';

it('marks first catalog observations, not reorders, translations, shared IDs or returning items', () => {
  const title = {id: 'same', category: 'titles'};
  const frame = {id: 'same', category: 'frames'};
  const base = observeCosmetics([title], null);
  expect(newCosmeticKeys([title], base)).toEqual([]);
  const next = observeCosmetics([title, frame], '6.6.0', base);
  expect(newCosmeticKeys([frame, title], next)).toEqual(['frames:same']);
  expect(observeCosmetics([{...frame}, title], '6.6.1', next)).toBe(next);
  const sticker = {id: 'one', category: 'stickers'};
  const hotfix = observeCosmetics([title, sticker, frame], '6.6.1', next);
  expect(newCosmeticKeys([title, sticker, frame], hotfix)).toEqual(['frames:same', 'stickers:one']);
  const missing = observeCosmetics([sticker], '6.6.2', hotfix);
  expect(newCosmeticKeys([sticker], missing)).toEqual(['stickers:one']);
  const mount = {id: 'b', category: 'mounts'};
  const returned = observeCosmetics([title, frame, mount], '6.7.0', missing);
  expect(newCosmeticKeys([title, frame, mount], returned)).toEqual(['mounts:b']);
  expect(newCosmeticKeys([title], returned)).toEqual([]); // Mixed deployment.
});


it('updates the site-owned journal after applying ready JSON, without changing it on reruns', () => {
  const root = mkdtempSync(join(tmpdir(), 'tof-cosmetics-'));
  const title = {category: 'titles', id: 'one'};
  const frame = {category: 'frames', id: 'one'};
  function snapshot(items: typeof title[], gameVersion: string) {
    writeFileSync(join(root, 'en/cosmetics.json'), JSON.stringify({items}));
    writeFileSync(join(root, 'release-manifest.json'), JSON.stringify({gameVersion}));
  }
  const apply = (items: typeof title[], version: string) => {
    const saved = readCosmeticJournal(root);
    snapshot(items, version);
    updateCosmeticJournal(root, saved);
    return newCosmeticKeys(items, readCosmeticJournal(root));
  };
  try {
    mkdirSync(join(root, 'en'));
    expect(apply([title], '6.5.1')).toEqual([]);
    expect(apply([title, frame], '6.6.0')).toEqual(['frames:one']);
    const bytes = () => readFileSync(join(root, 'changelog/cosmetics.json'), 'utf8');
    const after = bytes();
    expect(apply([frame, title], '6.6.0')).toEqual(['frames:one']);
    expect(bytes()).toBe(after);
    expect(apply([frame], '6.6.1')).toEqual(['frames:one']);
    expect(apply([frame, title], '6.6.2')).toEqual(['frames:one']);
    expect(readCosmeticJournal(root)?.batches).toHaveLength(2);
  } finally {
    rmSync(root, {recursive: true, force: true});
  }
});
