import type { MatricesDataset, RelicsDataset, SimulacraDataset } from '@tof-hub/contracts';
import { resolveCopyBonuses, type BuffCatalog, type BuffRule } from '@tof-hub/game-domain';
import type { BuildCatalog } from '@/features/build/types';
import { consumableRules } from '@/features/multiplier/content';
import { reactionPercent, reactionProvider } from '@/features/multiplier/reactions';
import { synesthesiaStages } from '@/features/simulacra/synesthesia';
import type { BuffSource, MultypeRuleSources, MultypeSourceCatalog } from './multype-types';
import { ruleSourceKey, sourceAnchor, sourceProfile } from './buff-source';

function text(value: unknown) {
  return typeof value === 'string' && !/\{\d+\}/.test(value) ? value.trim() : '';
}

function names(...values: unknown[]) {
  return [...new Set(values.map(text).filter(Boolean))];
}

// Keep game descriptions separate from the calculator's short, derived values.
// A skill graph can link several different abilities, so never guess by prefix alone.
export function sourceData(
  simulacra: SimulacraDataset | null, matrices: MatricesDataset | null,
  relics: RelicsDataset | null, locale: string,
  texts: Record<string, string> | null,
  english = locale === 'en' ? texts : null,
  panels: MultypeSourceCatalog['panels'] = {},
) {
  const identities = new Map<string, Pick<BuffSource, 'aliases' | 'weapon' | 'carrier'>>();
  const entities = new Map<string, Pick<BuffSource, 'kind' | 'id' | 'name' | 'ru'>>();
  const matrixSlots = new Map<string, BuffSource>();
  const profiles = new Map<string, string>();
  const stages = new Map<string, string>();
  function simulacrumHref(key: string, slot: string, file?: string) {
    const profile = profiles.get(key);
    if (!profile) return;
    const panelKey = (key.split(':')[1] + '/' + slot).toLowerCase();
    const passive = file && slot === 'A0' && key.startsWith('simulacra/gacha:')
      ? panels[panelKey + '/' + file.toLowerCase()] : undefined;
    return sourceAnchor(profile, slot, passive ?? stages.get(panelKey) ?? panels[panelKey]);
  }
  const descriptions = new Map(Object.entries(texts ?? {}));
  const add = (key: string, value: unknown) => {
    const description = text(value);
    if (description) descriptions.set(key.toLowerCase(), description);
  };
  for (const mode of ['gacha', 'mmo'] as const) {
    for (const hero of simulacra?.[mode] ?? []) {
      const key = 'simulacra/' + mode + ':' + hero.id.toLowerCase();
      profiles.set(key, sourceProfile(hero.id, mode, locale));
      for (const stage of synesthesiaStages(hero)) {
        add(key + '/s' + stage.stage, locale === 'ru' ? stage.ru : stage.en);
        stages.set(hero.id.toLowerCase() + '/s' + stage.stage, 'synesthesia-' + stage.stage);
      }
      entities.set(key, {kind: 'simulacra/' + mode, id: hero.id, name: hero.name_en || hero.name || hero.id, ru: hero.name_ru});
      identities.set(key, {
        aliases: names(english?.['name/' + key], english?.['weapon/' + key], hero.name, hero.name_en, hero.name_ru, hero.weapon_name, hero.weapon_name_en, hero.weapon_name_ru),
        weapon: hero.weapon_name || (locale === 'ru' && hero.weapon_name_ru) || hero.weapon_name_en,
      });
    }
    for (const relic of relics?.[mode] ?? []) {
      const key = 'relics/' + mode + ':' + relic.id.toLowerCase();
      entities.set(key, {kind: 'relics/' + mode, id: relic.id, name: relic.name_en || relic.original_name || relic.id, ru: relic.name_ru});
      add(key + '/initial', ('description' in relic && text(relic.description)) || (locale === 'ru' && relic.desc_ru) || relic.desc_en);
      for (const row of relic.stars ?? []) add(key + '/star/' + row.star, row.description || row.desc);
    }
  }
  for (const suit of matrices?.items ?? []) {
    const key = 'matrices:' + suit.id.toLowerCase();
    const aliases = suit.carriers?.flatMap(c => names(
      ...identities.get('simulacra/gacha:' + text(c.char_id).toLowerCase())?.aliases ?? [], c.char_name, c.char_name_en, c.char_name_ru,
      c.weapon_name, c.weapon_name_en, c.weapon_name_ru));
    const owner = suit.carriers?.length === 1 ? suit.carriers[0] : undefined;
    const carrier = owner && text(owner.char_name_en) ? {
      en: text(owner.char_name_en), ru: text(owner.char_name_ru),
      weaponNames: names(owner.weapon_name_en, owner.weapon_name_ru),
    } : undefined;
    entities.set(key, {kind: 'matrices', id: suit.id, name: suit.name_en || suit.original_name || suit.id, ru: suit.name_ru});
    identities.set(key, {aliases, carrier});
    for (const effect of suit.effects ?? []) {
      if (!Array.isArray(effect.stars)) continue;
      const charId = text(owner?.char_id).toLowerCase();
      const href = simulacrumHref('simulacra/gacha:' + charId, 'matrix/' + suit.id + '/' + effect.piece_count + 'pc');
      for (const row of effect.stars) {
        const slot = effect.piece_count + 'pc/' + row.star;
        const path = key + '/' + slot;
        add(path, row.text);
        matrixSlots.set('matrix/' + suit.id.toLowerCase() + '/' + slot, {
          kind: 'matrices', id: suit.id, name: suit.name_en || suit.original_name || suit.id,
          ru: suit.name_ru, aliases, carrier, slot, simulacrumHref: href, description: descriptions.get(path),
        });
      }
    }
  }
  return {entities, identities, simulacrumHref, descriptions, add, locale, matrixSlots, english,
    rankBases: new Map<string, NonNullable<BuffSource['rankBase']>>(),
    additional: new Map<string, BuffSource[]>(), notes: new Map<string, string>(), passives: new Set<string>()};
}

