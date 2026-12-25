import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {expect, it} from 'vitest';
import {createMatrixTraitIconResolver} from '../../scripts/lib/matrix-trait-icon.cjs';

it('discovers current trait portraits before conversion and resolves the same files after conversion', () => {
  const root = mkdtempSync(join(tmpdir(), 'comp-icons-'));
  const folder = 'Hotta/Content/Resources/Icon/Matrix';
  try {
    mkdirSync(join(root, folder), {recursive: true});
    const assets = ['Artist_2x.png', 'Artist.png', 'Wolf_2x.png'].map(file => {
      writeFileSync(join(root, folder, file), '');
      return {relativePath: folder + '/' + file, status: 'converted'};
    });
    const stale = [{relativePath: folder + '/Previous.png', status: 'converted'}];
    for (const resolve of [createMatrixTraitIconResolver(stale, root), createMatrixTraitIconResolver(assets)]) {
      expect(resolve({avatar_id: 'Previous', weapon_id: 'artist_fire'})).toBe(folder + '/Artist.webp');
      expect(resolve({id: 'wolf-mmo'})).toBe(folder + '/Wolf_2x.webp');
      expect(resolve({id: 'art'})).toBeNull();
    }
  } finally {
    rmSync(root, {recursive: true, force: true});
  }
});
