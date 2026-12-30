import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

// Use the same collision-safe names in the web snapshot and in the local modifier audit.
export function modifierFiles(db: DatabaseSync) {
  const files = new Map<string, string>();
  const rows = db.prepare(`
    SELECT asset,name,count(*) OVER (PARTITION BY name COLLATE NOCASE) AS copies
    FROM package_names WHERE EXISTS (SELECT 1 FROM modifiers m WHERE m.asset=package_names.asset)
  `);
  for (const row of rows.iterate())
    files.set(String(row.asset), String(row.copies === 1 ? row.name : row.asset) + '.json');
  return files;
}

type TipParameter = {
  Value: number;
  Curve?: {CurveTable?: {ObjectPath?: string}; RowName?: string};
};
type TipRef = {source: string; key: string; table: string; textKey: string; params?: Record<string, TipParameter>};
type TableRow = {DescParam?: TipParameter[]; Keys?: {Value: number}[]};

// Use only the referenced row. A level-dependent curve needs game state the scan does not have.
function tipFormatter(rawRoot: string) {
  const tables = new Map<string, Record<string, TableRow>>();
  function rows(asset: string) {
    if (!asset.startsWith('Hotta/Content/') || asset.includes('..') || asset.includes('\\')) return;
    if (!tables.has(asset)) {
      const file = path.join(rawRoot, asset + '.json');
      const table = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))[0] : null;
      tables.set(asset, table?.Rows ?? {});
    }
    return tables.get(asset);
  }
  return (text: string, ref: TipRef) => text.replace(/\{(\d+)\}/g, (token, index: string) => {
    const param = rows(ref.source)?.[ref.key]?.DescParam?.[Number(index)];
    if (!param || !Number.isFinite(param.Value)) return token;
    let value = param.Value;
    const curve = param.Curve;
    if (curve?.CurveTable || (curve?.RowName && curve.RowName !== 'None')) {
      const asset = curve.CurveTable?.ObjectPath?.replace(/\.0$/, '');
      if (!asset || !curve.RowName) return token;
      const keys = rows(asset)?.[curve.RowName]?.Keys;
      const first = keys?.[0];
      if (!first || !keys?.every(key => key.Value === first.Value)) return token;
      value *= first.Value;
    }
    // Zero placeholders and signed reductions can depend on runtime substitutions.
    const rounded = Number(value.toFixed(6));
    if (!Number.isFinite(rounded) || rounded <= 0) return token;
    (ref.params ??= {})[index] = param;
    return String(rounded);
  });
}

// A tooltip describes the package, not every owner that can trigger it.
// The client looks it up by short name, so collisions cannot be resolved here.
function scanTexts(db: DatabaseSync, files: Map<string, string>, rawRoot: string) {
  const refs: Record<string, TipRef> = {};
  const format = tipFormatter(rawRoot);
  const tips: Record<string, Record<string, string>> = {};
  const branches: Record<string, string> = {};
  for (const row of db.prepare(`
      SELECT kind,id,slot,min(skill) skill FROM skill_texts
      GROUP BY kind,id,slot HAVING count(DISTINCT skill)=1`).iterate()) {
    if (row.slot !== 'skill/' + row.skill)
      branches[(row.kind + ':' + row.id + '/' + row.slot).toLowerCase()] = String(row.skill);
  }
  // Use the overseas row instead of a base row when both are present.
  for (const row of db.prepare(`
      SELECT asset,source,key,desc_ref FROM (
        SELECT *,row_number() OVER (PARTITION BY asset ORDER BY source LIKE '%/ResourcesOverSea/%' DESC) priority
        FROM tip_candidates
      ) WHERE priority=1`).iterate()) {
    const file = files.get(String(row.asset));
    if (!file || file.includes('/') || !row.desc_ref) continue;
    const ref = JSON.parse(String(row.desc_ref));
    const table = ref?.TableId?.split('.').pop();
    if (table && ref.Key) refs[file] = {source: String(row.source), key: String(row.key), table, textKey: ref.Key};
  }
  for (const locale of ['en', 'ru']) {
    const file = path.join(rawRoot, 'Hotta/Content/Localization/Game', locale, 'Game.json');
    if (!fs.existsSync(file)) continue;
    const game = JSON.parse(fs.readFileSync(file, 'utf8'));
    const localized: Record<string, string> = {};
    tips[locale] = localized;
    for (const [name, ref] of Object.entries(refs)) {
      const template = game[ref.table]?.[ref.textKey];
      if (typeof template !== 'string' || !template.trim()) continue;
      const value = format(template.trim(), ref);
      if (/[{}]|%[ds]|<0%|^DNT$/i.test(value)) continue;
      localized[name] = value.replace(/<ComLblGreen>/gi, '<green>').replace(/<шужи>/gi, '<shuzhi>')
        .replace(/<(?:SXFG_[A-Z]|HookFont_\d+)>/gi, '<wenzi>');
    }
  }
  return {branches, tips, refs};
}

