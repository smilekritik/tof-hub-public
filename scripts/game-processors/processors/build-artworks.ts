
/**
 * build-artworks.js — /info/arts catalog (replaces the legacy scripts/build-artworks.py).
 *
 * Editorial input: <project-root>/info/arts/artworks-catalog.json (which textures appear and
 * their EN/RU titles). Game input: the raw export. For every catalog entry the PNG dimensions and
 * size are read from the raw texture; entries whose texture is gone are dropped and reported.
 * The legacy discovery rules are re-applied to the raw tree so new gashapon wallpapers, loading
 * screens, gashapon splash arts and season backgrounds appear without a code change; they get a
 * generic title and are listed in info/arts/data/artworks-new.json for an editor to rename.
 *
 * Output: <project-root>/info/arts/data/artworks.json (legacy shape read by the hub normalizer).
 */

import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {artworkPackageKey, backgroundArtworkId, canonicalArtworkPath, classifyArtworkBackground, type BackgroundFamily} from './artwork-background-selection';

function option(name) {
  const hit = process.argv.slice(2).find((a) => a.startsWith(`--${name}=`));
  return hit ? path.resolve(hit.slice(name.length + 3)) : null;
}

/** Width/height from the PNG IHDR chunk. */
function pngSize(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const header = Buffer.alloc(24);
    if (fs.readSync(fd, header, 0, 24, 0) !== 24 || !header.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) || header.readUInt32BE(12) !== 0x49484452) return null;
    const width = header.readUInt32BE(16), height = header.readUInt32BE(20);
    return width > 0 && height > 0 ? {width, height} : null;
  } finally {
    fs.closeSync(fd);
  }
}


const cleanSlug = (s) => s.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').toLowerCase();
const listPngs = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.toLowerCase().endsWith('.png')).sort() : []);

function aspect(width, height, wide) {
  const ratio = height ? width / height : 0;
  return {
    aspectRatio: height ? `${ratio.toFixed(2)}:1` : '16:9',
    aspectLabel: Math.abs(ratio - 1.777) < 0.1 ? '16:9' : wide && ratio > 2.1 ? '21:9' : `${width}:${height}`,
  };
}

/** Candidates found with the legacy build-artworks.py discovery rules. */
function discover(raw) {
  const found = [];
  const ui = path.join(raw, 'Hotta/Content/Resources/UI');
  const gashapon = path.join(ui, 'AdvancedGashapon');
  const icons = path.join(gashapon, 'ActivityGroup', 'icon');
  for (const [dir, subCategory, tag] of [[path.join(ui, 'login', 'loading'), 'loading', 'global'], [path.join(raw, 'Hotta/Content/L10N/zh-Hans/Resources/UI/login/loading'), 'loading_zh', 'original']]) {
    for (const file of listPngs(dir)) {
      const number = (file.match(/\d+/) || [''])[0];
      const suffix = number ? ` #${number}` : ` (${path.parse(file).name})`;
      found.push({ dir, file, id: cleanSlug(`${subCategory}_${path.parse(file).name}`), category: 'wallpapers', subCategory, themeTag: `loading_${tag}`,
        title: { en: `Loading Screen${suffix}${tag === 'original' ? ' (Original)' : ''}`, ru: `Экран загрузки${suffix}${tag === 'original' ? ' (Оригинал)' : ''}` } });
    }
  }
  for (const dir of [icons, path.join(ui, 'shizhuang', 'nitai')]) {
    for (const file of listPngs(dir)) {
      if (!/^niudan_jh_/i.test(file) || /ui_nt_sz_/i.test(file)) continue;
      const base = path.parse(file).name;
      const characterKey = base.replace(/^niudan_JH_(?:LH_)?/i, '').replace('_LH', '').toLowerCase();
      found.push({ dir, file, id: cleanSlug(`char_art_${base}`), category: 'characters', subCategory: 'gashapon_character', themeTag: 'character_splash', characterKey, aspectLabel: 'Splash Art',
        title: { en: `${characterKey} — Gashapon Splash Art`, ru: `${characterKey} — Арт гасяпона` } });
    }
  }
  const saiji = path.join(ui, 'Activity', 'huodong', 'NewGgy', 'SaiJi');
  if (fs.existsSync(saiji)) {
    for (const season of fs.readdirSync(saiji).filter((name) => /^\d+$/.test(name))) {
      for (const file of listPngs(path.join(saiji, season))) {
        if (!/^huodongZH2_.*bg/i.test(file)) continue;
        found.push({ dir: path.join(saiji, season), file, id: cleanSlug(`season_${season}_${path.parse(file).name}`), category: 'character_bg', subCategory: 'season_bg', themeTag: `season_${season}`, season: Number(season), aspectLabel: '16:9',
          title: { en: `Season ${season} Background`, ru: `Фон сезона ${season}` } });
      }
    }
  }
  return found.map((item) => ({ ...item, sourcePath: path.relative(raw, path.join(item.dir, path.parse(item.file).name)).split(path.sep).join('/') }));
}

