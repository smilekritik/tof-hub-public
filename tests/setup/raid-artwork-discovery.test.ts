// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {crc32, deflateSync} from 'node:zlib';
import {normalizeArtsDataset} from '../../scripts/normalize-game-data/adapters/arts';
import {expect, it} from 'vitest';

const root = path.resolve(import.meta.dirname, '../..');
const relative = 'Hotta/Content/Resources/UI/fuben/taofazuozhan';
const catalogId = 'fixture-raid-background';
const processor = path.join(root, 'scripts/game-processors/processors/build-artworks.ts');
// Synthetic editorial record: the actual reviewed artwork catalog is local data.
const entry = {id: catalogId, sourcePath: relative + '/BG', title: {en: 'Raid Background', ru: 'Фон рейда'},
  category: 'wallpapers', subCategory: 'others', themeTag: 'raid_background', aspectLabel: '16:9'};
type FixtureRow = {id: string; sourcePath: string; width: number; height: number};
type ReviewRow = {sourcePath: string; fingerprint: string};
const read = (file: string) => JSON.parse(fs.readFileSync(file, 'utf8'));

// Valid PNGs generated locally; public CI needs neither game data nor proprietary textures.
function fixturePng(width: number, height: number, sample = 0) {
  function chunk(name: string, data: Buffer) {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const payload = Buffer.concat([Buffer.from(name), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(payload));
    return Buffer.concat([length, payload, crc]);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr.set([8, 0, 0, 0, 0], 8);
  const pixels = Buffer.alloc((width + 1) * height);
  pixels[1] = sample;
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(pixels)), chunk('IEND', Buffer.alloc(0)),
  ]);
}

it('materializes the curated raid background and reviews new landscape variants, not UI panels, instructions or portraits', () => {
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'tof-raid-background-test-'));
  const raw = path.join(project, 'raw');
  const textures = path.join(raw, relative);
  const art = path.join(project, 'info/arts');
  fs.mkdirSync(path.join(textures, 'LevyInstructions'), {recursive: true});
  fs.mkdirSync(art, {recursive: true});
  try {
    fs.writeFileSync(path.join(art, 'artworks-catalog.json'), JSON.stringify({items: [entry]}));
    const wide = fixturePng(1280, 720);
    for (const name of ['BG.png', 'BG_01.png', 'UI_NEWTFZZ_P2_pageBG.png', 'UI_NEWTFZZ_P1_BOSS1.png', 'LevyInstructions/BG_01.png']) {
      fs.writeFileSync(path.join(textures, name), wide);
    }
    // A genuinely distinct candidate: exact copies of BG must now be skipped.
    fs.writeFileSync(path.join(textures, 'BG_01.png'), fixturePng(1280, 720, 2));
    fs.writeFileSync(path.join(textures, 'BG_02.png'), fixturePng(650, 544));
    const decisions = path.join(project, 'decisions.json');
    fs.writeFileSync(decisions, '{}');

    const run = () => {
      execFileSync(process.execPath, ['--import','tsx', processor, '--project-root=' + project, '--raw-dir=' + raw],
        {env: {...process.env, TOF_ARTWORK_DECISIONS: decisions}});
      return {
        items: read(path.join(art, 'data/artworks.json')).items as FixtureRow[],
        review: read(path.join(art, 'data/artworks-review.json')).review as ReviewRow[],
      };
    };

    const initial = run();
    expect(initial.items.map(row => row.id)).toEqual([catalogId]);
    expect(initial.items[0]).toMatchObject({width: 1280, height: 720, category: 'wallpapers', subCategory: 'others', themeTag: 'raid_background'});
    expect(initial.items[0]).toHaveProperty('title', {en: 'Raid Background', ru: 'Фон рейда'});
    // Verify metadata and localized titles through the normalizer, not a hand-built dataset.
    fs.writeFileSync(path.join(art, 'artwork-history.json'), JSON.stringify({revision: 0, entries: {}}));
    fs.writeFileSync(path.join(project, 'export-version.json'), JSON.stringify({version: '6.6.2'}));
    const normalized = normalizeArtsDataset(project);
    for (const locale of ['en', 'ru'] as const) {
      expect(normalized.materialized[locale]).toMatchObject({
        total: 1, items: [{id: catalogId, addedInVersion: '6.6.2', isNew: true, originalFileName: 'BG.png',
          title: locale === 'en' ? 'Raid Background' : 'Фон рейда', pngSizeBytes: wide.length,
          pngUrl: '/datamine/shared/media/' + relative + '/BG.png', thumbUrl: '/datamine/shared/media/' + relative + '/BG.webp'}],
      });
    }
    expect(initial.review.map(row => row.sourcePath)).toEqual([relative + '/BG_01']);

    const key = initial.review[0].sourcePath.toLowerCase();
    fs.writeFileSync(decisions, JSON.stringify({[key]: {status: 'approve', fingerprint: initial.review[0].fingerprint}}));
    const approved = run();
    expect(approved.items).toHaveLength(2);
    expect(approved.items.find(row => row.sourcePath === relative + '/BG_01')).toMatchObject({
      subCategory: 'others', themeTag: 'raid_background', autoDiscovered: true,
    });
    expect(run().items).toEqual(approved.items);

    // A changed candidate must go back to review rather than silently publish.
    fs.writeFileSync(path.join(textures, 'BG_01.png'), fixturePng(1280, 720, 1));
    expect(run().items.map(row => row.id)).toEqual([catalogId]);
  } finally {
    if (path.dirname(path.resolve(project)) !== path.resolve(os.tmpdir())) throw Error('Invalid scratch path');
    fs.rmSync(project, {recursive: true, force: true});
  }
});
