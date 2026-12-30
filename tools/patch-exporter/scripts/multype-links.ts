import { multypeBuildId } from '../src/multype-batches';
import { withGameDataLock } from '../src/game-data-lock';
import { exportCpu } from '../src/export-cpu';
import { spawnSync } from 'node:child_process';
import { publishMultype } from './multype-snapshot';
import { resolveGamePath } from '../src/game-path-prompt';
import { findGameInstallation } from '../src/discovery';
import { runExtractionAdapter } from '../src/extraction-adapter';
import { resolveRawExportTree } from '../src/path-guards';
import fs from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { DatabaseSync } from 'node:sqlite';
import { runAdvancedMultype } from '../src/advanced-multype';

interface Evidence {
  asset: string;
  error?: string;
  skippedLinks?: boolean;
  policies?: Record<string, Record<string, unknown>>;
  executions: [string, string, unknown][];
  modifiers: [string, string, string, string | null, unknown][];
  links: [string, string][];
}

const read = (file: string) => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const lower = (s: string) => s.toLowerCase();
const leaf = (s: string) => path.posix.basename(s);
const content = 'Hotta/Content/';
const base = content + 'Resources/CoreBlueprints/DataTable/';
const overseas = content + 'ResourcesOverSea/CoreBlueprints/DataTable/';
const balance = content + 'Resources/CoreBlueprints/DataTable_Balance/Artifact_Balance/';
const mmo = content + 'Resources/CoreBlueprints/DataTable_MMO/';

// Only follow references in gameplay fields. A removal list or a condition
// mentioning an effect is not evidence of granting that effect.
function traversable(field: string) {
  return (
    !/\/Rows\/|remove|clear|cancel|immune|exclude|require|dispel|ignore|block|query|filter/i.test(field) &&
    /\/(?:GAObjs|SimpleGAObjs|GEObjs|TargetGameplayEffectClasses|BornExtraGameplayEffects|GameplayEffect|Gameplay Effect|PassiveGameplayEffects|ActivatedAddGEs|BornElementEffects|BornGameplayEffect|GameplayEffectClass|GameplayEffectList|BuffClass|BuffObject|SkillTemplate|ApplyGameplayEffects|AddBuffs|AddGEs|EffectClass|GrantedAbilities|Ability|Abilities|SpawnActorClass|ActorClass|DamageActorClass|Buffs)(?:\/|$)/i.test(
      field,
    )
  );
}

async function exportGame() {
  const dist = path.resolve('tools/patch-exporter/dist');
  const savedFile = path.join(dist, 'GAME_PATH.txt');
  const customGamePath = await resolveGamePath({ savedFile, interactive: false });
  const discovery = findGameInstallation({ customGamePath });
  const previous = read(path.join(dist, 'work/raw/export-version.json'));
  const { version, branch, clientName } = discovery.versionInfo;
  if (!version || previous.version !== version || previous.branch !== branch || previous.clientName !== clientName || previous.hash !== discovery.versionInfo.hash) {
    throw Error('Multype client differs from the normal game export');
  }
  const catalogs = path.join(dist, 'output/site/public/game-data');
  fs.accessSync(path.join(catalogs, 'en/simulacra.json'));
  const unrealExporterExePath = path.join(dist, 'tof-exporter-portable/bin/UnrealExporter.exe');
  fs.accessSync(unrealExporterExePath);
  const base = path.resolve('ignore/multype');
  fs.mkdirSync(base, { recursive: true });
  const id = multypeBuildId(discovery.versionInfo).slice(0, 20);
  const out = path.join(base, 'scan-' + id);
  fs.mkdirSync(out, {recursive:true});
  console.log('[Multype] Working directory:', out);
  const result = await runExtractionAdapter({
    discovery, outputDir: path.join(out, 'raw'), mode: 'AdvancedMultype',
    unrealExporterExePath, workers: 1,
  });
  if (!result.success) throw Error('Full JSON extraction failed');
  const root = resolveRawExportTree(result.outputDir).unpackedRoot;
  return { root, out, version, client: clientName || branch, catalogs };
}