/** Only scan bounded game texture families. The raw tree and archives stay read-only. */
function backgroundCandidates(raw: string, known: Set<string>, families: BackgroundFamily[]) {
  const roots = ['Hotta/Content/Resources/UI/Activity', 'Hotta/Content/Resources/UI/AdvancedGashapon',
    'Hotta/Content/Resources/UI/chouka', 'Hotta/Content/Resources/UI/fuben/taofazuozhan',
    'Hotta/Content/Resources/UI/GWZJ/renwu/beijing', ...families.map(family => family.root)]
    .map(canonicalArtworkPath).filter(Boolean).sort((a,b) => a.length - b.length);
  const visited = new Set<string>();
  const found: any[] = [];
  function visit(dir: string) {
    if (!fs.existsSync(dir) || /[\\/](?:LeisureRoom|Dorms|MLESushe|skill_button)(?:[\\/]|$)/i.test(dir)) return;
    for (const entry of fs.readdirSync(dir, {withFileTypes: true}).sort((a,b) => a.name.localeCompare(b.name))) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) { visit(full); continue; }
      if (!entry.isFile() || !/\.png$/i.test(entry.name)) continue;
      const sourcePath = path.relative(raw, path.join(dir, path.parse(entry.name).name)).split(path.sep).join('/');
      const key = artworkPackageKey(sourcePath);
      if (!key || known.has(key) || visited.has(key)) continue;
      visited.add(key);
      const size = pngSize(full);
      if (!size) continue;
      const candidate = classifyArtworkBackground(sourcePath, size.width, size.height, families);
      if (!candidate) continue;
      found.push({id: backgroundArtworkId(sourcePath), sourcePath, category: 'wallpapers', ...candidate});
    }
  }
  for (const root of roots) if (!roots.some(parent => parent !== root && root.startsWith(parent + '/'))) visit(path.join(raw, root));
  return found;
}

type FingerprintDecision = {status: 'approve' | 'exclude'; fingerprint: string; reason?: string; duplicateOf?: string; title?: {en: string; ru: string}; subCategory?: string; themeTag?: string};
const pngDigest = (file: string) => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
function readJson(file: string, fallback: any) {
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : fallback;
}

/** Near duplicates quarantine automatic candidates for visual review. Never merge
 * merely similar images: different crops and recolors can be genuine artwork. */
function prepareVisualGuard() {
  let sharp: any = null;
  try {
    sharp = require(process.env.TOF_SHARP_MODULE || require.resolve('sharp', {paths: [path.resolve('apps/web')]}));
    sharp.cache(false);
  } catch {}
  const signatures = new Map<string, {hash: bigint; opaque: number; colors: number}>();
  async function signature(file: string) {
    if (signatures.has(file)) return signatures.get(file)!;
    if (!sharp) return null;
    try {
      const bytes = await sharp(file).resize(64, 64, {fit: 'fill'}).toColourspace('srgb').ensureAlpha().raw().toBuffer();
      let opaque = 0;
      const colors = new Set<number>();
      for (let i = 0; i < bytes.length; i += 4) {
        if (bytes[i+3] >= 230) opaque++;
        if (bytes[i+3] >= 128) colors.add((bytes[i] >> 5) * 64 + (bytes[i+1] >> 5) * 8 + (bytes[i+2] >> 5));
      }
      const pixels = await sharp(file).flatten({background:'#202020'}).resize(9,8,{fit:'fill'}).greyscale().raw().toBuffer();
      let hash = 0n;
      for (let i = 0; i < 72; i++) if (i % 9 !== 8) hash = (hash << 1n) | BigInt(pixels[i] > pixels[i+1]);
      const value = {hash, opaque: opaque / (bytes.length / 4), colors: colors.size};
      signatures.set(file, value);
      return value;
    } catch { return null; }
  }
  function similar(a: bigint,b: bigint) {
    let bits = a ^ b;
    for (let i=0; bits && i<5; i++) bits &= bits-1n;
    return !bits;
  }
  return {signature, similar};
}

