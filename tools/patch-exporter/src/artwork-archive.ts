import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import { canonicalArtworkPath, artworkPackageKey } from '../../../scripts/game-processors/processors/artwork-background-selection';

type PublishedArtwork = {
  id: string; sourcePath: string; title: {en: string; ru: string};
  category?: string; subCategory?: string | null; themeTag?: string | null;
  characterKey?: string | null; characterName?: {en: string; ru: string} | null;
  season?: string | null; aspectLabel?: string; originalFileName?: string;
  sourceFingerprint?: string; sourceVersion?: string | null;
};
type Catalog = {items: PublishedArtwork[]};
const publishedName = 'published-artworks.json';

function read<T>(file: string): T | undefined {
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) as T : undefined;
}

function mergeCatalogs(...catalogs: Array<Catalog | undefined>): Catalog {
  const entries = new Map<string, PublishedArtwork>();
  for (const catalog of catalogs) for (const item of catalog?.items || []) {
    const key = artworkPackageKey(item.sourcePath);
    if (key && item.id && !entries.has(item.id)) entries.set(item.id, item);
  }
  return {items: [...entries.values()]};
}

/** Preserve editable metadata, not an additional copy of the generated catalog. */
export function readPublishedArtworks(publicDir: string): Catalog {
  const packed = read<Catalog>(path.join(publicDir, publishedName));
  const en = read<{items: any[]}>(path.join(publicDir, 'game-data/en/arts.json'));
  const ru = read<{items: any[]}>(path.join(publicDir, 'game-data/ru/arts.json'));
  if (!en) return packed ?? {items: []};
  const ruRows = new Map((ru?.items || []).map(row => [row.id, row]));
  const items = en.items.flatMap(row => {
    const sourcePath = canonicalArtworkPath(row.sourcePath);
    if (!sourcePath || !row.id) return [];
    const russian = ruRows.get(row.id);
    const text = (value: unknown, locale: 'en' | 'ru') => typeof value === 'string' ? value : String((value as Record<string, unknown> | null)?.[locale] || '');
    return [{id: row.id, sourcePath, category: row.category, subCategory: row.subCategory, themeTag: row.themeTag,
      aspectLabel: row.aspectLabel, characterKey: row.characterKey, season: row.season, originalFileName: row.originalFileName,
      sourceFingerprint: row.sourceFingerprint, sourceVersion: row.sourceVersion,
      title: {en: text(row.title, 'en'), ru: text(russian?.title, 'ru') || text(row.title, 'ru') || text(row.title, 'en')},
      characterName: row.characterName || russian?.characterName
        ? {en: text(row.characterName, 'en'), ru: text(russian?.characterName, 'ru')} : null}];
  });
  return mergeCatalogs({items}, packed);
}

function needsArchive(file: string, fingerprint?: string) {
  if (!fs.existsSync(file)) return true;
  return Boolean(fingerprint && createHash('sha256').update(fs.readFileSync(file)).digest('hex') !== fingerprint);
}

function copyMissing(source: string, target: string, fingerprint?: string) {
  if (!fs.existsSync(source) || !fs.statSync(source).isFile()) return;
  if (fingerprint && needsArchive(source, fingerprint)) return;
  if (fs.existsSync(target) && !needsArchive(target, fingerprint)) return;
  fs.mkdirSync(path.dirname(target), {recursive: true});
  fs.copyFileSync(source, target);
}

/** run-command replaces the prior output directory; save its missing-in-current
 * original PNGs and stable identities before that happens. The raw export is never modified. */
export function rememberPublishedArtworks(publicDir: string, raw: string, archive: string) {
  const previous = readPublishedArtworks(publicDir);
  const old = read<Catalog>(path.join(archive, publishedName));
  if (!previous.items.length && !old?.items.length) return;
  const all = mergeCatalogs(previous, old);
  for (const item of all.items) {
    const sourcePath = canonicalArtworkPath(item.sourcePath);
    if (!needsArchive(path.join(raw, sourcePath + '.png'), item.sourceFingerprint)) continue;
    copyMissing(path.join(publicDir, 'game-assets/png', sourcePath + '.png'), path.join(archive, 'png', sourcePath + '.png'), item.sourceFingerprint);
  }
  fs.mkdirSync(archive, {recursive: true});
  fs.writeFileSync(path.join(archive, publishedName), JSON.stringify(all));
  const dataset = read<{discoveryHistory?: {revision: number}}>(path.join(publicDir, 'game-data/en/arts.json'));
  const historyFile = path.join(archive, 'artwork-history.json');
  const prior = read<{revision: number}>(historyFile);
  if (dataset?.discoveryHistory && dataset.discoveryHistory.revision >= (prior?.revision ?? 0)) fs.writeFileSync(historyFile, JSON.stringify(dataset.discoveryHistory));
}

/** Archive only missing current PNGs. Repository runs can use the prior site's
 * already-published originals; portable runs retain their own previous output. */
export function stagePublishedArtworks(options: {siteInputs: string; publicDir: string; workDir: string; raw: string; stage: string}) {
  const archive = path.join(options.workDir, 'artwork-archive');
  const packed = readPublishedArtworks(options.siteInputs);
  const previous = readPublishedArtworks(options.publicDir);
  const remembered = read<Catalog>(path.join(archive, publishedName));
  const all = mergeCatalogs(previous, packed, remembered);
  if (!all.items.length) return;
  const artDir = path.join(options.stage, 'info/arts');
  fs.mkdirSync(artDir, {recursive: true});
  fs.writeFileSync(path.join(artDir, publishedName), JSON.stringify(all));
  const media = path.join(options.stage, 'datamine/shared/media');
  for (const item of all.items) {
    const sourcePath = canonicalArtworkPath(item.sourcePath);
    const file = sourcePath + '.png';
    if (!needsArchive(path.join(options.raw, file), item.sourceFingerprint)) continue;
    const target = path.join(media, file);
    for (const candidate of [path.join(options.publicDir, 'game-assets/png', file),
      path.join(options.siteInputs, 'game-assets/png', file), path.join(archive, 'png', file)]) {
      copyMissing(candidate, target, item.sourceFingerprint);
      if (!needsArchive(target, item.sourceFingerprint)) break;
    }
  }
}