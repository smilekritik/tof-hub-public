'use strict';

// Materialized datasets remain the provenance/export source. Runtime files are
// derived only from those datasets, never from independently authored game facts.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { publicDir, webDir } = require('../lib/site-paths.cjs');
const { createMatrixTraitIconResolver } = require('../lib/matrix-trait-icon.cjs');
const { SUPPORTED_LOCALES } = require('../../packages/i18n/src/constants.ts');
const { RUNTIME_DATASETS } = require('../../packages/contracts/src/runtime-datasets.ts');
const { projectBygone } = require('../../packages/game-domain/src/encounters/bygone-forecast.ts');

function writeRuntimeJson(target, value) {
  const contents = JSON.stringify(value) + '\n';
  // Docker bind mounts on Windows can prevent replacement of an open file.
  if (fs.existsSync(target) && fs.readFileSync(target, 'utf8') === contents) return;
  fs.mkdirSync(path.dirname(target), {recursive:true});
  const tmp = `${target}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(tmp, contents);
    try {
      fs.renameSync(tmp, target);
    } catch (error) {
      if (!['EPERM', 'EBUSY', 'EACCES'].includes(error.code)) throw error;
      // Copying into the existing file works when Windows denies renaming it.
      fs.copyFileSync(tmp, target);
    }
  } finally {
    if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
  }
}

const INFO = new Set(['simulacra', 'matrices', 'relics', 'pets', 'food', 'food-mmo', 'cosmetics', 'arts']);
const SIM_FIELDS = 'id slug canonical_id avatar_id imitation_id weapon_id matrix_suit_id matrix_suit_num name name_en name_ru weapon_name weapon_name_en weapon_name_ru element element_secondary element_combo_icon role role_icon resonance rarity server_mode edition has_matrices no_matrices season season_tag season_badge season_name_en season_name_ru avatar avatar_thumb portrait portrait_thumb card card_thumb detail_art detail_art_thumb icon icon_thumb art_focus base_stats max_stats efficiency_radar radar_abilities round_icon changelogs'.split(' ');
const pick = (row, fields) => Object.fromEntries(fields.filter(key => row[key] !== undefined).map(key => [key, row[key]]));
const COMP_FIELDS = {
  roles: 'id name_en name_ru short_en short_ru color bg_color icon',
  simulacra: 'id server_mode season imitation_id matrix_suit_num avatar trait_icon weapon_id name_en name_ru weapon_name_en weapon_name_ru weapon_icon icon element element_secondary element_combo_icon role role_icon rarity matrix_suit_id card trait_name_en trait_name_ru trait_desc_en trait_desc_ru release_order season_badge season_tag',
  matrices: 'id name_en name_ru quality icon suit_portrait remould_icon desc_2p_en desc_2p_ru desc_3p_en desc_3p_ru desc_4p_en desc_4p_ru simulacrum_id sim_name_en sim_name_ru carriers',
  relics: 'id server_mode edition name_en name_ru quality property icon desc_en desc_ru stars',
  pets: 'id name_en name_ru quality icon stars',
};

function summary(dataset, row) {
  if (dataset === 'simulacra') return { ...pick(row, SIM_FIELDS), ...(row.weapon?.icon ? {weapon: {icon: row.weapon.icon}} : {}) };
  if (dataset === 'relics') {
    const {variants, ...rest} = row;
    // All star text stays searchable and the card's passive-stat parser is unchanged.
    return rest;
  }
  if (dataset === 'pets' && row.category === 'combat') {
    const {skills, stats_progression, stars, ...rest} = row;
    return {...rest,skills:Array.isArray(skills) ? skills.map(skill=>pick(skill,['name','name_en','name_ru'])) : skills};
  }
  // These catalogs render/search descriptions, recipes, matrix pieces/effects,
  // module ranks or image metadata in the list itself. Keep those fields.
  return row;
}

// Keep the full combat catalog and its multilingual source text off the Info page.
// Each hint is local to one source and rank. Never infer a module from the prose.
function sharedBuffOccurrences(rules, pct) {
  const base = rules.find(r => !r.previewCopies && r.stat !== 'unknown' && r.links?.length);
  if (!base || base.stat === 'flatAtk') return 0;
  const mentions = Array.from((base.original?.en ?? base.en ?? '').matchAll(/(\d+(?:\.\d+)?)\s*%/g))
    .filter(match => Number(match[1]) === pct).length;
  if (mentions < 2) return 0;
  const module = base.links[0][0];
  const attributes = new Set(base.links.map(([, attribute]) => attribute));
  const sources = new Set();
  for (const rule of rules) {
    if (!rule.links?.length) return 0;
    if (rule.previewCopies) {
      // Copy previews also include unrelated attributes from the same advancement.
      // Only bind them to a matching final-damage link, including the source file.
      if (base.stat !== 'final' || !rule.links.some(([m, a, file]) =>
        base.links.some(([bm, ba, bf]) => bm === m && ba === a && bf === file))) return 0;
    } else {
      // Rule order is not a reliable order of clauses in a localized description.
      // A shared label is safe only for identical sets of multiplier columns.
      if (rule.stat !== base.stat || rule.links.some(([m, a]) => m !== module || !attributes.has(a))
        || new Set(rule.links.map(([, attribute]) => attribute)).size !== attributes.size) return 0;
    }
    // Alternative activation paths can emit multiple rules for the same clause.
    sources.add(JSON.stringify([rule.group, rule.elements, !!rule.previewCopies]));
  }
  if (sources.size > 1) return sources.size === mentions ? mentions : 0;
  // A single scoped rule may list each affected element separately in the text.
  const elements = new Set(base.elements).size;
  return elements === mentions && attributes.size === elements
    ? mentions : 0;
}

// Only bind a normal-attack clause to a dedicated linked modifier. These hints
// also cover the cap, but neither number is an unconditional calculator rule.
function normalAttackHints(rule, add) {
  if (!rule.key.startsWith('trait/') || rule.stat !== 'final') return;
  const links = rule.links?.filter(([, attribute, file]) =>
    attribute === 'FinalDamageExtraUpMult' && /Melee(?:DMG|Damage)Up/i.test(file));
  if (!links?.length) return;
  const text = rule.original?.en ?? rule.en ?? '';
  const clause = /normal attack damage(?: of [^%.,\n]+?)?(?: is increased)? by (\d+(?:\.\d+)?)%(?:, up to (\d+(?:\.\d+)?)%)?/gi;
  for (const match of text.matchAll(clause)) {
    for (const value of match.slice(1)) if (value) add(rule.key, Number(value), rule.stat, links);
  }
}

// Some rules store the total at one target. The tooltip instead needs the
// base, per-target increment and cap printed in the skill description.
function targetStackHints(rule, add) {
  if (!rule.stackTotals?.length || !rule.key.startsWith('weapon/')) return;
  const parts = /by (\d+(?:\.\d+)?)%, with an additional (\d+(?:\.\d+)?)% for each target hit, up to (\d+(?:\.\d+)?)%/i.exec(rule.en);
  if (!parts) return;
  const [base, step, cap] = parts.slice(1).map(Number);
  if (rule.stackTotals.at(-1) !== cap || rule.stackTotals.some((value, i) =>
    Math.abs(value - Math.min(base + (i + 1) * step, cap)) > 1e-6)) return;
  for (const pct of [base, step, cap]) add(rule.key, pct, rule.stat, rule.links);
}

// Match a rule's own excerpt first. For a sentence containing multiple equal
// percentages, only use the wording to select among existing Multype links.
function occurrenceColumns(rules, pct) {
  const plans = {};
  for (const locale of ['en', 'ru']) {
    const base = rules[0];
    const original = base.original?.[locale] ?? base[locale] ?? '';
    // Info highlights only the selected rank in a matrix percentage range.
    // Use that same text for both the occurrence count and excerpt matching.
    const rank = base.key.startsWith('matrix/') ? Number(base.key.split('/').at(-1)) : undefined;
    const visible = line => rank === undefined ? line : line.replace(/крит\.\s+/gi, 'крит ')
      .replace(/(получаем[а-яё]+ целью),/gi, '$1').replace(
      /\d+(?:[.,]\d+)?\s*%(?:\s*\/\s*\d+(?:[.,]\d+)?\s*%)+/g,
      range => range.split(/\s*\/\s*/)[rank] ?? range);
    const text = visible(original);
    const matches = [...text.matchAll(/(\d+(?:[.,]\d+)?)\s*%/g)]
      .filter(m => Number(m[1].replace(',', '.')) === pct);
    if (matches.length < 2) continue;
    const slots = matches.map(() => null);
    const contexts = matches.map(({index, 0: token}) => {
      const before = text.slice(0, index).split(/[%.,;!?\n]|\s(?:and|и)\s/i).at(-1);
      const after = text.slice(index + token.length).split(/[%.,;!?\n]|\s(?:and|и)\s/i)[0];
      return (before + ' % ' + after).toLowerCase();
    });
    for (const rule of rules) {
      const links = rule.links;
      if (!links?.length || ['unknown', 'flatAtk'].includes(rule.stat)
        || links.some(([module]) => module !== links[0][0])) continue;
      const quote = visible(rule[locale] ?? '');
      const start = quote ? text.indexOf(quote) : -1;
      const inQuote = start >= 0 && text.lastIndexOf(quote) === start
        ? matches.map((m, i) => m.index >= start && m.index < start + quote.length ? i : -1).filter(i => i >= 0)
        : [];
      let positions = inQuote;
      if (positions.length !== 1) {
        const tests = {
          final: /(?:final (?:dmg|damage)|(?:конечн|итогов)\S* урон)/,
          elemental: /(?:elemental|volt|flame|frost|physical|altered) (?:damage|dmg)|урон\S* (?:от )?(?:холод|электрич|огн|льд)|стихийн\S* урон/,
          taken: /damage (?:received|to targets)|получаем\S* .*урон|урона по целям/,
          critDamage: /crit(?:ical)? (?:damage|dmg)|критическ\S* урон|крит\.? урон/,
          common: /\batk\b|атк/,
          enemyAtk: /(?:reduc|decreas|уменьш|снижа).*(?:atk|атк)/,
          atk: /(?:increas|увелич).*(?:atk|атк)|(?:atk|атк|атака).*увелич/,
          ignore: /ignor|игнор/,
        };
        let pattern = tests[rule.stat];
        if (rank !== undefined && rule.stat === 'taken') pattern = /damage taken|получаем\S*\s+целью/;
        else if (rank !== undefined && rule.stat === 'atk') pattern = /\batk\b|all attack|атк|типы атаки/;
        else if (rank !== undefined && rule.stat === 'elemental') pattern = /(?:elemental|volt|flame|frost|physical|altered) (?:damage|dmg)|урон от (?:пламен|холод|электрич|огн|льд)|(?:стихийн|ледян)\S* урон/;
        else if (rule.stat === 'taken' && rule.elements?.length === 1) {
          pattern = {Frost: /frost|холод|ледян/, Physical: /physical|физическ/, Volt: /volt|электрич/,
            Flame: /flame|огн/, Altered: /altered|аберрац/}[rule.elements[0]];
        } else if (rule.stat === 'final' && rule.group?.endsWith('/discharge')) pattern = /discharge|разрядк/;
        else if (rule.stat === 'final' && rule.group?.endsWith('/skill')) pattern = /skill damage|урон от навыков/;
        if (!pattern) continue;
        positions = contexts.flatMap((line, i) => pattern.test(line) ? [i] : []);
      }
      if (positions.length !== 1) continue;
      const i = positions[0];
      const entry = {module: links[0][0], columns: {[rule.stat]: [...new Set(links.map(([, attr]) => attr))]}};
      if (slots[i] && JSON.stringify(slots[i]) !== JSON.stringify(entry)) {
        slots.fill(null);
        break;
      }
      slots[i] = entry;
    }
    if (slots.some(Boolean)) plans[locale] = slots;
  }
  // Other translations can use the same ordering only if both source texts
  // agree. The renderer also checks the number of visible occurrences.
  if (plans.en && JSON.stringify(plans.en) === JSON.stringify(plans.ru)) return { shared: plans.en };
  return plans;
}

function* matrixAttackRules(catalog, build) {
  for (const matrix of build.matrices ?? []) {
    for (const effect of matrix.effects ?? []) {
      const base = 'matrix/' + matrix.id + '/' + effect.level + 'pc/';
      for (const bonus of effect.attackPercentBonuses ?? []) {
        for (const [rank, value] of bonus.values.entries()) {
          const key = base + rank;
          if (catalog.rules?.[key]?.some(r => r.stat === 'atk' || r.stat === 'common')) continue;
          yield {key, pct: value * 100, stat: 'atk', links: catalog.matrixAttackLinks?.[key], stacks: bonus.maxStacks};
        }
      }
    }
  }
}

function projectSimulacraBuffs(catalog, build, reviewed, scoped) {
  const index = {};
  function add(key, pct, stat, links) {
    if (!Number.isFinite(pct) || !pct || !links?.length || ['unknown','flatAtk'].includes(stat)) return;
    const modules = new Set(links.map(([module]) => module));
    if (modules.size !== 1) return;
    const values = index[key.toLowerCase()] ??= {};
    const effects = values[Number(Math.abs(pct).toFixed(6))] ??= {};
    const stats = effects[links[0][0]] ??= {};
    const columns = stats[stat] ??= [];
    for (const [, attribute] of links) if (!columns.includes(attribute)) columns.push(attribute);
  }
  for (const rules of Object.values(catalog.rules)) {
    const groups = new Map();
    for (const rule of rules) {
      if (rule.conflict || !/^(weapon|trait|matrix|relic)\//.test(rule.key) || !Number.isFinite(rule.pct)) continue;
      // A relic upgrade shows just its increment, not the combined calculator value.
      if (rule.key.startsWith('relic/') && rule.rankBonus) {
        add(rule.key, rule.rankBonus.extra, rule.stat, rule.links);
        continue;
      }
      add(rule.key, rule.pct, rule.stat, rule.links);
      normalAttackHints(rule, add);
      targetStackHints(rule, add);
      const id = rule.key.toLowerCase() + '/' + Math.abs(rule.pct).toFixed(6);
      if (!groups.has(id)) groups.set(id, []);
      groups.get(id).push(rule);
    }
    for (const group of groups.values()) {
      const source = index[group[0].key.toLowerCase()];
      const pct = Number(Math.abs(group[0].pct).toFixed(6));
      if (!source?.[pct]) continue;
      const count = sharedBuffOccurrences(group, pct);
      if (count > 1) (source.repeats ??= {})[pct] = count;
      else {
        const plan = occurrenceColumns(group, pct);
        if (plan.en || plan.ru || plan.shared) (source.positions ??= {})[pct] = plan;
      }
    }
  }
  for (const {hint, owner, module, attributes, file} of reviewed) {
    if (hint && build.weapons.some(weapon => weapon.id === owner.id)) add('weapon/' + owner.id + '/' + owner.slot, hint.pct, hint.stat,
      attributes.map(attribute => [module, attribute, file]));
  }
  for (const weapon of build.weapons) {
    for (const resonance of weapon.resonances ?? []) {
      const key = 'weapon/' + weapon.id + '/skill/' + resonance.id;
      add(key, resonance.attackPercent * 100, 'atk', catalog.resonanceLinks?.[resonance.id]);
      for (const rule of catalog.rules['weapon/' + weapon.id] ?? []) {
        if (rule.key.endsWith('/A0') && !rule.conflict && rule.elements?.includes(resonance.element)) {
          add(key, rule.pct, rule.stat, rule.links);
        }
      }
    }
  }
  const relicIds = new Set(build.relics?.map(relic => relic.id.toLowerCase()));
  for (const rule of scoped) {
    if (rule.key.startsWith('relic/') && !relicIds.has(rule.key.split('/')[1].toLowerCase())) continue;
    add(rule.key, rule.values[0], rule.stat, rule.links);
  }
  for (const rule of matrixAttackRules(catalog, build)) add(rule.key, rule.pct, rule.stat, rule.links);
  return index;
}

// The scan records how a file was reached. A rule identifies which panel
// actually grants one of its modifiers. Resolve that distinction before
// collapsing files into the compact module/attribute lists used by Dev Data.
function simulacraSources(scan, snapshot, characters, catalog, extra, reviewed) {
  const sources = {};
  const panels = new Map();
  for (const character of characters) {
    const owner = 'simulacra/gacha:' + character.id;
    const register = (kind, slot) => {
      const key = (kind + '/' + character.id + '/' + slot).toLowerCase();
      panels.set(key, {owner, slot});
    };
    register('weapon', 'A0');
    for (const row of character.advancements ?? []) register('weapon', 'A' + row.star);
    for (const row of character.traits ?? []) register('trait', 'trait/' + row.affinity);
    const skills = character.weapon?.skillsByCategory ?? character.weapon?.skills ?? {};
    for (const skill of Object.values(skills).flat()) {
      if (skill.id) register('weapon', 'skill/' + skill.id);
    }
  }
  for (const {owner} of reviewed) {
    if (owner.kind === 'simulacra/gacha' && /^S\d+$/.test(owner.slot)) {
      panels.set(('synthesis/' + owner.id + '/' + owner.slot).toLowerCase(),
        {owner: owner.kind + ':' + owner.id, slot: owner.slot});
    }
  }
  const claimed = new Set();
  const scoped = [];
  const triple = (module, attribute, file) => JSON.stringify([module, attribute, file]);
  function add(owner, slot, module, attribute) {
    const slots = sources[owner] ??= {};
    const modules = slots[slot] ??= {};
    const attributes = modules[module] ??= [];
    if (!attributes.includes(attribute)) attributes.push(attribute);
  }
  function bind(key, links, display) {
    const target = panels.get(key.toLowerCase());
    // Matrix and relic triggers do not grant the set bonus to the weapon.
    if (!target && !/^(matrix|relic)\//.test(key)) return;
    for (const [module, attribute, file] of links ?? []) {
      if (!snapshot.mapping[module]?.[attribute]?.includes(file)) continue;
      claimed.add(triple(module, attribute, file));
      if (!target) continue;
      add(target.owner, target.slot, module, attribute);
      // Scoped hits can annotate the matching panel without entering general DPS.
      if (display?.format === 'fightingSpirit') {
        scoped.push({key, stat:'final', values:display.values, links:[[module, attribute, file]]});
      }
    }
  }
  for (const group of Object.values(catalog.rules)) {
    for (const rule of group) {
      if (!rule.conflict && rule.stat !== 'unknown') bind(rule.key, rule.links);
    }
  }
  for (const [key, rules] of Object.entries(extra)) {
    for (const rule of rules) {
      if (rule.display?.format === 'review') continue;
      bind(key, rule.links, rule.display);
      if (key.startsWith('relic/') && rule.display?.values?.length === 1 &&
          rule.links?.every(([module, attribute, file]) => snapshot.mapping[module]?.[attribute]?.includes(file))) {
        scoped.push({key, stat:rule.stat, values:rule.display.values, links:rule.links});
      }
    }
  }
  for (const {owner, module, attributes, file} of reviewed) {
    for (const attribute of attributes) {
      if (!snapshot.mapping[module]?.[attribute]?.includes(file)) continue;
      claimed.add(triple(module, attribute, file));
      add(owner.kind + ':' + owner.id, owner.slot, module, attribute);
    }
  }
  for (const [owner, rows] of Object.entries(scan.characters)) {
    for (const row of rows) {
      if (owner.startsWith('simulacra/gacha:') && claimed.has(triple(row.module, row.attribute, row.file))) continue;
      add(owner, row.slot, row.module, row.attribute);
    }
  }
  return {sources, scoped};
}

// Team buffs live on a linked A0 effect. Some weapon tips already include the
// bonus in their resonance paragraph, others omit the entire passive.
function benedictionPassives(characters, snapshot, catalog, build) {
  const passives = {};
  const panels = {};
  for (const character of characters) {
    const owner = 'weapon/' + character.id;
    for (const rule of catalog.rules?.[owner] ?? []) {
      if (rule.conflict || rule.key !== owner + '/A0' || rule.group !== rule.key + '/benediction' ||
          !rule.team || rule.role !== 'healer' || rule.stat !== 'atk') continue;
      const [module, attribute, file] = rule.links[0];
      const [element] = rule.elements;
      if (rule.links.length !== 1 || rule.elements.length !== 1 ||
          snapshot.benediction?.[file] !== rule.pct || !snapshot.mapping[module]?.[attribute]?.includes(file) ||
          !snapshot.owners[file]?.some(row => row.kind === 'simulacra/gacha' && row.id === character.id && row.slot === 'A0')) {
        throw Error('Inconsistent Benediction passive: ' + rule.key);
      }
      const id = file.replace(/\.json$/, '');
      const existing = character.weapon.skills.passives.find(skill => skill.id === id ||
        (skill.desc_display_en || skill.desc_en || skill.description || '').split(/\r?\n/).some(line =>
          /benediction/i.test(line) && /team/i.test(line) && line.toLowerCase().includes(element.toLowerCase() + ' atk') &&
          [...line.matchAll(/(\d+(?:\.\d+)?)\s*%/g)].some(match => Number(match[1]) === rule.pct)));
      panels[(character.id + '/A0/' + file).toLowerCase()] = 'passive-' + (existing?.id || id);
      if (existing) continue;
      const role = build.roleResonances.items.find(item => item.id === rule.role);
      (passives[character.id] ??= []).push({
        id, key: rule.key, element, pct: rule.pct, role: role.name,
        icon: build.elementIcons[element]?.icon, en: rule.en, ru: rule.ru,
      });
    }
  }
  return {passives, panels};
}

function buildSimulacraBuffs(root = path.join(publicDir, 'game-data'), catalog, build) {
  const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
  const features = path.join(webDir, 'src/features');
  const scan = read(path.join(features, 'datamine/multype/generated/simulacra.json'));
  const snapshot = read(path.join(features, 'datamine/multype/generated/snapshot.json'));
  const stages = read(path.join(features, 'simulacra/generated/synesthesia-sources.json'));
  catalog ??= read(path.join(root, 'multiplier.json'));
  build ??= read(path.join(root, 'build-page.json'));
  if (scan.scan.generatedAt !== snapshot.scan.generatedAt || scan.scan.gameVersion !== snapshot.scan.gameVersion ||
      (catalog.version && catalog.version !== snapshot.scan.gameVersion)) {
    throw Error('Simulacra buff sources require the matching Multype snapshot and multiplier catalog');
  }
  const roster = path.join(root, 'en/simulacra.json');
  const characters = fs.existsSync(roster) ? read(roster).gacha ?? [] : [];
  const display = readMultypeDisplay();
  const extra = multypeExtraRules(snapshot, catalog, build, display);
  const {sources, scoped} = simulacraSources(scan, snapshot, characters, catalog, extra, stages.links);
  const hints = projectSimulacraBuffs(catalog, build, stages.links, scoped);
  const {passives} = benedictionPassives(characters, snapshot, catalog, build);
  writeRuntimeJson(path.join(root, 'runtime/simulacra-buffs.json'), {gameVersion:scan.scan.gameVersion, sources, hints, passives});
}

function projectInfo(dataset, data, write, growth = {}) {
  const output = {...data, _runtime: 1};
  // Drop redundant legacy mirrors; consumers already use the canonical collection.
  const aliases = {
    simulacra: ['items'], matrices: ['suits'], relics: ['relics'], pets: ['pets', 'modules'],
    food: ['dishes'], cosmetics: ['chatStickers', 'badges', 'avatars', 'avatarFrames', 'chatBackgrounds', 'mounts', 'outfits', 'titles', 'cutePets', 'enemies'],
  };
  for (const key of aliases[dataset] || []) {
    const canonical = dataset === 'simulacra' ? 'gacha' : key === 'modules' ? 'module_families' : 'items';
    if (Array.isArray(data[canonical])) delete output[key];
  }
  if (dataset === 'relics' && Array.isArray(data.gacha) && Array.isArray(data.mmo)) delete output.items;
  for (const [collection, rows] of Object.entries(output)) {
    if (!Array.isArray(rows)) continue;
    output[collection] = rows.map(row => {
      if (!row || typeof row !== 'object' || !row.id) return row;
      const detail = dataset === 'simulacra' && growth[String(row.weapon_id).toLowerCase()]
        ? {...row, growth: growth[String(row.weapon_id).toLowerCase()]} : row;
      const compact = summary(dataset, row);
      if (compact === row) return row;
      const bytes = JSON.stringify(detail);
      const hash = createHash('sha256').update(bytes).digest('hex').slice(0,24);
      const file = `runtime/details/${dataset}/${hash}`;
      write(file, detail);
      return {...compact, _detail: file};
    });
  }
  return output;
}

/** Raid observations use the same content-addressed detail boundary as Info entities. */
function projectRaidRankings(data, write) {
  const {latestRaidBoards, firstRaidResult} = require('../../packages/game-domain/src/encounters/raid-rankings.ts');
  return {...data, boards: latestRaidBoards(data.boards).map(({raw: _raw, ...board}) => {
    const detail = {...board, entries: board.entries.map(({raw: _entryRaw, ...entry}) => entry)};
    const hash = createHash('sha256').update(JSON.stringify(detail)).digest('hex').slice(0,24);
    const file = `runtime/details/raid-rankings/${hash}`;
    write(file, detail);
    const first = firstRaidResult(detail);
    return {...detail, entries: first ? [first] : [], entryCount: detail.entries.length, _detail: file};
  })};
}

/** Ranking never reads pet skills, cosmetics, matrix growth or weapon descriptions. */
function projectRankingSource(data) {
  return {...pick(data,'schemaVersion titanMark reference statTypeIcons displayIcons elementIcons resistanceIcons demoDraft'.split(' ')),
    gear:(data.gear || []).map(({baseStats:_baseStats,...item})=>item),
    weapons:(data.weapons || []).map(weapon=>({...pick(weapon,['elements']),
      ...(weapon.selectableElements ? {selectableElements:weapon.selectableElements.map(row=>pick(row,['elements']))} : {})}))};
}

// Text-only modifiers that affect an existing bonus instead of adding a
// permanent percentage. Never feed these display hints back into the solver.
function multypeCritHints(scan, multiplier, rules) {
  const critical = scan.mapping.NoModule ?? {};
  const damage = new Set(critical.CritDam);
  for (const group of Object.values(multiplier.rules ?? {})) {
    for (const rule of group) {
      if (rule.conflict) continue;
      const text = rule.original?.en ?? rule.en ?? '';
      const [type, id, ...slot] = rule.key.split('/');
      if (type === 'trait' && rule.composition?.count) {
        const duration = /crit rate boost duration is (?:additionally )?extended by ([\d.]+) seconds/i.exec(text);
        if (!duration) continue;
        const links = (critical.FinalCrit ?? []).filter(file => scan.owners[file]?.some(owner =>
          owner.id === id && owner.slot === slot.join('/'))).map(file => ['NoModule', 'FinalCrit', file]);
        if (links.length) (rules[rule.key.toLowerCase()] ??= []).push({
          stat: 'critRate', seconds: Number(duration[1]), composition: rule.composition, links,
        });
      }
      if (type !== 'weapon' || rule.stat !== 'critRate') continue;
      const cap = /(?:converting up to |converted to crit damage, up to a maximum of )([\d.]+)% (?:of )?crit damage/i.exec(text);
      if (!cap) continue;
      for (const [module, attribute, file] of rule.links ?? []) {
        if (module !== 'NoModule' || attribute !== 'FinalCrit' || !/_Crit\.json$/i.test(file)) continue;
        const peer = file.replace(/\.json$/i, 'Dam.json');
        if (!damage.has(peer) || !scan.owners[peer]?.some(owner => owner.id === id)) continue;
        (rules[rule.key.toLowerCase()] ??= []).push({
          stat: 'critDamage', conversionCap: Number(cap[1]), links: [[module, 'CritDam', peer]],
        });
      }
    }
  }
}

// The list projection omits these fields. Keep hover text available without
// downloading the full simulacra catalog or fetching individual detail shards.
function readMultypeDisplay() {
  const file = path.join(webDir, 'src/features/datamine/multype/generated/display-links.json');
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  data.skills = new Set(data.rules.filter(row => row.key.includes('/skill/')).map(row => row.key.slice('weapon/'.length)));
  return data;
}

function multypeDescriptions(simulacra, locale) {
  const displaySkills = readMultypeDisplay().skills;
  const {owners} = require(path.join(webDir, 'src/features/datamine/multype/generated/snapshot.json'));
  const linked = new Set(Object.values(owners).flat().filter(row => row.slot.startsWith('skill/'))
    .map(row => (row.kind + ':' + row.id + '/' + row.slot).toLowerCase()));
  const texts = {};
  function add(key, value) {
    if (typeof value === 'string' && value.trim() && !/[{}]/.test(value)) texts[key.toLowerCase()] = value.trim();
  }
  for (const mode of ['gacha', 'mmo']) {
    for (const hero of simulacra[mode] ?? []) {
      const key = 'simulacra/' + mode + ':' + hero.id;
      // Keep canonical English search terms when the page catalog is translated.
      if (locale === 'en') {
        add('name/' + key, hero.name || hero.name_en);
        add('weapon/' + key, hero.weapon_name || hero.weapon_name_en);
      }
      for (const row of hero.advancements ?? []) add(key + '/A' + row.star, row.description);
      for (const row of hero.traits ?? []) add(key + '/trait/' + row.affinity, row.description);
      for (const [category, entries] of Object.entries(hero.weapon?.skillsByCategory ?? {})) {
        for (const skill of entries) {
          const path = (key + '/skill/' + skill.id).toLowerCase();
          if (category === 'passive' || linked.has(path) || linked.has(path.replace(/_skill(?:_os)?$/, '')) ||
            (mode === 'gacha' && displaySkills.has(hero.id + '/skill/' + skill.id))) {
            add('name/' + path, skill['name_' + locale] || skill.name || skill.name_en);
            add(path, skill['desc_display_' + locale] || skill.description || skill.desc_display_en);
          }
        }
      }
    }
  }
  return texts;
}

const scanTextInputs = ['simulacra', 'pets', 'food', 'food-mmo', 'items', 'items-mmo', 'oow/effects'];
const scanTextFile = path.join(webDir, 'src/features/datamine/multype/generated/scan-texts.json');

// Keep linked source descriptions and individual package tooltips separate.
// In particular, item lore is not evidence that the item grants a specific stat.
function scanDescriptions(dir, locale, simulacra, scan, extra) {
  const texts = multypeDescriptions(simulacra, locale);
  const read = key => {
    const file = path.join(dir, key + '.json');
    return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  };
  const linked = new Set();
  const autoUse = new Set();
  for (const owners of Object.values(scan.owners)) {
    for (const {kind,id} of owners) {
      linked.add(kind + ':' + id);
      if (kind === 'items' && /_autouse$/i.test(id) &&
          owners.some(row => row.kind === 'food' && row.id === id.replace(/_autouse$/i, ''))) autoUse.add(id);
    }
  }
  function add(kind, id, slot, value) {
    if (!linked.has(kind + ':' + id) || typeof value !== 'string' || !value.trim() || /[{}]|^DNT$/i.test(value.trim())) return;
    texts[(kind + ':' + id + '/' + slot).toLowerCase()] = value.trim();
  }
  for (const suffix of ['', '-mmo']) {
    const food = read('food' + suffix);
    const effects = new Map();
    for (const row of [...(food.items ?? []), ...(food.potions ?? [])]) {
      const effect = row.formatted_effects?.filter(Boolean).join('\n') || row.effect_text;
      add('food' + suffix, row.id, 'use', effect);
      if (effect) effects.set(row.id, effect);
    }
    const kind = 'items' + suffix;
    for (const item of Object.values(read(kind))) {
      if (!linked.has(kind + ':' + item.id)) continue;
      const id = autoUse.has(item.id) ? item.id.replace(/_autouse$/i, '') : item.id;
      const description = item['description_' + locale] || item.description_en;
      add(kind, item.id, 'use', effects.get(id) || description);
      add(kind, item.id, 'skill', description);
    }
  }
  const pets = read('pets');
  for (const family of pets.module_families ?? []) {
    for (const level of family.levels ?? [])
      add('pet-modules', level.id, 'module', level['desc_' + locale] || level.desc_en);
  }
  for (const pet of pets.items ?? []) add('pets', pet.id, 'pet-class', pet.description || pet.desc);
  for (const [mode, rows] of Object.entries(read('oow/effects').modes ?? {})) {
    for (const row of rows) add('oow/' + mode, row.id, 'effect', row.description?.[locale] || row.description?.en);
  }
  for (const mode of ['gacha', 'mmo']) {
    for (const hero of simulacra[mode] ?? []) {
      const prefix = 'simulacra/' + mode + ':' + hero.id.toLowerCase() + '/skill/';
      const skills = Object.values(hero.weapon?.skillsByCategory ?? {}).flat();
      for (const [parent, child] of Object.entries(extra.branches)) {
        if (!parent.startsWith(prefix) || texts[parent]) continue;
        const row = skills.find(skill => skill.id === child);
        const value = row?.['desc_display_' + locale] || row?.description || row?.desc_display_en;
        if (value && !/[{}]/.test(value)) texts['scan/' + parent] = value;
      }
    }
  }
  for (const [file, value] of Object.entries(extra.tips[locale] ?? {})) texts['file:' + file] = value;
  return texts;
}

// Only screen existing scan paths. Neither a keyword nor a file name can
// create an attribute, move it to another module or supply a numeric bonus.
function multypeScanAttributes(scan, texts, relics, matrices) {
  const descriptions = {...texts};
  for (const mode of ['gacha', 'mmo']) {
    for (const relic of relics[mode] ?? []) {
      const key = 'relics/' + mode + ':' + relic.id.toLowerCase();
      descriptions[key + '/initial'] = relic.description || relic.desc_en;
      for (const row of relic.stars ?? []) descriptions[key + '/star/' + row.star] = row.description || row.desc;
    }
  }
  for (const suit of matrices.items ?? []) {
    for (const effect of suit.effects ?? []) {
      for (const row of effect.stars ?? []) {
        descriptions['matrices:' + suit.id.toLowerCase() + '/' + effect.piece_count + 'pc/' + row.star] = row.text;
      }
    }
  }
  const patterns = {
    BreakDefMult: /shatter/i, BreakDefBeExtraMultUp: /shatter/i,
    BreakingSkillCoefficientMult: /weapon charge/i, DamageAggroScale: /taunt|aggro/i,
    FinalCrit: /crit(?:ical)? (?:rate|chance)/i, CritDam: /crit(?:ical)? (?:damage|dmg)/i,
    FinalDamageExtraUpMult: /final (?:damage|dmg)|(?:increas\w*|boost\w*) [^.\n]{0,40}(?:damage|dmg) (?:dealt |by |of )|(?:damage|dmg) increases/i,
    FinalDamageBeExtraDownMult: /(?:damage|dmg) reduction|reduc\w* [^.\n]{0,28}(?:damage|dmg) (?:taken|received)/i,
    FinalDamageBeExtraUpMult: /(?:damage|dmg) (?:taken|received)|take [^.\n]{0,20}more damage/i,
    HealUpMult: /heal(?:ing)? (?:effect|efficiency|by|bonus)/i, HealedUpMult: /healing received|received healing/i,
    MaxHealthMult: /(?:increase\w*|boost\w*) [^.\n]{0,20}max hp/i,
    MoveSpeedMult: /movement speed|moving speed|move speed/i, EnergyRecoverMult: /charge speed|energy recovery/i,
    EvadeBeanAdd: /dodge attempts?/i, HeadShotMult: /headshot/i, ATField: /a\.?t\.? field/i,
  };
  const elements = {Fire:'flame',Ice:'frost',Thunder:'volt',Phy:'physical',Superpower:'altered'};
  const stats = {AtkMult:'(?:atk|attack)',AtkExtraUpMult:'(?:damage|dmg)',DefMult:'(?:resistance|res)'};
  for (const [prefix, element] of Object.entries(elements)) {
    for (const [suffix, stat] of Object.entries(stats)) {
      patterns[prefix + suffix] = new RegExp('\\b' + element + ' ' + stat + '\\b', 'i');
    }
  }
  const supported = {};
  for (const columns of Object.values(scan.mapping)) {
    for (const [sub, files] of Object.entries(columns)) {
      const pattern = patterns[sub] ?? patterns[sub.replace(/^(Fire|Ice|Thunder|Phy|Superpower)/, '')];
      if (!pattern) continue;
      for (const file of files) {
        for (const row of scan.owners[file] ?? []) {
          const key = (row.kind + ':' + row.id + '/' + row.slot).toLowerCase();
          const text = descriptions[key];
          if (!text || /\{[^}]+\}/.test(text) || !pattern.test(text)) continue;
          (supported[key] ??= new Set()).add(sub);
        }
      }
    }
  }
  return Object.fromEntries(Object.entries(supported).map(([key, values]) => [key, [...values]]));
}

// A single icon per catalog entry, shared by every file and level in Multype.
function buildMultypeSources(root = path.join(publicDir, 'game-data'), build) {
  const displayLinks = readMultypeDisplay();
  const read = file => {
    const target = path.join(root, file + '.json');
    return fs.existsSync(target) ? JSON.parse(fs.readFileSync(target, 'utf8')) : {};
  };
  const icons = {};
  const add = (kind, id, icon) => {
    if (id && icon) icons[kind + ':' + id.toLowerCase()] = icon;
  };
  const catalog = build ?? read('build-page');
  const roles = {};
  for (const role of catalog.roleResonances?.items ?? []) {
    roles[role.id] = {name: role.name, description: role.description};
    add('role', role.id, role.icon);
  }
  const weapons = (catalog.weapons ?? []).filter(w => w.id && !w.id.endsWith('-mmo'))
    .map(({id, elements, selectableElements}) => ({id, elements, selectableElements}));
  for (const weapon of catalog.weapons ?? []) {
    add('simulacra', weapon.id, weapon.icon);
    add('trait', weapon.id, weapon.traitIcon || weapon.avatar || weapon.icon);
  }
  for (const kind of ['matrices', 'relics']) {
    for (const row of catalog[kind] ?? []) add(kind, row.id, row.icon);
  }
  const pets = read('en/pets');
  for (const pet of pets.items ?? []) add('pets', pet.id, pet.icon);
  for (const family of pets.module_families ?? []) {
    for (const level of family.levels) add('pet-modules', level.id, family.icon);
  }
  for (const [mode, effects] of Object.entries(read('en/oow/effects').modes ?? {})) {
    for (const row of effects) add('oow/' + mode, row.id, row.icon);
  }
  const scan = JSON.parse(fs.readFileSync(path.join(webDir, 'src/features/datamine/multype/generated/snapshot.json'), 'utf8'));
  const extra = JSON.parse(fs.readFileSync(scanTextFile, 'utf8'));
  if (extra.scan.generatedAt !== scan.scan.generatedAt || extra.scan.gameVersion !== scan.scan.gameVersion)
    throw Error('Multype source texts must be generated with the current snapshot');
  const linked = new Set(Object.values(scan.owners).flat().map(row => row.kind + ':' + row.id.toLowerCase()));
  for (const kind of ['food', 'food-mmo', 'items', 'items-mmo']) {
    const data = read('en/' + kind);
    const entries = kind.startsWith('food') ? [...(data.items ?? []), ...(data.potions ?? [])] : Object.values(data);
    for (const row of entries) {
      if (row.id && linked.has(kind + ':' + row.id.toLowerCase())) add(kind, row.id, row.icon);
    }
  }
  const simulacra = read('en/simulacra');
  // Standalone predev and prebuild only need to refresh changed catalogs.
  {
    const scanPath = path.join(webDir, 'src/features/datamine/multype/generated/snapshot.json');
    const changed = Math.max(fs.statSync(__filename).mtimeMs, fs.statSync(scanPath).mtimeMs, fs.statSync(scanTextFile).mtimeMs,
      fs.statSync(path.join(path.dirname(scanPath), 'display-links.json')).mtimeMs);
    for (const locale of SUPPORTED_LOCALES) {
      const source = path.join(root, locale, 'simulacra.json');
      const target = path.join(root, locale, 'runtime/multype-descriptions.json');
      if (!fs.existsSync(source)) continue;
      const dir = path.join(root, locale);
      const updated = Math.max(changed, ...scanTextInputs.map(key => fs.statSync(path.join(dir, key + '.json'), {throwIfNoEntry:false})?.mtimeMs ?? 0));
      if (!build && fs.existsSync(target) && fs.statSync(target).mtimeMs >= updated) continue;
      writeRuntimeJson(target, scanDescriptions(dir, locale, locale === 'en' ? simulacra : read(locale + '/simulacra'), scan, extra));
    }
  }
  const traits = {};
  const skills = {};
  const branchIds = new Set(Object.values(extra.branches));
  const multiplier = read('multiplier');
  const {panels} = benedictionPassives(simulacra.gacha ?? [], scan, multiplier, catalog);
  const skillSlots = new Set(Object.values(scan.owners).flat()
    .filter(row => row.slot.startsWith('skill/')).map(row => row.id + '/' + row.slot));
  for (const key of displayLinks.skills) skillSlots.add(key);
  for (const weapon of catalog.weapons ?? []) {
    for (const resonance of weapon.resonances ?? []) {
      if (multiplier.resonanceLinks?.[resonance.id]?.length) skillSlots.add(weapon.id + '/skill/' + resonance.id);
    }
  }
  // A scan can reach a child skill through the parent or the base weapon.
  for (const rule of Object.values(multiplier.rules ?? {}).flat()) {
    if (rule.links?.length && rule.key.startsWith('weapon/') && rule.key.includes('/skill/')) {
      skillSlots.add(rule.key.slice('weapon/'.length));
    }
  }
  for (const character of [...(simulacra.gacha ?? []), ...(simulacra.mmo ?? [])]) {
    // The runtime roster omits detail panels. Preserve exact IDs (including case)
    // for deep links without loading every character shard on the Multype page.
    const panel = (slot, anchor) => { panels[(character.id + '/' + slot).toLowerCase()] = anchor; };
    for (const {star} of character.advancements ?? []) if (star) panel('A' + star, 'advancement-' + star);
    if (character.server_mode !== 'mmo') {
      for (const {affinity} of character.traits ?? []) if (affinity) panel('trait/' + affinity, 'trait-' + affinity);
      for (const [key, set] of Object.entries(character.matrix ?? {})) {
        if (set && /^set[0-9]+$/.test(key)) panel('matrix/' + character.matrix.suit_id + '/' + key.slice(3) + 'pc', 'matrix-' + key);
      }
    }
    const passives = character.weapon?.skillsByCategory?.passive ?? [];
    for (const rule of multiplier.fusion ?? []) {
      if (!rule.reaction?.en) continue;
      const matches = passives.filter(skill => skill.id && skill.name_en === rule.reaction.en);
      if (matches.length === 1) panel('skill/' + rule.key, 'passive-' + matches[0].id);
    }
    const levels = [...new Set((character.traits ?? []).map(t => t.affinity).filter(Number.isFinite))].sort((a,b) => a-b);
    levels.forEach((value, i) => { traits[character.id + '/trait/' + value] = i + 1; });
    for (const skill of Object.values(character.weapon?.skillsByCategory ?? {}).flat()) {
      const key = character.id + '/skill/' + skill.id;
      if (branchIds.has(skill.id)) panel('skill/' + skill.id, 'skill-' + skill.id);
      if (skillSlots.has(key) && skill.name_en && skill.name_en !== skill.id && !skill.name_en.startsWith('GA_')) {
        panel('skill/' + skill.id, (skill.category === 'Passive' ? 'passive-' : 'skill-') + skill.id);
        const icon = skill.icon?.full || skill.icon_thumb;
        skills[key] = {en: skill.name_en, ru: skill.name_ru, icon: typeof icon === 'string' ? icon : undefined,
          passive: skill.type === 'Passive' || undefined};
      }
    }
  }
  for (const [path, child] of Object.entries(extra.branches)) {
    const parent = path.split(':')[1];
    const key = parent.split('/skill/')[0] + '/skill/' + child.toLowerCase();
    if (!panels[parent] && panels[key]) panels[parent] = panels[key];
  }
  const rules = multypeExtraRules(scan, multiplier, catalog, displayLinks);
  const mark = catalog.weaponMark;
  const scanAttributes = multypeScanAttributes(scan, multypeDescriptions(simulacra, 'en'), read('en/relics'), read('en/matrices'));
  writeRuntimeJson(path.join(root, 'runtime/multype-sources.json'), {icons, traits, skills, panels, rules, scanAttributes, roles, weapons,
    relicDescriptions: displayLinks.localized, verified: displayLinks.verified, markName: mark?.name && {en:mark.name.en,ru:mark.name.ru}});
}

function multypeExtraRules(scan, multiplier, catalog, displayLinks) {
  const rules = {};
  multypeCritHints(scan, multiplier, rules);
  const mark = catalog.weaponMark;
  if (mark?.name?.source && mark.rules) {
    const root = mark.name.source.split('/').pop().replace(/_JiSu_name$/i, '');
    const files = scan.mapping.ModuleExtraType_Wormhole?.FinalDamageExtraUpMult ?? [];
    const variants = ['_JiSu.json','_NoJisu.json'].map(suffix=>root+suffix);
    if (variants.every(file => files.includes(file) && scan.owners[file]?.some(o =>
      o.kind === 'simulacra/gacha' && o.id === mark.simulacrumId && o.slot === 'A0'))) {
      const {inBuildBase, outsideBase, perAdvancement, allMarksMinAdvancement} = mark.rules;
      const key = 'weapon/' + mark.simulacrumId + '/a0';
      (rules[key] ??= []).push({stat:'final', links:variants.map(file=>['ModuleExtraType_Wormhole','FinalDamageExtraUpMult',file]),
        display:{format:'mark', values:[outsideBase, inBuildBase, perAdvancement].map(n=>n*100).concat(allMarksMinAdvancement)}});
    }
  }
  for (const {key, links, format, values} of displayLinks.rules) {
    const stat = format === 'sparkAtk' || format === 'highest' ? 'flatAtk' : format === 'ignore' ? 'ignore'
      : links[0][1] === 'FinalDamageExtraUpMult' ? 'final' : 'defense';
    (rules[key.toLowerCase()] ??= []).push({stat, links, display: {format, values}});
  }
  for (const group of Object.values(multiplier.rules ?? {})) {
    for (const rule of group) {
      if (rule.conflict || !rule.links?.length) continue;
      const {key, stat, pct, stacks} = rule;
      const links = [];
      for (const [main, sub, file] of rule.links) {
        for (const alias of displayLinks.aliases ?? []) {
          if (alias.key === key && alias.from === file && scan.mapping[main]?.[sub]?.includes(alias.to)) {
            if (alias.diving && stat === 'shred') {
              (rules[key.toLowerCase()] ??= []).push({stat, links: [[main, sub, alias.to]],
                display: {format: 'diving', values: [pct * 2]}});
            } else links.push([main, sub, alias.to]);
          }
        }
        // A separate overseas file can carry the flame part of a dual ATK set.
        if (key.startsWith('matrix/') && stat === 'atk' && sub === 'PhyAtkMult' &&
            rule.elements?.includes('Flame') && /_DmgUp\.json$/i.test(file)) {
          const peer = file.replace(/\.json$/, '_OS.json');
          if (scan.mapping[main]?.FireAtkMult?.includes(peer)) links.push([main, 'FireAtkMult', peer]);
        }
      }
      if (links.length) (rules[key.toLowerCase()] ??= []).push({stat, pct, stacks, links});
    }
  }
  for (const {key, ...rule} of matrixAttackRules(multiplier, catalog)) {
    if (rule.links?.length) (rules[key.toLowerCase()] ??= []).push(rule);
  }
  for (const weapon of catalog.weapons ?? []) {
    for (const resonance of weapon.resonances ?? []) {
      const links = multiplier.resonanceLinks?.[resonance.id];
      if (!links?.length || !resonance.attackPercent) continue;
      const key = ('weapon/' + weapon.id + '/skill/' + resonance.id).toLowerCase();
      (rules[key] ??= []).push({stat: 'atk', pct: resonance.attackPercent * 100, links});
    }
  }
  return rules;
}

// Project the Build limits once, without loading the full Build catalog in Comp.
function compAdvancement(build) {
  if (!build?.synthesis || !build.matrixStats) return;
  const matrixStars = {};
  for (const item of build.matrices) {
    const profile = build.matrixStats.profiles[item.statProfiles?.[0]];
    if (profile) matrixStars[item.id.toLowerCase()] = Math.max(0, ...profile.starMultipliers.map(row => row.stars));
  }
  return {
    synthesis: Object.fromEntries(build.synthesis.ids.map(id => [id, build.synthesis.maxStage])),
    matrixStars,
  };
}

function buildRuntimeData(dataRoot = path.join(publicDir, 'game-data')) {
  const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
  const manifest = path.resolve(dataRoot, '../game-assets/media-manifest.json');
  const portrait = createMatrixTraitIconResolver(fs.existsSync(manifest) ? read(manifest).assets : []);
  const buildFile = path.join(dataRoot, 'build-page.json');
  const advancement = fs.existsSync(buildFile) ? compAdvancement(read(buildFile)) : undefined;
  const growthFile = path.join(dataRoot, 'weapon-growth.json');
  const growth = fs.existsSync(growthFile) ? read(growthFile).weapons || {} : {};
  const sizes = [];
  for (const locale of SUPPORTED_LOCALES) {
    const dir = path.join(dataRoot, locale);
    if (!fs.existsSync(dir)) continue;
    const written = new Set();
    const write = (name, value) => {
      const target = path.join(dir, `${name}.json`);
      if (written.has(target)) return;
      writeRuntimeJson(target, value);
      written.add(target);
    };
    for (const entry of fs.readdirSync(dir, {withFileTypes:true})) {
      if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
      const dataset = entry.name.slice(0,-5);
      if (dataset === 'comp') continue;
      // Only served datasets get a runtime projection; the rest stay generator/provenance inputs.
      if (!RUNTIME_DATASETS.has(dataset)) {
        fs.rmSync(path.join(dir,'runtime',entry.name),{force:true});
        continue;
      }
      const data = read(path.join(dir,entry.name));
      let output = INFO.has(dataset) ? {...projectInfo(dataset,data,write,growth),_locale:locale} : data;
      if (dataset === 'bygone') {
        // Charts, directory, tooltips and CSV all consume this floor projection.
        const fields = 'floor is_boss_floor is_duplicate duplicated_from_floor hp_buff_stacks atk_buff_stacks displayed_difficulty monster_level round_gs final_hp final_atk weakness primary_enemy'.split(' ');
        output = {...pick(data,['schemaVersion','generatedAt','totalFloors']), floors: (data.floors || []).map(row=>pick(row,fields))};
        const forecast = projectBygone(output.floors);
        if (forecast.length) output.forecast = forecast;
      }
      write(`runtime/${dataset}`,output);
      sizes.push({locale,dataset,source:fs.statSync(path.join(dir,entry.name)).size,runtime:fs.statSync(path.join(dir,'runtime',entry.name)).size});
    }
    // Comp needs view data, not the full Simulacra/relic payloads and browser-side adaptation.
    const compFile = path.join(dir,'comp.json');
    if (fs.existsSync(compFile)) {
      const raw = read(compFile);
      const sims = fs.existsSync(path.join(dir,'simulacra.json')) ? read(path.join(dir,'simulacra.json')) : {};
      const relics = fs.existsSync(path.join(dir,'relics.json')) ? read(path.join(dir,'relics.json')) : {};
      const previous = new Map((raw.simulacra || []).map(row=>[row.id,row]));
      if (sims.mmo?.length) raw.simulacra = [
        ...(raw.simulacra || []).filter(row=>row.server_mode !== 'mmo' && !String(row.id).endsWith('-mmo')),
        ...sims.mmo.map(row=>({...previous.get(row.id),...row,server_mode:'mmo',weapon_icon:row.weapon_icon || row.icon || row.avatar})),
      ];
      // A recommended suit can be shared by unrelated characters. Use the suit's
      // own carriers for Comp, matching by character ID rather than reverse lookup.
      const matrixFile = path.join(dir,'matrices.json');
      if (fs.existsSync(matrixFile)) {
        const sets = read(matrixFile);
        const bySuit = new Map((sets.items ?? sets.suits ?? []).map(row=>[row.id,row]));
        for (const matrix of raw.matrices ?? []) {
          const carriers = bySuit.get(matrix.id)?.carriers;
          if (!carriers?.length) continue;
          matrix.carriers = carriers.map(c=>{
            const id = c.char_id || c.id;
            const sim = previous.get(id);
            return {
              id, name_en:c.char_name_en || sim?.name_en, name_ru:c.char_name_ru || sim?.name_ru,
              element:sim?.element || c.element, role:sim?.role || c.role,
            };
          });
          if (matrix.carriers.length === 1) {
            const owner = matrix.carriers[0];
            matrix.simulacrum_id = owner.id;
            matrix.sim_name_en = owner.name_en;
            matrix.sim_name_ru = owner.name_ru;
          }
        }
      }
      const known = new Set((raw.relics || []).map(row=>row.id));
      // Older materialized catalogs predate the media pass. Repair their runtime
      // projection from the same converted textures used on the Tools page.
      for (const sim of raw.simulacra ?? []) {
        if (sim.trait_icon) continue;
        const icon = portrait(sim);
        if (icon) sim.trait_icon = '/datamine/shared/media/' + icon;
      }
      raw.relics = [...(raw.relics || []),...(relics.mmo || []).filter(row=>!known.has(row.id)).map(row=>({...row,server_mode:'mmo',icon:row.icon || row.item_icon || row.attack_icon || row.card_image || ''}))];
      const catalog = {...pick(raw,['generatedAt','totalSimulacra','totalMatrices','totalRelics','totalPets']), _runtime:1, _locale:locale};
      for (const [collection,fields] of Object.entries(COMP_FIELDS)) catalog[collection] = (raw[collection] || []).map(row=>pick(row,fields.split(' ')));
      write('runtime/comp',{...catalog, advancement});
      sizes.push({locale,dataset:'comp',source:fs.statSync(compFile).size,runtime:fs.statSync(path.join(dir,'runtime/comp.json')).size});
    }
    // Details are content-addressed: drop the files no current catalog row points to.
    const details = path.join(dir,'runtime','details');
    for (const folder of fs.existsSync(details) ? fs.readdirSync(details,{withFileTypes:true}) : []) {
      if (!folder.isDirectory()) continue;
      for (const name of fs.readdirSync(path.join(details,folder.name))) {
        const file = path.join(details,folder.name,name);
        if (name.endsWith('.json') && !written.has(file)) fs.unlinkSync(file);
      }
    }
  }
  // Unlocalized page catalogs/metadata follow the same runtime boundary.
  // They keep every field needed by Build, Optimizer, Ranking, Wish and SEO.
  for (const entry of fs.readdirSync(dataRoot,{withFileTypes:true})) {
    if (!entry.isFile() || !entry.name.endsWith('.json') || entry.name === 'comp.json') continue;
    const target = path.join(dataRoot,'runtime',entry.name);
    const data = read(path.join(dataRoot,entry.name));
    writeRuntimeJson(target, data);
    if (entry.name === 'multiplier.json' && fs.existsSync(path.join(dataRoot,'build-page.json'))) {
      buildSimulacraBuffs(dataRoot, data);
    }
    if (entry.name === 'build-page.json') {
      buildMultypeSources(dataRoot, data);
      writeRuntimeJson(path.join(dataRoot,'runtime','ranking-page.json'),projectRankingSource(data));
    }
  }
  const raidSize = buildRaidRankingRuntime(dataRoot);
  if (raidSize) sizes.push(raidSize);
  return sizes;
}

function buildRaidRankingRuntime(dataRoot, {check=false}={}) {
  const raidSource = path.join(dataRoot,'handbook','raid-rankings.json');
  if (fs.existsSync(raidSource)) {
    const written = new Set();
    const write = (name, value) => {
      const target = path.join(dataRoot,'handbook',`${name}.json`);
      if (check) require('node:assert/strict').equal(fs.readFileSync(target,'utf8'),JSON.stringify(value)+'\n',`Stale raid runtime file: ${name}`);
      else writeRuntimeJson(target,value);
      written.add(target);
    };
    const {RaidRankingDatasetSchema} = require('../../packages/contracts/src/raid-rankings.ts');
    const source = RaidRankingDatasetSchema.parse(JSON.parse(fs.readFileSync(raidSource,'utf8')));
    const index = projectRaidRankings(source,write);
    write('runtime/raid-rankings',index);
    const details = path.join(dataRoot,'handbook','runtime','details','raid-rankings');
    for (const name of fs.existsSync(details) ? fs.readdirSync(details) : []) {
      const file = path.join(details,name);
      if (!check && /^[a-f0-9]{24}\.json$/.test(name) && !written.has(file)) fs.unlinkSync(file);
    }
    return {locale:'handbook',dataset:'raid-rankings',source:fs.statSync(raidSource).size,runtime:fs.statSync(path.join(dataRoot,'handbook','runtime','raid-rankings.json')).size};
  }
}

module.exports = {compAdvancement,buildRuntimeData,buildRaidRankingRuntime,projectInfo,buildSimulacraBuffs,buildMultypeSources,multypeDescriptions,projectRaidRankings,projectRankingSource,summary,writeRuntimeJson};
if (require.main === module) {
  if (process.argv[2] === '--simulacra-buffs') {
    buildSimulacraBuffs();
    buildMultypeSources();
  }
  else console.log(JSON.stringify(buildRuntimeData(process.argv[2]),null,2));
}