async function run() {
  const projectRoot = option('project-root');
  const raw = option('raw-dir');
  if (!projectRoot || !raw) throw new Error('Usage: build-artworks.js --project-root=<stage> --raw-dir=<raw>');
  const artDir = path.join(projectRoot, 'info', 'arts');
  const outDir = path.join(artDir, 'data');
  const cacheFile = process.env.TOF_RUN_CACHE_DIR ? path.join(process.env.TOF_RUN_CACHE_DIR, 'artworks-result.json') : null;
  const write = (result: any) => {
    fs.mkdirSync(outDir, {recursive: true});
    fs.writeFileSync(path.join(outDir, 'artworks.json'), JSON.stringify(result.output, null, 2));
    fs.writeFileSync(path.join(outDir, 'artworks-new.json'), JSON.stringify(result.discovery, null, 2));
    fs.writeFileSync(path.join(outDir, 'artworks-review.json'), JSON.stringify(result.review));
  };
  // Base and locale lanes use the same raw export and editorial artwork metadata.
  // The pipeline clears this run-only cache before processing a fresh export.
  if (cacheFile && fs.existsSync(cacheFile)) {
    const cached = readJson(cacheFile, null);
    if (cached?.raw === raw) { write(cached); return; }
  }

  const exportVersion = readJson(path.join(projectRoot, 'export-version.json'), {}).version || null;
  const catalog = readJson(path.join(artDir, 'artworks-catalog.json'), {items: []}).items;
  const published = readJson(path.join(artDir, 'published-artworks.json'), {items: []}).items;
  const families: BackgroundFamily[] = readJson(path.join(artDir, 'artwork-background-families.json'), {families: []}).families;
  const decisions: Record<string, FingerprintDecision> = {
    ...readJson(path.join(artDir, 'artwork-background-decisions.json'), {}),
    ...(process.env.TOF_ARTWORK_DECISIONS ? readJson(process.env.TOF_ARTWORK_DECISIONS, {}) : {}),
  };
  const items: any[] = [];
  const missing: any[] = [];
  const preserved: any[] = [];
  const discovered: any[] = [];
  const duplicates: any[] = [];
  const review: any[] = [];
  const known = new Set<string>();
  const sources = new Map<string, {file: string; item: any}>();

  function sourceFile(sourcePath: string) {
    const current = path.join(raw, sourcePath + '.png');
    const archived = path.join(projectRoot, 'datamine/shared/media', sourcePath + '.png');
    return fs.existsSync(current) ? {file: current, archived: false}
      : fs.existsSync(archived) ? {file: archived, archived: true} : null;
  }

  function materialize(entry: any, extra: Record<string, any> = {}) {
    const sourcePath = canonicalArtworkPath(entry.sourcePath);
    if (!sourcePath || !entry.id) return;
    const key = artworkPackageKey(sourcePath);
    let source = sourceFile(sourcePath);
    let forceArchive = false;
    if (source && entry.sourceFingerprint) {
      const actual = pngDigest(source.file);
      if (actual !== entry.sourceFingerprint) {
        const confirmed = decisions[key];
        if (!source.archived && confirmed?.status === 'approve' && confirmed.fingerprint === actual) {
          entry = {...entry, sourceFingerprint: actual, sourceVersion: exportVersion,
            title: confirmed.title || entry.title, subCategory: confirmed.subCategory || entry.subCategory, themeTag: confirmed.themeTag || entry.themeTag};
        } else {
          const size = pngSize(source.file);
          if (size && !source.archived) review.push({sourcePath, ...size, fingerprint: actual, reason: 'Previously approved artwork changed; keep the last reviewed original until approval.'});
          const archive = path.join(projectRoot, 'datamine/shared/media', sourcePath + '.png');
          if (fs.existsSync(archive) && pngDigest(archive) === entry.sourceFingerprint) {
            source = {file: archive, archived: true};
            forceArchive = true;
          } else source = null;
        }
      }
    }
    known.add(key);
    known.add(entry.id);
    const size = source && pngSize(source.file);
    if (!source || !size) { missing.push({id: entry.id, sourcePath}); return; }
    const bytes = fs.statSync(source.file).size;
    if (source.archived) preserved.push({id: entry.id, sourcePath, bytes, ...(forceArchive ? {preferArchive: true} : {})});
    const ratio = aspect(size.width, size.height, entry.subCategory === 'gashapon');
    const flat = '/datamine/shared/media/artworks/' + entry.id;
    const row = {...entry, sourcePath, width: size.width, height: size.height,
      aspectRatio: ratio.aspectRatio, aspectLabel: entry.aspectLabel || ratio.aspectLabel,
      url: flat + '.webp', webpUrl: flat + '.webp', pngUrl: '/datamine/shared/media/artworks/png/' + entry.id + '.png',
      thumbUrl: '/datamine/shared/media/artworks/thumbs/' + entry.id + '.webp',
      originalFileName: entry.originalFileName || path.basename(sourcePath) + '.png',
      sizeBytes: bytes, pngSizeBytes: bytes, ...(entry.sourceFingerprint ? {sourceOrigin: source.archived ? 'archive' : 'current'} : {}), ...extra};
    sources.set(key, {file: source.file, item: row});
    return row;
  }

  // Editorial metadata takes precedence. Previously published automatic entries
  // remain stable even if tighter discovery rules would not rediscover them.
  for (const entry of [...catalog, ...published]) {
    const key = artworkPackageKey(entry.sourcePath);
    // Existing editorial IDs remain valid even when the same texture had two
    // historical categories. New candidates are deduplicated by path and bytes.
    if (!key || known.has(entry.id)) continue;
    const row = materialize(entry);
    if (row) items.push(row);
  }

  const legacy = discover(raw).map(({dir, file, wide, ...entry}) => ({...entry, automatic: true, reason: 'Established artwork family.', legacy: true}));
  const candidates = [...legacy, ...backgroundCandidates(raw, known, families)].filter(entry => !known.has(artworkPackageKey(entry.sourcePath)));
  const digests = new Map<string, string>();
  if (candidates.length) for (const [key, {file}] of sources) {
    const sha = pngDigest(file);
    if (!digests.has(sha)) digests.set(sha, key);
  }
  const guard = prepareVisualGuard();
  const processed = new Set<string>();
  for (const item of candidates) {
    const {automatic, reason, legacy: legacyFamily, ...entry} = item;
    const key = artworkPackageKey(entry.sourcePath);
    if (!key || known.has(key) || processed.has(key)) continue;
    processed.add(key);
    // New IDs depend on the whole game package path. Legacy IDs remain when
    // unique; a same-named new texture in another folder is never silently lost.
    if (known.has(entry.id)) entry.id = backgroundArtworkId(entry.sourcePath);
    const file = path.join(raw, entry.sourcePath + '.png');
    const size = pngSize(file);
    if (!size) continue;
    const fingerprint = pngDigest(file);
    const saved = decisions[key];
    const decision = saved?.fingerprint === fingerprint ? saved : undefined;
    const existing = digests.get(fingerprint);
    if (existing) {
      const duplicateOf = sources.get(existing)?.item.sourcePath || existing;
      duplicates.push({sourcePath: entry.sourcePath, duplicateOf, fingerprint});
      review.push({sourcePath: entry.sourcePath, ...size, fingerprint, status: 'exclude', reason: 'Identical PNG already published.', duplicateOf});
      continue;
    }
    let status = decision?.status;
    let similarTo: string | undefined;
    if (!status && automatic) {
      // High-confidence names still need a diversity/opacity and near-duplicate
      // check. Transparent splash art and loading screens keep their legacy
      // geometry policy, but do not bypass the duplicate check.
      const signature = await guard.signature(file);
      if (signature) {
        for (const {file: other, item: previous} of sources.values()) {
          if (Math.abs(previous.width / previous.height - size.width / size.height) > 0.1) continue;
          const otherSignature = await guard.signature(other);
          if (otherSignature && guard.similar(signature.hash, otherSignature.hash)) { similarTo = previous.sourcePath; break; }
        }
        if (!similarTo && (legacyFamily || (signature.opaque >= 0.92 && signature.colors >= 45))) status = 'approve';
      }
    }
    review.push({sourcePath: entry.sourcePath, ...size, fingerprint, status, reason: decision?.reason || reason,
      similarTo, subCategory: entry.subCategory});
    if (status !== 'approve') continue;
    const resolved = decision?.status === 'approve' ? {
      ...entry, title: decision.title || entry.title, subCategory: decision.subCategory || entry.subCategory,
      themeTag: decision.themeTag || entry.themeTag,
    } : entry;
    const row = materialize({...resolved, sourceFingerprint: fingerprint, sourceVersion: exportVersion}, {autoDiscovered: true});
    if (row) {
      items.push(row);
      digests.set(fingerprint, key);
      discovered.push({id: row.id, sourcePath: row.sourcePath, category: row.category, title: row.title, fingerprint});
    }
  }

  const categories: Record<string, number> = {};
  for (const item of items) categories[item.category] = (categories[item.category] || 0) + 1;
  categories.loading = items.filter(item => String(item.subCategory || '').includes('loading')).length;
  categories.gashapon_bg = items.filter(item => item.subCategory === 'gashapon').length;
  const result = {raw, output: {total: items.length, categories, items},
    discovery: {discovered, missing, preserved, duplicates}, review: {review, decisions}};
  write(result);
  if (cacheFile) {
    fs.mkdirSync(path.dirname(cacheFile), {recursive: true});
    fs.writeFileSync(cacheFile, JSON.stringify(result));
  }
  console.log(`[build-artworks] ${items.length} artworks (${discovered.length} discovered, ${preserved.length} preserved catalog textures, ${duplicates.length} identical PNGs skipped, ${missing.length} unavailable).`);
}

run().catch(error => { console.error(error); process.exitCode = 1; });