// Read the same resolved effects and weapon forms as the Dev multiplier.
// The scan remains the only source of columns and file membership.
export function projectMultiplierRules(
  data: ReturnType<typeof sourceData>, multiplier: BuffCatalog | null, catalog: MultypeSourceCatalog | null,
  reviewed: {file: string; module: string; attributes: string[]; owner: BuffSource; hint?: {stat: string; pct: number}}[],
  build?: BuildCatalog | null,
) {
  const {locale} = data;
  const rules: MultypeSourceCatalog['rules'] = {};
  for (const [path, entry] of Object.entries(catalog?.relicDescriptions ?? {})) {
    data.add('relics/gacha:' + path, locale === 'ru' ? entry.ru : entry.en);
  }
  // These rules live outside the weapon catalog. Bind only the exact scanned
  // columns, even when a food item and a potion share a file.
  function encounter(rule: BuffRule, kind = 'content', description?: string) {
    const { skillName, stat, pct, flatAmount, links, stackTotals } = rule;
    if (!skillName?.en || !links?.length || rule.conflict) return;
    const key = rule.key.toLowerCase();
    const id = rule.key.split('/').at(-1)!;
    const slot = kind === 'food' ? 'use' : 'effect';
    const prefix = rule === weaknesses?.guild ? 'FCE · ' : '';
    data.additional.set(key, [{
      kind, id, slot, ruleKey: key, name: prefix + skillName.en, ru: skillName.ru && prefix + skillName.ru,
      aliases: names(skillName.en, skillName.ru), skillIcon: rule.skillIcon,
      description: description || (locale === 'ru' && rule.ru) || rule.en,
    }]);
    (rules[key] ??= []).push({stat, pct, flatAmount, links, stackTotals});
  }
  const content = multiplier?.content;
  const weaknesses = content?.weaknesses;
  if (content) {
    encounter({...content.mentor, skillIcon: build?.displayIcons.attack?.icon});
    for (const serum of Object.values(content.mentorGifts ?? {})) encounter(serum);
    const stars = content.weaponBonuses;
    if (stars && build) {
      for (const item of build.weapons) {
        const links = stars.bygone[item.id];
        if (!links?.length) continue;
        const key = 'encounter/bygone/' + item.id;
        const pct = Number((stars.perStar * 100).toFixed(4));
        const count = stars.maxStars;
        encounter({
          key, group: key, stat: 'final', pct, links, skillIcon: item.icon,
          stackTotals: Array.from({length: count}, (_, i) => pct * (i + 1)),
          skillName: {en: 'Bygone · ' + item.weapon.en, ru: 'Былое · ' + item.weapon.ru},
          en: item.name.en + ' · +1…+' + count + '★. Each star above A6 adds ' + pct + '% final damage while the weapon is in hand.',
          ru: item.name.ru + ' · +1…+' + count + '★. Каждая звезда сверх A6 даёт ' + pct + '% финального урона, пока оружие в руках.',
        });
      }
    }
    for (const {rule} of content.drops) if (rule.pct > 0) encounter(rule, 'oow/standard');
  }
  if (weaknesses) {
    const {bygone, fce, waves, guild} = weaknesses;
    encounter(bygone);
    encounter(fce, 'content', waves.map((count, i) =>
      (locale === 'ru' ? 'Этаж ' : 'Floor ') + (i + 1) + ' · +' + (count * fce.pct) + '%').join('<br>'));
    encounter(guild, 'content', '+' + guild.pct + (locale === 'ru'
      ? '% финального урона за каждого согильдийца в отряде.' : '% final damage per crewmate in the party.'));
  }
  for (const group of build?.consumables ?? []) {
    for (const item of group.items) {
      if (!build || !item.combat?.links) continue;
      for (const rule of consumableRules(group.id, item, build)) encounter(rule, 'food');
    }
  }
  for (const group of Object.values(multiplier?.rules ?? {})) {
    const resolved = resolveCopyBonuses(group);
    for (const rule of resolved) {
      if (rule.conflict || rule.stat === 'unknown') continue;
      if (rule.teamStage && rule.stageText?.links?.length && rule.stageText.stage === rule.teamStage) {
        const key = 'synthesis/' + rule.key.split('/')[1] + '/s' + rule.teamStage;
        (rules[key] ??= []).push({stat: rule.stat, pct: rule.pct, links: rule.stageText.links});
      }
      if (!rule.links?.length) continue;
      const key = rule.key.toLowerCase();
      const [type, id, ...slot] = key.split('/');
      if (type === 'relic' && rule.rankBonus) {
        // The calculator's combined original contains its own R0/R3 markup.
        // Read both actual ranks from the localized relic page instead.
        const [kind, baseId, ...parts] = rule.rankBonus.baseKey.toLowerCase().split('/');
        const baseSlot = parts.join('/');
        const text = data.descriptions.get('relics/gacha:' + id + '/' + baseSlot);
        if (kind === type && baseId === id && text)
          data.rankBases.set('relics/gacha:' + id + '/' + slot.join('/'), {slot: baseSlot, text});
      }
      if (rule.original && (type === 'synthesis' || type === 'weapon' || type === 'trait')) {
        const path = 'simulacra/gacha:' + id + '/' + slot.join('/');
        if (!data.descriptions.has(path)) data.add(path, (locale === 'ru' && rule.original.ru) || rule.original.en);
      }
      if (type === 'role') {
        const role = catalog?.roles?.[id];
        if (!role) continue;
        data.additional.set(key, [{
          kind: 'role', id, slot: key, ruleKey: key, name: role.name[locale] || role.name.en, ru: role.name.ru,
          aliases: names(id, role.name.en, role.name.ru), description: role.description[locale] || rule.en,
        }]);
      }
      const {stat, pct, flatAmount, flatCap, stacks, stackTotals, links, hpScale, partyPct} = rule;
      const note = rule.reviewNote || (!rule.original && type === 'weapon' ? rule : undefined);
      if (note) {
        const modelNote = (locale === 'ru' && note.ru) || note.en;
        for (const [main, sub, file] of links) {
          const ref = key + ruleSourceKey(file, main, sub);
          data.notes.set(ref, modelNote);
          if (rule.group.endsWith('/benediction') && rule.role === 'healer' && rule.team) data.passives.add(ref);
        }
      }
      const teamOnly = rule.reaction?.wound && rule.elements?.length;
      // Replacement ranks quote only the increment in the advancement text.
      // Match the preceding skill on the same element, group and file.
      const base = type === 'weapon' && rule.reviewNote && rule.original && resolved.find(prev =>
        !prev.conflict && prev.until === rule.from && prev.group === rule.group && prev.stat === stat &&
        prev.links?.some(([m,a,f])=>links.some(([main,sub,file])=>m===main && a===sub && f===file)) &&
        prev.original?.en.includes(prev.pct + '%') && rule.original?.en.includes((pct - prev.pct) + '%'));
      const curve = rule.reviewNote && catalog?.verified?.some(row => row.key === rule.key && row.pct === pct &&
        links.every(([,sub]) => row.attributes.includes(sub)));
      const display = base && pct > base.pct ? {format:'upgrade', values:[base.pct,pct-base.pct,pct]}
        : rule.bossOnly && (curve || rule.original) ? {format:'boss', values:[pct]}
        : curve ? {format:'curve', values:[pct]} : undefined;
      (rules[key] ??= []).push({stat, pct: teamOnly ? 0 : pct, partyPct: teamOnly ? pct : partyPct,
        flatAmount, flatCap, stacks, stackTotals, links, hpScale, display});
    }
  }
  for (const [key, extra] of Object.entries(catalog?.rules ?? {})) {
    const mark = extra.find(rule=>rule.display?.format==='mark');
    if (mark?.display && catalog?.markName) {
      const [outside,inside,perStar,all] = mark.display.values;
      const name = locale === 'ru' ? catalog.markName.ru : catalog.markName.en;
      const note = locale === 'ru'
        ? name + '. Вне состава +' + outside + '% и ещё ' + perStar + '% за звезду отмеченного оружия. В составе +' + inside + '% и ещё ' + perStar + '% за звезду владельца метки. С A' + all + ' метка действует на всё оружие.'
        : name + '. Unequipped, +' + outside + '% plus ' + perStar + '% per star of the marked weapon. Equipped, +' + inside + '% plus ' + perStar + '% per star of the owner’s weapon. From A' + all + ' all weapons are marked.';
      for (const [m,a,f] of mark.links ?? []) data.notes.set(key+ruleSourceKey(f,m,a),note);
    }
    (rules[key] ??= []).push(...extra);
  }
  for (const rule of multiplier?.fusion ?? []) {
    if (!rule.reaction || !rule.links?.length || rule.conflict) continue;
    const key = rule.key.toLowerCase();
    const providers: BuffSource[] = [];
    for (const weapon of catalog?.weapons ?? []) {
      if (!reactionProvider(rule, weapon)) continue;
      const path = 'simulacra/gacha:' + weapon.id.toLowerCase();
      const entity = data.entities.get(path);
      if (!entity) continue;
      providers.push({
        ...entity, ...data.identities.get(path), slot: 'skill/' + rule.key, ruleKey: key,
        skillName: data.descriptions.get('name/' + path + '/skill/' + key) || (locale === 'ru' && rule.reaction.ru) || rule.reaction.en,
        skillIcon: rule.skillIcon, passive: true, simulacrumHref: data.simulacrumHref(path, 'skill/' + key),
        description: data.descriptions.get(path + '/skill/' + key) || (locale === 'ru' && rule.ru) || rule.en,
      });
    }
    data.additional.set(key, providers);
    rules[key] = [{stat: rule.stat, pct: reactionPercent(rule, false),
      partyPct: reactionPercent(rule, true), links: rule.links}];
  }
  // The exporter also validates explicit file bindings against game text.
  // Some have no outgoing-damage rule or an empty links array.
  for (const {file, module, attributes, owner, hint} of reviewed) {
    if (!hint || owner.kind !== 'simulacra/gacha') continue;
    const {stat, pct} = hint;
    if (stat !== 'final' && stat !== 'ignore' && stat !== 'incomingDamage') continue;
    const key = ('weapon/' + owner.id + '/' + owner.slot).toLowerCase();
    const group = multiplier?.rules['weapon/' + owner.id] ?? [];
    const matching = group.filter(r => r.key.toLowerCase() === key && r.stat === stat);
    if (matching.length && !matching.some(r => !r.conflict && r.pct === pct)) continue;
    const existing = rules[key] ??= [];
    const links = attributes.filter(attr => !existing.some(r => r.links?.some(([m, a, f]) =>
      module === m && attr === a && file === f)));
    if (links.length) existing.push({stat, pct, links: links.map(attr => [module, attr, file])});
  }
  return rules;
}