async function main() {
  const args = process.argv.slice(2);
  const automatic = args.length === 1 && args[0] === '--export-game';
  const reuse = args.includes('--reuse');
  const publish = automatic || args.includes('--snapshot');
  const positional = args.filter(arg => !['--reuse', '--snapshot'].includes(arg));
  if (!automatic && (positional.length !== 4 || positional.some(arg => !arg || arg.startsWith('--')))) {
    throw Error('Expected raw-root output-dir version client [--reuse] [--snapshot] or --export-game');
  }
  const { root, out, version, client, catalogs } = automatic ? await exportGame() : {
    root: positional[0], out: positional[1], version: positional[2], client: positional[3],
    catalogs: 'apps/web/public/game-data',
  };
  const site = path.join(catalogs, 'en');
  const dir = path.join(out, 'full');
  const jobs = automatic ? Number(process.env.TOF_EXPORT_JOBS || exportCpu().jobs) : 1;
  if (!Number.isSafeInteger(jobs) || jobs < 1) throw Error('Expected a positive export worker count');
  if (!reuse) await runAdvancedMultype({ inputDir: root, outputDir: dir, linksOnly: true, jobs });
  const scan = read(path.join(dir, 'advanced-multype-progress.json'));
  if (
    scan.status !== 'complete' ||
    scan.evidenceVersion !== 2 ||
    scan.inputDir !== path.resolve(root) ||
    !scan.shards?.length ||
    (scan.gameVersion && version !== scan.gameVersion)
  ) {
    throw Error('Incomplete or incompatible scan');
  }
  async function* records(): AsyncGenerator<Evidence> {
    for (const shard of scan.shards) {
      const lines = createInterface({ input: fs.createReadStream(path.join(dir, shard)), crlfDelay: Infinity });
      for await (const line of lines) yield JSON.parse(line);
    }
  }

  const dbFile = path.join(out, 'multype.sqlite');
  const temp = dbFile + '.' + process.pid + '.tmp';
  const db = new DatabaseSync(temp);
  db.exec(`
    PRAGMA journal_mode=MEMORY;
    BEGIN;
    CREATE TABLE metadata(version, client, origin, files);
    CREATE TABLE issues(asset, issue);
    CREATE TABLE modifiers(asset TEXT, pointer TEXT, module TEXT, attribute TEXT, operation TEXT, raw TEXT, PRIMARY KEY(asset,pointer));
    CREATE TABLE effect_policies(asset TEXT, pointer TEXT, owner TEXT, raw TEXT, PRIMARY KEY(asset,pointer));
    CREATE TABLE executions(asset TEXT, pointer TEXT, attribute TEXT, raw TEXT, PRIMARY KEY(asset,pointer));
    CREATE TABLE routes(start TEXT, asset TEXT, depth INTEGER, trace TEXT, PRIMARY KEY(start,asset));
    CREATE TABLE site_refs(source TEXT, field TEXT, target TEXT);
    CREATE TABLE edges(source TEXT, field TEXT, target TEXT, follow INTEGER);
    CREATE TABLE skill_texts(kind TEXT, id TEXT, slot TEXT, source TEXT, field TEXT, skill TEXT, name TEXT, description TEXT);
    CREATE TABLE tips(source TEXT, key TEXT, name_ref TEXT, desc_ref TEXT);
    CREATE TABLE label_matches(key TEXT, asset TEXT, PRIMARY KEY(key,asset));
    CREATE TABLE labels(kind TEXT, key TEXT, label TEXT);
    CREATE TABLE catalog(kind TEXT, id TEXT, name TEXT, PRIMARY KEY(kind,id));
    CREATE TABLE roots(kind TEXT, id TEXT, slot TEXT, description TEXT, source TEXT, field TEXT, target TEXT, evidence TEXT, delta TEXT);
    CREATE VIEW paths AS SELECT r.rowid root,t.asset,t.depth,t.trace
      FROM roots r JOIN routes t ON r.target=t.start WHERE r.evidence<>'unresolved'
      AND EXISTS(SELECT 1 FROM modifiers m WHERE m.asset=t.asset);
  `);
  db.prepare('INSERT INTO metadata VALUES(?,?,?,?)').run(
    version,
    client,
    scan.gameVersion ? 'export-version + operator' : 'operator',
    scan.files,
  );
  const issue = db.prepare('INSERT INTO issues VALUES(?,?)');
  const execution = db.prepare('INSERT INTO executions VALUES(?,?,?,?)');
  const modifier = db.prepare('INSERT INTO modifiers VALUES(?,?,?,?,?,?)');
  const policy = db.prepare('INSERT INTO effect_policies VALUES(?,?,?,?)');
  const assets = new Map<string, string>();
  const byName = new Map<string, string | null>();
  const incoming = new Map<string, Set<string>>();
  const relevant = new Set<string>();
  for await (const r of records()) {
    const key = lower(r.asset);
    if (assets.has(key)) throw Error('Duplicate package: ' + r.asset);
    assets.set(key, r.asset);
    const name = leaf(key);
    if (name.startsWith('ga_')) byName.set(name, byName.has(name) ? null : r.asset);
    if (r.error || r.skippedLinks)
      issue.run(r.asset, r.error || 'oversize: no literal modifier fields, links skipped');
    for (const [pointer, attribute, block] of r.executions) {
      execution.run(r.asset, pointer, attribute, JSON.stringify(block));
      relevant.add(key);
    }
    for (const [pointer, module, attribute, op, block] of r.modifiers) {
      modifier.run(r.asset, pointer, module, attribute, op, JSON.stringify(block));
      const owner = pointer.replace(/\/(?:Modifiers|ModuleExtraModifierInfos)\/\d+$/, '');
      const fields = r.policies?.[owner];
      if (fields && owner !== pointer) policy.run(r.asset, pointer, owner, JSON.stringify(fields));
      relevant.add(key);
    }
    for (const [field, ref] of r.links) {
      if (!traversable(field)) continue;
      const target = lower(ref);
      if (!incoming.has(target)) incoming.set(target, new Set());
      incoming.get(target)!.add(key);
    }
  }
  if (assets.size !== scan.files) throw Error('Shard count mismatch');
  // Set iteration also visits additions. Cycles stop at the first visited package.
  for (const target of relevant) for (const parent of incoming.get(target) ?? []) relevant.add(parent);
  incoming.clear();
  const edge = db.prepare('INSERT INTO edges VALUES(?,?,?,?)');
  const graph = new Map<string, [string, string][]>();
  for await (const r of records()) {
    for (const [field, ref] of r.links) {
      const key = lower(ref);
      if (!relevant.has(key)) continue;
      const target = assets.get(key)!;
      const follow = traversable(field);
      edge.run(r.asset, field, target, Number(follow));
      if (follow) {
        if (!graph.has(r.asset)) graph.set(r.asset, []);
        graph.get(r.asset)!.push([field, target]);
      }
    }
  }
  console.log('Indexed', assets.size, 'packages,', relevant.size, 'with modifiers or gameplay paths');
  const label = db.prepare('INSERT INTO labels VALUES(?,?,?)');
  const names = read('scripts/game-processors/curated/datamine/multype/data/renames.base.json');
  for (const kind of ['mainRenames', 'subRenames', 'valueRenames', 'groupRenames']) {
    for (const [key, value] of Object.entries<string>(names[kind])) label.run(kind, key, value);
  }
  const catalog = db.prepare('INSERT OR IGNORE INTO catalog VALUES(?,?,?)');
  const insert = db.prepare('INSERT INTO roots VALUES(?,?,?,?,?,?,?,?,?)');
  const data = (name: string) => read(path.join(site, name + '.json'));
  interface Item {
    id: string;
    name?: string;
    name_en?: string;
    canonical_id?: string;
  }
  function owner(kind: string, item: Item) {
    catalog.run(kind, item.id, item.name_en || item.name || null);
    return (
      slot: string,
      row: Row,
      field: string,
      ref: string | undefined,
      description?: string,
      delta?: string,
    ) => {
      if (!ref || ref === 'None') return;
      const key = lower(ref.replace(/^\/Game\//, content).split('.')[0]);
      const identity = field.startsWith('WeaponSkillList/');
      const target = identity ? byName.get(key) : assets.get(key);
      insert.run(
        kind,
        item.id,
        slot,
        description ?? null,
        row.file,
        row.file === 'en/oow/effects' ? '/modes/' + row.key + '/' + field : '/0/Rows/' + row.key + '/' + field,
        target ?? ref,
        target ? (identity ? 'unique-skill-name' : 'asset') : 'unresolved',
        delta ?? null,
      );
    };
  }

  interface Row {
    file: string;
    key: string;
    value: Record<string, any>;
  }
  function rows(...files: string[]) {
    const result = new Map<string, Row>();
    for (const file of files) {
      const actual = assets.get(lower(file));
      if (!actual) throw Error('Missing source table ' + file);
      const table = read(path.join(root, actual + '.json'))[0].Rows;
      for (const key of Object.keys(table)) result.set(lower(key), { file: actual, key, value: table[key] });
    }
    return result;
  }

  const match = db.prepare('INSERT OR IGNORE INTO label_matches VALUES(?,?)');
  for (const row of db.prepare('SELECT DISTINCT asset,module,attribute FROM modifiers').all()) {
    const file = leaf(String(row.asset)) + '.json';
    for (const key of [file, [row.module, row.attribute, file].join('::')]) {
      if (Object.hasOwn(names.valueRenames, key)) match.run(key, row.asset);
    }
  }
  const tip = db.prepare('INSERT INTO tips VALUES(?,?,?,?)');
  for (const file of [
    base + 'GameplayEffectTipsDataTable',
    overseas + 'Extra/GameplayEffectTipsDataTable_Overseas',
  ]) {
    for (const row of rows(file).values()) {
      tip.run(file, row.key, JSON.stringify(row.value.Name ?? null), JSON.stringify(row.value.Desc ?? null));
    }
  }
  const skillText = db.prepare('INSERT INTO skill_texts VALUES(?,?,?,?,?,?,?,?)');
  const skillTips = rows(
    base + 'GameplayAbilityTipsDataTable',
    overseas + 'Weapon/GameplayAbilityTipsDataTable_Overseas',
  );
  const suits = rows(base + 'WeaponData/WeaponMatrix/MatrixSuitData', overseas + 'Weapon/MatrixSuitData_Overseas');
  for (const item of data('matrices').items) {
    const add = owner('matrices', item);
    for (const row of suits.values()) {
      const match = /^(.*)_(\d+)$/.exec(row.key);
      if (!match || lower(match[1]) !== lower(item.id)) continue;
      for (const [i, buff] of row.value.Buffs.entries()) {
        const buffId = leaf(buff.BuffObject?.AssetPathName ?? '').split('.')[0];
        const star = item.effects
          .flatMap((e: { stars: unknown[] }) => e.stars)
          .find((x: { star: number; buff_id?: string }) => x.star === Number(match[2]) && x.buff_id === buffId);
        add(
          buff.SuitCount + 'pc/' + match[2],
          row,
          'Buffs/' + i + '/BuffObject/AssetPathName',
          buff.BuffObject?.AssetPathName,
          star?.text,
        );
      }
    }
  }

  const characters = data('simulacra');
  const relics = data('relics');
  for (const mode of ['gacha', 'mmo']) {
    const standard = mode === 'gacha';
    const weapons = standard
      ? rows(base + 'StaticWeaponDataTable', overseas + 'Weapon/StaticWeaponDataTable_Overseas')
      : rows(mmo + 'StaticWeaponDataTable_MMO');
    const levels = standard
      ? rows(base + 'WeaponUpgradeStarData', overseas + 'Weapon/WeaponUpgradeStarData_Overseas')
      : rows(base + 'WeaponUpgradeStarData_MMO');
    const traits = rows(
      standard ? base + 'ImitationLikeabilityDataTable' : mmo + 'ImitationLikeabilityDataTable_MMO',
    );
    for (const item of characters[mode]) {
      const add = owner('simulacra/' + mode, item);
      const weapon = weapons.get(lower(item.weapon_id));
      if (weapon) {
        for (const [i, skill] of (weapon.value.WeaponSkillList ?? []).entries()) {
          const slot = 'skill/' + skill;
          add(slot, weapon, 'WeaponSkillList/' + i, skill);
          // Branches share a parent ability. A parent's effects cannot be
          // attributed to every individual hit listed in its tooltip.
          const tipRow = skillTips.get(lower(skill));
          if (!tipRow) continue;
          const texts = Object.values(item.weapon?.skills ?? {}).flat() as {
            id: string;
            name_en: string;
            desc_en: string;
          }[];
          for (const [j, entry] of (tipRow.value.GABranchStruct ?? []).entries()) {
            const text = texts.find((t) => t.id === entry.Key);
            if (text)
              skillText.run(
                'simulacra/' + mode,
                item.id,
                slot,
                tipRow.file,
                '/0/Rows/' + tipRow.key + '/GABranchStruct/' + j + '/Key',
                text.id,
                text.name_en ?? null,
                text.desc_en ?? null,
              );
          }
        }
        const pack = lower(weapon.value.UpgradeStarPackID);
        const steps = [...levels.values()].filter((row) => lower(row.key.replace(/_\d+$/, '')) === pack);
        const buffs = (row: Row) =>
          row.value.Buffs.map(
            (b: { BuffObject: { AssetPathName: string } }) => b.BuffObject.AssetPathName,
          ) as string[];
        for (const step of steps) {
          const n = Number(step.key.split('_').pop());
          const previous = levels.get(pack + '_' + (n - 1));
          const text = item.advancements?.find((a: { star: number }) => a.star === n)?.description;
          for (const [i, ref] of buffs(step).entries()) {
            const delta = previous
              ? buffs(previous).includes(ref)
                ? 'retained'
                : 'added'
              : n === 0
                ? 'base'
                : 'unknown';
            add('A' + n, step, 'Buffs/' + i + '/BuffObject/AssetPathName', ref, text, delta);
          }
        }
      }
      const trait = traits.get(lower(item.imitation_id));
      if (trait)
        for (const [i, step] of trait.value.UpgradeLikeabilityArray.entries()) {
          const affinity = step.Condition?.LikeabilityValue;
          const text = item.traits?.find((a: { affinity: number }) => a.affinity === affinity)?.description;
          for (const [j, award] of step.Awards.entries()) {
            add(
              'trait/' + affinity,
              trait,
              'UpgradeLikeabilityArray/' + i + '/Awards/' + j + '/BuffClass/AssetPathName',
              award.BuffClass?.AssetPathName,
              text,
            );
          }
        }
    }

    const artifacts = standard
      ? rows(
          base + 'Artifact/NewArtifactDataTable',
          base + 'Artifact/ArtifactDataTable',
          overseas + 'Artifact/ArtifactDataTable_Overseas',
        )
      : rows(balance + 'ArtifactDataTable_Balance');
    const upgrades = standard
      ? rows(overseas + 'Artifact/ArtifactAdvanceAttributeDataTable_Overseas')
      : rows(balance + 'ArtifactAdvanceAttributeDataTable_Balance');
    for (const item of relics[mode]) {
      const add = owner('relics/' + mode, item);
      const row = artifacts.get(lower(item.canonical_id));
      if (!row) continue;
      add(
        'initial',
        row,
        'InitialSkill/SkillTemplate/AssetPathName',
        row.value.InitialSkill?.SkillTemplate?.AssetPathName,
        item.desc_en,
      );
      for (const [i, skill] of (row.value.InitialPassiveSkills ?? []).entries()) {
        add(
          'passive',
          row,
          'InitialPassiveSkills/' + i + '/SkillTemplate/AssetPathName',
          skill.SkillTemplate?.AssetPathName,
        );
      }
      for (const step of upgrades.values()) {
        if (
          !step.value.AttributeID ||
          step.value.AttributeID === 'None' ||
          step.value.AttributeID !== row.value.AdvanceAttributeID
        )
          continue;
        const star = step.value.CardStar + 1;
        const text = item.stars?.find((x: { star: number }) => x.star === star)?.description;
        add(
          'star/' + star,
          step,
          'InsteadSkill/SkillTemplate/AssetPathName',
          step.value.InsteadSkill?.SkillTemplate?.AssetPathName,
          text,
        );
        for (const [i, skill] of (step.value.IncreasePassiveSkills ?? []).entries()) {
          add(
            'star/' + star,
            step,
            'IncreasePassiveSkills/' + i + '/SkillTemplate/AssetPathName',
            skill.SkillTemplate?.AssetPathName,
            text,
          );
        }
      }
    }
  }

  const pets = data('pets');
  const modules = rows(base + 'Pet/DT_FightPetSkillModule');
  for (const family of pets.modules)
    for (const level of family.levels ?? []) {
      const add = owner('pet-modules', level);
      const row = modules.get(lower(level.id));
      if (row)
        add(
          'module',
          row,
          'SkillModuleBuff/AssetPathName',
          row.value.SkillModuleBuff?.AssetPathName,
          level.desc_en,
        );
    }
  const petRows = rows(base + 'Pet/PetDataTable');
  const mmoPets = rows(base + 'Pet/PetDataTable_MMO');
  const advances = rows(base + 'Pet/PetAdvanceDataTable', base + 'Pet/PetAdvanceDataTable_MMO');
  for (const pet of pets.items) {
    if (pet.category !== 'combat') continue;
    const add = owner('pets', pet);
    const row = pet.id.startsWith('MMO_') ? mmoPets.get(lower(pet.id.slice(4))) : petRows.get(lower(pet.id));
    if (!row) continue;
    add('pet-class', row, 'PetClass/AssetPathName', row.value.PetClass?.AssetPathName);
    for (const step of advances.values()) {
      if (step.key.replace(/_\d+$/, '') !== row.value.PetAdvancePack) continue;
      for (const [i, buff] of (step.value.BuffObject ?? []).entries()) {
        add(step.key, step, 'BuffObject/' + i + '/AssetPathName', buff.AssetPathName);
      }
    }
  }
  for (const [mode, effects] of Object.entries(data('oow/effects').modes)) {
    for (const [index, effect] of (
      effects as { id: string; name: { en: string }; description: { en: string }; source: { asset: string } }[]
    ).entries()) {
      const add = owner('oow/' + mode, { id: effect.id, name: effect.name.en });
      add(
        'effect',
        { file: 'en/oow/effects', key: mode + '/' + index, value: {} },
        'source/asset',
        effect.source.asset,
        effect.description.en,
      );
    }
  }
  const items = rows(base + 'Item/ItemConfigs', base + 'Item/ItemConfigs_OS');
  const dishes = rows(base + 'cooking/CookingFoodDataTable', overseas + 'Extra/CookingFoodDataTable_Overseas');
  const mmoDishes = rows(mmo + 'cooking/CookingFoodDataTable_MMO');
  for (const kind of ['food', 'food-mmo', 'items', 'items-mmo']) {
    const list = data(kind);
    for (const item of kind.startsWith('food') ? [...list.items, ...list.potions] : Object.values(list)) {
      if (!item?.id) continue;
      const add = owner(kind, item);
      const key = lower(kind === 'food-mmo' ? item.id.replace(/^mmo_/, '') : item.id);
      const food = kind === 'food-mmo' ? mmoDishes : dishes;
      const row = (kind.startsWith('food') ? food.get(key) : undefined) ?? items.get(key);
      if (!row) continue;
      for (const [i, buff] of (row.value.Buffs ?? []).entries()) {
        add('use', row, 'Buffs/' + i + '/BuffClass/AssetPathName', buff.BuffClass?.AssetPathName, item.effect_text);
      }
      add('skill', row, 'UsingItemSkill/AssetPathName', row.value.UsingItemSkill?.AssetPathName);
    }
  }
  // All English projections, including nested data and modes without bespoke
  // adapters. Exact package references only, with no inferred entity identity.
  const siteRef = db.prepare('INSERT INTO site_refs VALUES(?,?,?)');
  function visitSite(file: string, value: unknown, pointer: string) {
    if (typeof value === 'string' && /^(?:\/Game\/|Hotta\/Content\/)/.test(value)) {
      const key = lower(value.replace(/^\/Game\//, content).split('.')[0]);
      if (relevant.has(key)) siteRef.run(file, pointer, assets.get(key)!);
    } else if (value && typeof value === 'object') {
      for (const [k, v] of Object.entries(value)) {
        visitSite(file, v, pointer + '/' + k.replace(/~/g, '~0').replace(/\//g, '~1'));
      }
    }
  }
  for (const file of fs.readdirSync(site, { recursive: true, encoding: 'utf8' }).sort()) {
    if (!file.endsWith('.json')) continue;
    const raw = fs.readFileSync(path.join(site, file), 'utf8');
    if (raw.includes('/Game/') || raw.includes('Hotta/Content/')) {
      visitSite(file.split(path.sep).join('/'), JSON.parse(raw), '');
    }
  }
  const save = db.prepare('INSERT INTO routes VALUES(?,?,?,?)');
  const direct = new Set(
    db
      .prepare('SELECT asset FROM modifiers UNION SELECT asset FROM executions')
      .all()
      .map((r) => r.asset),
  );
  db.exec('CREATE TABLE package_names(asset TEXT PRIMARY KEY, name TEXT COLLATE NOCASE)');
  const packageName = db.prepare('INSERT INTO package_names VALUES(?,?)');
  for (const asset of direct) packageName.run(asset, leaf(String(asset)));
  db.exec('CREATE VIEW tip_candidates AS SELECT n.asset,t.* FROM package_names n JOIN tips t ON n.name=t.key');
  for (const key of relevant) {
    const start = assets.get(key)!;
    const queue = new Map<string, [string, string][]>([[start, []]]);
    for (const [asset, trace] of queue) {
      if (direct.has(asset)) save.run(start, asset, trace.length, JSON.stringify(trace));
      for (const [field, target] of graph.get(asset) ?? []) {
        if (!queue.has(target)) queue.set(target, [...trace, [field, target]]);
      }
    }
  }
  db.exec(`
    CREATE INDEX sources ON edges(source);
    CREATE VIEW table_refs AS SELECT source,field,target FROM edges WHERE field LIKE '%/Rows/%';
    CREATE INDEX targets ON edges(target);
    CREATE INDEX categories ON modifiers(module,attribute);
    CREATE INDEX owners ON roots(kind,id);
    CREATE INDEX reverse_paths ON routes(asset);
    CREATE INDEX targets_of_roots ON roots(target);
    CREATE VIEW calculations AS SELECT r.rowid AS root,r.*,p.depth,p.trace,e.asset,e.pointer,e.attribute
      FROM roots r JOIN routes p ON r.target=p.start JOIN executions e ON p.asset=e.asset
      WHERE r.evidence<>'unresolved';
    CREATE VIEW site_links AS SELECT e.source,e.field,e.target,t.depth,t.trace,m.asset,m.pointer,m.module,m.attribute
      FROM site_refs e JOIN routes t ON e.target=t.start JOIN modifiers m ON m.asset=t.asset;
    CREATE VIEW table_links AS SELECT e.source,e.field,e.target,t.depth,t.trace,m.asset,m.pointer,m.module,m.attribute
      FROM table_refs e JOIN routes t ON e.target=t.start JOIN modifiers m ON m.asset=t.asset;
    CREATE VIEW links AS SELECT r.rowid AS root,r.*,
      CASE WHEN p.asset LIKE '%Balance%' THEN 'balance-path' WHEN p.asset LIKE '%MMO%' THEN 'mmo-path' END AS path_hint,p.depth,p.trace,m.asset,m.pointer,m.module,m.attribute,m.operation
      FROM roots r JOIN paths p ON p.root=r.rowid JOIN modifiers m ON p.asset=m.asset;
    CREATE VIEW magnitudes AS
      WITH inputs AS (SELECT asset,pointer,coalesce(json_extract(raw,'$.GameplayModifierInfo.ModifierMagnitude'),
        json_extract(raw,'$.ModifierMagnitude')) mag FROM modifiers)
      SELECT asset,pointer,json_extract(mag,'$.MagnitudeCalculationType') method,
        CASE WHEN json_extract(mag,'$.MagnitudeCalculationType')='EGameplayEffectMagnitudeCalculation::ScalableFloat'
          THEN json_extract(mag,'$.ScalableFloatMagnitude') END scalable,
        CASE WHEN json_extract(mag,'$.MagnitudeCalculationType')='EGameplayEffectMagnitudeCalculation::CustomCalculationClass'
          THEN json_extract(mag,'$.CustomMagnitude.CalculationClassMagnitude.ObjectPath') END calculation
        FROM inputs;
    CREATE VIEW stacking AS
      SELECT m.asset, m.pointer, m.module, m.attribute, m.operation, p.owner AS policy_pointer,
        json_extract(p.raw,'$.StackingType') AS stacking_type,
        json_extract(p.raw,'$.StackLimitCount') AS stack_limit,
        json_extract(p.raw,'$.StackDurationRefreshPolicy') AS refresh,
        json_extract(p.raw,'$.StackPeriodResetPolicy') AS period_reset,
        json_extract(p.raw,'$.StackExpirationPolicy') AS expiration,
        json_extract(p.raw,'$.DurationPolicy') AS duration,
        json_extract(m.raw,'$.IsDynamicCalc') AS dynamic_calc, g.method, g.calculation
      FROM modifiers m JOIN magnitudes g USING(asset,pointer)
      LEFT JOIN effect_policies p USING(asset,pointer)
      WHERE m.pointer NOT LIKE '%/CustomApplicationRequirement/%';
    CREATE VIEW gaps AS SELECT c.* FROM catalog c WHERE NOT EXISTS (
      SELECT 1 FROM roots r JOIN paths p ON p.root=r.rowid WHERE r.kind=c.kind AND r.id=c.id);
    CREATE INDEX tip_names ON tips(key COLLATE NOCASE);
    CREATE VIEW manual AS SELECT l.key,l.label,m.asset,COUNT(DISTINCT p.root) AS roots
      FROM labels l LEFT JOIN label_matches m ON l.key=m.key
      LEFT JOIN paths p ON p.asset=m.asset WHERE l.kind='valueRenames' GROUP BY l.key,m.asset;
    CREATE VIEW unassigned AS SELECT * FROM modifiers m WHERE NOT EXISTS (SELECT 1 FROM paths p WHERE p.asset=m.asset);
    CREATE VIEW coverage AS SELECT c.kind,count(DISTINCT c.id) total,count(DISTINCT r.id) sourced,
      count(DISTINCT CASE WHEN p.asset IS NOT NULL THEN c.id END) linked,count(DISTINCT p.asset) packages
      FROM catalog c LEFT JOIN roots r USING(kind,id) LEFT JOIN paths p ON p.root=r.rowid GROUP BY c.kind;
    COMMIT;
  `);
  console.table(db.prepare('SELECT * FROM coverage').all());
  console.table(db.prepare('SELECT count(*) modifiers,count(DISTINCT asset) packages FROM modifiers').all());
  if (db.prepare('PRAGMA integrity_check').get()?.integrity_check !== 'ok') throw Error('SQLite integrity failure');
  // Quoted UTF-8 with a BOM for desktop spreadsheet applications.
  const fields = ['kind','id','name','slot','delta','module','attribute','operation','evidence','depth',
    'path_hint','description','source','field','target','trace','asset','pointer'];
  const csv = (s: unknown) => {
    const value = String(s ?? '');
    return '"' + (/^[=+@\t\r-]/.test(value) ? "'" : '') + value.replace(/"/g, '""') + '"';
  };
  const lines = [fields.join(',')];
  for (const row of db.prepare('SELECT l.*,c.name FROM links l JOIN catalog c USING(kind,id) ORDER BY kind,id,slot,asset,pointer,root').iterate()) {
    lines.push(fields.map(key => csv(row[key])).join(','));
  }
  fs.writeFileSync(path.join(out, 'links.csv'), '\uFEFF' + lines.join('\r\n') + '\r\n');
  db.close();
  fs.renameSync(temp, dbFile);
  if (publish) {
    publishMultype(dbFile, catalogs, 'apps/web/src/features/datamine/multype/generated', scan.updatedAt, root);
    // Keep the command's tsx loader. Only refresh on a completed, published scan.
    const report = path.join(out, "multiplier");
    fs.mkdirSync(report,{recursive:true});
    const result = spawnSync(process.execPath,[...process.execArgv,
      path.resolve("tools/patch-exporter/scripts/multype-research.ts"),"--web",root,report,catalogs,dbFile],{stdio:"inherit"});
    fs.writeFileSync(path.join(report,"status.json"),JSON.stringify({version,updatedAt:scan.updatedAt,success:result.status===0})+"\n");
    if (result.status!==0) throw result.error ?? new Error("Multiplier validation failed. Check the catalog, source links and reviewed conditions.");
  }
}

withGameDataLock(main).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
