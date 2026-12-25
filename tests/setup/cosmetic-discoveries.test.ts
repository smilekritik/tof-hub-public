import {mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';
import {readCosmeticJournal, reconcileCosmeticJournal, updateCosmeticJournal} from '../../scripts/generators/update-cosmetic-discoveries';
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

function withCatalog(test: (context: {root: string; write: (file: string, value: unknown) => void; bytes: () => string}) => void) {
  const root = mkdtempSync(join(tmpdir(), 'tof-cosmetics-reconcile-'));
  const write = (file: string, value: unknown) => {
    const target = join(root, file);
    mkdirSync(dirname(target), {recursive: true});
    writeFileSync(target, JSON.stringify(value));
  };
  const bytes = () => readFileSync(join(root, 'changelog/cosmetics.json'), 'utf8');
  try { test({root, write, bytes}); } finally { rmSync(root, {recursive: true, force: true}); }
}

it('reconciles source changes before publishing and preserves the full observation history', () => withCatalog(({root, write, bytes}) => {
  const title = {id: 'one', category: 'titles'};
  const frame = {id: 'two', category: 'frames', name: 'Frame'};
  const newEnemy = {id: 'three', category: 'enemies', photo: 'enemy.webp'};
  const publish = (items: typeof title[], version: string) => {
    write('en/cosmetics.json', {items});
    write('en/runtime/cosmetics.json', {items});
    write('ru/runtime/cosmetics.json', {items: [...items].reverse().map(row => ({...row, name: 'Название'}))});
    write('release-manifest.json', {gameVersion: version});
    return reconcileCosmeticJournal(root);
  };
  expect(publish([title], '1.2.0')).toMatchObject({state: 'updated', total: 1, newCount: 0});
  expect(publish([title, frame], '1.3.0')).toMatchObject({state: 'updated', newCount: 1});
  const prior = readCosmeticJournal(root)!;
  expect(publish([title, frame, newEnemy], '1.3.1')).toMatchObject({state: 'updated', total: 3, newCount: 2});
  const current = readCosmeticJournal(root)!;
  expect(current.batches.slice(0, -1)).toEqual(prior.batches);
  expect(current.batches.at(-1)).toEqual({version: '1.3.1', keys: ['enemies:three']});
  expect(newCosmeticKeys([newEnemy, title, frame], current)).toEqual(['frames:two', 'enemies:three']);
  const after = bytes();
  expect(publish([frame, title, newEnemy], '1.3.2')).toMatchObject({state: 'verified', newCount: 2});
  expect(bytes()).toBe(after);
  // Removed and returning catalog IDs are not new observations.
  expect(publish([frame, newEnemy], '1.3.3')).toMatchObject({state: 'updated', newCount: 2});
  expect(publish([title, frame, newEnemy], '1.4.0')).toMatchObject({state: 'updated', newCount: 2});
  expect(readCosmeticJournal(root)!.batches).toEqual(current.batches);
}));

it('rejects mismatched runtime locales and invalid release versions without changing the journal', () => withCatalog(({root, write, bytes}) => {
  const old = {id: 'one', category: 'titles'};
  const added = {id: 'two', category: 'frames'};
  write('en/cosmetics.json', {items: [old]});
  write('release-manifest.json', {gameVersion: '1.2.0'});
  reconcileCosmeticJournal(root);
  const before = bytes();
  write('en/cosmetics.json', {items: [old, added]});
  write('en/runtime/cosmetics.json', {items: [old, added]});
  write('ru/runtime/cosmetics.json', {items: [old]});
  expect(() => reconcileCosmeticJournal(root)).toThrow(/inventory differs.*ru/);
  expect(bytes()).toBe(before);
  write('ru/runtime/cosmetics.json', {items: [added, old]});
  write('release-manifest.json', {gameVersion: null});
  expect(() => reconcileCosmeticJournal(root)).toThrow(/valid release game version/);
  expect(bytes()).toBe(before);
}));

it('validates runtime-only releases without fabricating or rewriting observations', () => withCatalog(({root, write, bytes}) => {
  const title = {id: 'one', category: 'titles'};
  const frame = {id: 'two', category: 'frames'};
  expect(reconcileCosmeticJournal(root)).toEqual({state: 'absent'});
  write('en/runtime/cosmetics.json', {items: [title]});
  expect(() => reconcileCosmeticJournal(root)).toThrow(/runtime-only release/);
  const previous = observeCosmetics([title], null);
  write('changelog/cosmetics.json', previous);
  const before = bytes();
  expect(reconcileCosmeticJournal(root)).toMatchObject({state: 'verified', newCount: 0});
  expect(bytes()).toBe(before);
  write('en/runtime/cosmetics.json', {items: [title, frame]});
  expect(() => reconcileCosmeticJournal(root)).toThrow(/runtime-only release/);
  expect(bytes()).toBe(before);
}));

it('does not replace a corrupt prior observation journal with a new baseline', () => withCatalog(({root, write, bytes}) => {
  write('en/cosmetics.json', {items: [{id: 'one', category: 'titles'}]});
  write('changelog/cosmetics.json', null);
  const before = bytes();
  expect(() => reconcileCosmeticJournal(root)).toThrow(/Invalid cosmetics journal/);
  expect(bytes()).toBe(before);
}));