// Keep scan paths intact. Calculator links identify the effect's source separately
// from skills and advancements through which the scanner reached the file.
export function linkSourceData(
  owners: Record<string, BuffSource[]>, rules: MultypeSourceCatalog['rules'],
  {entities, identities, simulacrumHref, descriptions, rankBases, locale, matrixSlots, english, additional, notes, passives}: ReturnType<typeof sourceData>,
  catalog?: Pick<MultypeSourceCatalog, 'skills' | 'traits' | 'scanAttributes' | 'markName'> | null,
): MultypeRuleSources {
  for (const [file, rows] of Object.entries(owners)) {
    owners[file] = rows.map(row => {
      const key = row.kind + ':' + row.id.toLowerCase();
      if (!entities.has(key)) entities.set(key, {kind: row.kind, id: row.id, name: row.name, ru: row.ru});
      const path = key + '/' + row.slot.toLowerCase();
      const identity = identities.get(key);
      const name = entities.get(key)?.name || row.name;
      return {...row, ...identity, name,
        skillName: descriptions.get('name/' + path) || row.skillName,
        aliases: name === row.name ? identity?.aliases ?? row.aliases
          : names(row.name, ...(identity?.aliases ?? [])), description: descriptions.get(path),
        scanDescription: descriptions.get('scan/' + path),
        rankBase: rankBases.get(path),
        simulacrumHref: row.kind === 'matrices' ? matrixSlots.get('matrix/' + row.id.toLowerCase() + '/' + row.slot)?.simulacrumHref
          : simulacrumHref(key, row.slot, file),
        scanAttributes: catalog?.scanAttributes && (catalog.scanAttributes[path] ?? [])};
    });
  }
  const skillKeys = new Map(Object.keys(catalog?.skills ?? {}).map(key => [key.toLowerCase(), key]));
  const result: MultypeRuleSources = {};
  const register = (link: string, source: BuffSource) => {
    const rows = result[link] ??= [];
    const same = rows.find(row => row.kind === source.kind && row.id === source.id && row.slot === source.slot);
    if (!same) rows.push(source);
    else if (source.needsReview && !same.needsReview) rows[rows.indexOf(same)] = source;
  };
  for (const [key, group] of Object.entries(rules)) {
    const providers = additional.get(key);
    if (providers) {
      for (const rule of group) {
        for (const [main, sub, file] of rule.links ?? []) {
          for (const row of providers) register(ruleSourceKey(file, main, sub), row);
        }
      }
      continue;
    }
    const [kind, id, type, detail] = key.split('/');
    let source = matrixSlots.get(key);
    if (!source && ['weapon', 'trait', 'synthesis', 'relic'].includes(kind)) {
      const entityKey = (kind === 'relic' ? 'relics/gacha:' : 'simulacra/gacha:') + id;
      const entity = entities.get(entityKey);
      if (!entity) continue;
      const skillKey = type === 'skill' ? skillKeys.get(id + '/skill/' + detail) : undefined;
      const skill = skillKey && catalog?.skills[skillKey];
      const slot = type === 'skill' ? skillKey?.slice(id.length + 1)
        : type === 'trait' || type === 'star' ? type + '/' + detail
        : type === 'initial' ? type : /^[as]\d+$/.test(type) ? type.toUpperCase() : undefined;
      if (!slot) continue;
      const path = entityKey + '/' + slot.toLowerCase();
      source = {
        ...entity, ...identities.get(entityKey), slot, simulacrumHref: simulacrumHref(entityKey, slot),
        description: descriptions.get(path), rankBase: rankBases.get(path),
        scanAttributes: catalog?.scanAttributes && (catalog.scanAttributes[path] ?? []),
        traitLevel: catalog?.traits[id + '/' + slot],
        skillName: type === 'skill' ? descriptions.get('name/' + path) || (skill ? (locale === 'ru' && skill.ru) || skill.en : undefined) : undefined,
        skillIcon: skill ? skill.icon : undefined,
        passive: skill ? skill.passive : undefined,
      };
    }
    if (!source) continue;
    // A computed total may differ from the displayed bonus. Keep such links
    // available for inspection without claiming that the text quotes the total.
    const original = kind === 'weapon' && english?.['simulacra/gacha:' + id + '/' + source.slot.toLowerCase()];
    const amounts = original && [...original.matchAll(/\d+(?:\.\d+)?(?=\s*[%/])/g)].map(match => Number(match[0]));
    for (const rule of group) {
      const mismatch = amounts && amounts.length && rule.pct && !rule.display && !rule.stacks && !rule.stackTotals
        && !amounts.includes(Number(rule.pct.toFixed(5)));
      const checked = mismatch || rule.display?.format === 'review' ? {...source, needsReview: true} : source;
      for (const [main, sub, file] of rule.links ?? []) {
        // Keep every explicitly linked rank. A scan path can be a trigger or
        // an inherited bonus, and does not establish an additional rank.
        const link = ruleSourceKey(file, main, sub);
        const modelNote = notes.get(key + link);
        const modelPassive = rule.display?.format === 'mark' ? 'build' : passives.has(key + link) ? 'multiplier' : undefined;
        const simulacrumHrefForFile = modelPassive === 'multiplier'
          ? simulacrumHref('simulacra/gacha:' + id, source.slot, file) : source.simulacrumHref;
        const marked = modelPassive === 'build' && catalog?.markName
          ? { aliases: names(...checked.aliases ?? [], catalog.markName.en, catalog.markName.ru) } : {};
        register(link, modelNote ? {...checked, ...marked, modelNote, modelPassive, simulacrumHref: simulacrumHrefForFile} : checked);
        const rows = owners[file]?.filter(row => row.kind === 'simulacra/gacha');
        if (!rule.display && kind === 'weapon' && rows && rows.length > 1 && rows.some(row => row.slot === source.slot)
          && rows.every(row => row.id.toLowerCase() === id && /^A[1-9]\d*$/.test(row.slot))) {
          register(ruleSourceKey(file, main, ''), checked);
        }
      }
    }
  }
  return result;
}