// Paths distinguish identically named packages. Never join by basename.
export function publishMultype(database: string, site: string, destination: string, generatedAt: string, rawRoot?: string) {
  const db = new DatabaseSync(database, { readOnly: true });
  try {
    const meta = db.prepare('SELECT * FROM metadata').get();
    if (!meta?.version || db.prepare("SELECT 1 FROM issues WHERE issue NOT LIKE 'oversize:%'").get()) {
      throw Error('Cannot publish an incomplete Multype scan');
    }
    const mapping: Record<string, Record<string, string[]>> = Object.create(null);
    const owners: Record<
      string,
      { kind: string; id: string; slot: string; name: string; ru?: string; depth: number }[]
    > = Object.create(null);
    const characters: Record<string, { slot: string; module: string; attribute: string; file: string }[]> =
      Object.create(null);
    const files = modifierFiles(db);
    const names = new Map<string, string>();
    const index = (kind: string, entries: { id: string; name_ru?: string; name?: string }[]) => {
      for (const item of entries)
        if (item.name_ru || item.name) names.set(kind + ':' + item.id, item.name_ru || item.name!);
    };
    for (const kind of [
      'simulacra',
      'matrices',
      'relics',
      'pets',
      'food',
      'food-mmo',
      'items',
      'items-mmo',
      'oow/effects',
    ]) {
      const file = path.join(site, 'ru', kind + '.json');
      if (!fs.existsSync(file)) continue;
      const data = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (kind === 'simulacra' || kind === 'relics') {
        for (const mode of ['gacha', 'mmo']) index(kind + '/' + mode, data[mode]);
      } else if (kind === 'oow/effects') {
        for (const mode of ['standard', 'mmo']) {
          for (const effect of data.modes[mode])
            if (effect.name.ru) names.set('oow/' + mode + ':' + effect.id, effect.name.ru);
        }
      } else {
        index(kind, data.items ? [...data.items, ...(data.potions ?? [])] : Object.values(data));
        if (kind === 'pets')
          index(
            'pet-modules',
            data.modules.flatMap((m: { levels?: unknown[] }) => m.levels ?? []),
          );
      }
    }
    for (const row of db
      .prepare('SELECT DISTINCT module,attribute,asset FROM modifiers ORDER BY module,attribute,asset')
      .iterate()) {
      const group = (mapping[String(row.module)] ??= Object.create(null));
      (group[String(row.attribute)] ??= []).push(files.get(String(row.asset))!);
    }
    // A star's full buff list includes earlier unlocks. Keep the first appearance, and
    // retain each separate owner even if several entries use the same effect.
    const links = db.prepare(`
      SELECT kind,id,name,slot,asset,min(depth) depth FROM links JOIN catalog USING(kind,id)
      WHERE delta IS NOT 'retained'
      GROUP BY kind,id,slot,asset ORDER BY kind,id,slot,asset`);
    for (const row of links.iterate()) {
      const kind = String(row.kind),
        id = String(row.id),
        slot = String(row.slot);
      const file = files.get(String(row.asset))!;
      (owners[file] ??= []).push({
        kind,
        id,
        slot,
        name: String(row.name || id),
        ru: names.get(kind + ':' + id),
        depth: Number(row.depth),
      });
    }
    for (const row of db
      .prepare(
        `
      SELECT DISTINCT kind,id,slot,module,attribute,asset FROM links
      WHERE kind LIKE 'simulacra/%' AND delta IS NOT 'retained'
      ORDER BY kind,id,slot,module,attribute,asset`,
      )
      .iterate()) {
      const key = row.kind + ':' + row.id;
      (characters[key] ??= []).push({
        slot: String(row.slot),
        module: String(row.module),
        attribute: String(row.attribute),
        file: files.get(String(row.asset))!,
      });
    }
    if (!files.size || !Object.keys(characters).length || !Object.keys(owners).length)
      throw Error('Empty Multype export');
    // Retain the actual team modifier, separate from the owner's resonance.
    const benediction: Record<string, number> = {};
    for (const [asset, file] of files) {
      if (!/_SSR_Level0_Treat_Friend\.json$/i.test(file)) continue;
      const rows = db.prepare('SELECT raw FROM modifiers WHERE asset=?').all(asset);
      if (rows.length !== 1) throw Error('Review team ATK modifiers: ' + file);
      const modifier = JSON.parse(String(rows[0]!.raw));
      const value = modifier.ModifierMagnitude?.ScalableFloatMagnitude;
      if (modifier.ModifierOp !== 'EGameplayModOp::Additive' ||
          !/^(Fire|Ice|Thunder|Phy)AtkMult$/.test(modifier.Attribute?.AttributeName) ||
          !Number.isFinite(value?.Value) || value.Value <= 0 || value.Curve?.CurveTable)
        throw Error('Review team ATK magnitude: ' + file);
      benediction[file] = Number((value.Value * 100).toFixed(6));
    }
    const scan = { gameVersion: String(meta.version), generatedAt };
    fs.mkdirSync(destination, { recursive: true });
    for (const [name, payload] of Object.entries({
      snapshot: { scan, mapping, owners, benediction },
      simulacra: { scan, characters },
      ...(rawRoot && {'scan-texts': {scan, ...scanTexts(db, files, rawRoot)}}),
    })) {
      const file = path.join(destination, name + '.json');
      fs.writeFileSync(file + '.tmp', JSON.stringify(payload) + '\n');
      fs.renameSync(file + '.tmp', file);
    }
    console.log('[Multype]', scan.gameVersion, files.size, 'packages,', Object.keys(owners).length, 'linked');
  } finally {
    db.close();
  }
}
