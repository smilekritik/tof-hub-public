import { stripJsonExtension, canonicalizeValueBaseKey, composeSubRenameKey, RenamesDict, resolveValueRename } from '@tof-hub/game-domain';
export { stripJsonExtension, canonicalizeValueBaseKey, composeSubRenameKey, composeValueRenameKey, composeGroupRenameKey, type RenamesDict, resolveValueRename } from '@tof-hub/game-domain';
import { buffLabel, buffServer, buffSourceKey, isCalculatorCatalog, ruleSourceKey, summarizeBuffLevels } from './buff-source';
import type { BuffSource, MultypeSourceCatalog } from './multype-types';
import { multiplierStatLabels } from '@/features/multiplier/stat-labels';
import type { MultypeRenamesDataset } from '@tof-hub/contracts';
import { localized, translateUiText } from '@tof-hub/i18n';
import { type Locale } from '@tof-hub/i18n';
import type {
  MultypeElementFilter,
  MultypeFilterState,
  MultypeRuleSources,
  MultypeMainGroup,
  MultypeSubColumn,
  MultypeSubColumnSurface,
  MultypeValueItem,
  MultypeViewModel,
  MultypeGlobalStats,
} from './multype-types';
import { MULTYPE_COPY } from './multype-copy';
import { attributeLabel, categoryLabel } from './multype-labels';
import { resolveEnrichedAiGuess } from './multype-ai-labels';

export const ATTRIBUTE_COLORS: Record<string, string> = {
  Final: 'D3D3D3',
  Phy: 'FFA07A',
  Fire: 'EC5353',
  Ice: 'ADD8E6',
  Thunder: 'DDA0DD',
  Superpower: '90EE90',
  Crit: 'FFFF00',
  CritDam: 'FFA52E',
  Common: 'F5F5DC',
};

export const DEFAULT_NON_ELEMENTAL_COLOR = ATTRIBUTE_COLORS.Final;

export function hsvToRgb(h: number, s: number, v: number): [number, number, number] {
  const i = Math.floor(h * 6);
  const f = h * 6 - i;
  const p = v * (1 - s);
  const q = v * (1 - f * s);
  const t = v * (1 - (1 - f) * s);
  let r = 0;
  let g = 0;
  let b = 0;

  switch (i % 6) {
    case 0:
      r = v;
      g = t;
      b = p;
      break;
    case 1:
      r = q;
      g = v;
      b = p;
      break;
    case 2:
      r = p;
      g = v;
      b = t;
      break;
    case 3:
      r = p;
      g = q;
      b = v;
      break;
    case 4:
      r = t;
      g = p;
      b = v;
      break;
    default:
      r = v;
      g = p;
      b = q;
      break;
  }

  return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
}

export function rgbToHex(rgb: [number, number, number]): string {
  return rgb.map((value) => value.toString(16).padStart(2, '0')).join('').toUpperCase();
}

export function hexToRgb(hexColor: string): [number, number, number] {
  const clean = String(hexColor || '').replace(/^#/, '');
  return [
    parseInt(clean.slice(0, 2), 16) || 0,
    parseInt(clean.slice(2, 4), 16) || 0,
    parseInt(clean.slice(4, 6), 16) || 0,
  ];
}

export function blendHex(hexColor: string, targetHex: string, ratio: number): string {
  const source = hexToRgb(hexColor);
  const target = hexToRgb(targetHex);
  const blended: [number, number, number] = [
    Math.round(source[0] * (1 - ratio) + target[0] * ratio),
    Math.round(source[1] * (1 - ratio) + target[1] * ratio),
    Math.round(source[2] * (1 - ratio) + target[2] * ratio),
  ];
  return rgbToHex(blended);
}

export function hexToRgba(hexColor: string, alpha: number): string {
  const rgb = hexToRgb(hexColor);
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`;
}

export function compareMultypeModules(a: string, b: string) {
  if (a === b) return 0;
  if (!a || b === 'NoModule') return 1;
  if (!b || a === 'NoModule') return -1;
  return a.localeCompare(b);
}

export function generateRainbowColors(count: number): string[] {
  const colors: string[] = [];
  for (let index = 0; index < count; index += 1) {
    const hue = count > 0 ? index / count : 0;
    colors.push(rgbToHex(hsvToRgb(hue, 1, 1)));
  }
  return colors;
}

export function createMainSurfacePalette(hexColor: string) {
  const clean = String(hexColor || '').replace(/^#/, '') || '888888';
  return {
    accent: `#${clean}`,
    accentSoft: hexToRgba(clean, 0.08),
    accentLine: hexToRgba(blendHex(clean, 'ffffff', 0.24), 0.38),
    accentWash: hexToRgba(blendHex(clean, 'ffffff', 0.28), 0.15),
    accentPanel: hexToRgba(clean, 0.14),
    accentInk: '#241f28',
  };
}

export function createSubSurfacePalette(
  hexColor: string,
  isDarkened: boolean
): MultypeSubColumnSurface {
  const clean = String(hexColor || '').replace(/^#/, '') || 'B8B8B8';

  const bodyHex = blendHex(clean, 'FFFFFF', isDarkened ? 0.44 : 0.62);
  const headerHex = blendHex(clean, 'FFFFFF', isDarkened ? 0.32 : 0.50);
  const borderHex = blendHex(clean, '7A7A7A', isDarkened ? 0.08 : 0.04);

  return {
    accent: `#${clean}`,
    accentSoft: hexToRgba(bodyHex, 0.98),
    accentLine: hexToRgba(borderHex, 0.42),
    accentWash: hexToRgba(bodyHex, 0.92),
    accentPanel: hexToRgba(headerHex, 0.98),
    accentInk: '#1f1a1d',
  };
}

export function getAttributeColorMeta(attributeName: string): { hex: string; isDarkened: boolean } | null {
  const name = String(attributeName || '');

  if (name.includes('Crit')) {
    return {
      hex: name === 'CritDam' || name === 'CritDamAdded' ? ATTRIBUTE_COLORS.CritDam : ATTRIBUTE_COLORS.Crit,
      isDarkened: false,
    };
  }

  let baseColor = '';
  for (const key of Object.keys(ATTRIBUTE_COLORS)) {
    if (name.startsWith(key)) {
      baseColor = ATTRIBUTE_COLORS[key];
      break;
    }
  }

  if (!baseColor) {
    return null;
  }

  return {
    hex: baseColor,
    isDarkened: name.includes('Def'),
  };
}

export function matchesSingleElementFilter(
  subKey: string,
  subRename: string,
  filter: MultypeElementFilter
): boolean {
  if (!filter || filter === 'all') return true;
  const keyLower = String(subKey || '').toLowerCase();
  const renameLower = String(subRename || '').toLowerCase();

  switch (filter) {
    case 'final':
      return keyLower.includes('final') || renameLower.includes('final') || renameLower.includes('финал');
    case 'fire':
      return (
        keyLower.includes('fire') ||
        renameLower.includes('fire') ||
        renameLower.includes('огонь') ||
        renameLower.includes('пламя')
      );
    case 'ice':
      return (
        keyLower.includes('ice') ||
        keyLower.includes('frost') ||
        renameLower.includes('ice') ||
        renameLower.includes('frost') ||
        renameLower.includes('лед') ||
        renameLower.includes('лёд') ||
        renameLower.includes('мороз')
      );
    case 'volt':
      return (
        keyLower.includes('thunder') ||
        keyLower.includes('volt') ||
        renameLower.includes('thunder') ||
        renameLower.includes('volt') ||
        renameLower.includes('электро') ||
        renameLower.includes('гром') ||
        renameLower.includes('молния')
      );
    case 'phys':
      return keyLower.includes('phy') || renameLower.includes('phys') || renameLower.includes('физ');
    case 'super':
      return (
        keyLower.includes('super') ||
        keyLower.includes('alter') ||
        renameLower.includes('super') ||
        renameLower.includes('alter') ||
        renameLower.includes('альтер') ||
        renameLower.includes('супер')
      );
    default:
      return true;
  }
}

function ruleKey(source: BuffSource) {
  const {kind, id, slot} = source;
  const type = kind === 'matrices' ? 'matrix' : kind.startsWith('relics/') ? 'relic'
    : slot.startsWith('trait/') ? 'trait' : /^S\d+$/.test(slot) ? 'synthesis' : 'weapon';
  return [type, id, slot].join('/').toLowerCase();
}

type SourceRule = MultypeSourceCatalog['rules'][string][number];

function rulesFor(rules: MultypeSourceCatalog['rules'], source: BuffSource, main: string, sub: string, file: string) {
  if (source.needsReview || buffServer(source) !== 'gacha') return [];
  const key = source.ruleKey ?? ruleKey(source);
  const candidates = rules[key];
  return candidates?.filter(rule => rule.links?.some(([m, a, f]) => m === main && a === sub && f === file)) ?? [];
}

// Classify a link, not an entire file. ATK and resistance columns can describe
// both offensive and protective effects, depending on the target of the rule.
function isAttack(sub: string, rules: SourceRule[]) {
  if (rules.length) return rules.some(rule => !['enemyAtk', 'incomingDamage', 'defense', 'unknown'].includes(rule.stat));
  return /^(?:(?:Fire|Ice|Thunder|Phy|Superpower)(?:Atk(?:Added|Mult|ExtraUpMult|BeExtraUpMult)|DefIgnoreMult)|CommonAtkMult|Crit|CritDam(?:Added)?|FinalCrit(?:Def)?|FinalDamage(?:Be)?ExtraUpMult|ArmorDamageExtraDownMultMult|HeadShotMult)$/.test(sub);
}

function ruleAmount(rule: SourceRule, locale: Locale) {
  if (rule.stat === 'unknown') return;
  const number = (v: number) => v.toLocaleString(locale, {maximumFractionDigits: 4});
  if (rule.display) {
    const ru = locale === 'ru';
    const [value, second, threshold] = rule.display.values.map(number);
    const percent = value + '%';
    switch (rule.display.format) {
      case 'mark': return '+' + percent + ' / +' + second + '% (+' + threshold + '% × ★)';
      case 'upgrade': return value + '% + ' + second + '% = ' + threshold + '%';
      case 'curve': return '+' + percent + (ru ? ' по файлу' : ' in file');
      case 'fightingSpirit': return '+' + percent + (ru ? ' к урону Боевого духа за ледяное оружие' : ' Fighting Spirit per frost weapon');
      case 'boss': return '+' + percent + (ru ? ' по боссам' : ' vs bosses');
      case 'review': return;
      case 'highest': return ru ? 'Макс. базовая АТК 4 стихий' : 'Highest of 4 base ATKs';
      case 'immunity': return ru ? 'Иммунитет' : 'Immune';
      case 'healing': return ru ? 'Исходящее и получаемое лечение' : 'Healing dealt & received';
      case 'taunt': return ru ? 'Провокация' : 'Taunt';
      case 'minus': return '−' + percent;
      case 'cap': return '≤ +' + percent;
      case 'stacks': return '+' + percent + ' × ' + second;
      case 'decay': return '+' + percent + ' → +' + threshold + '%';
      case 'lowHp': return '+' + percent + ' (+' + second + '% ' + (ru ? 'при ' : 'if ') + 'HP < ' + threshold + '%)';
      case 'crystals': return '+' + percent + ' × [(' + (ru ? 'кристаллы' : 'crystals') + ' + 1) / 2]';
      case 'solo': return '+' + percent + ' · +' + second + (ru ? '% соло' : '% solo');
      case 'fortitude': return '+' + percent + ' · +' + second + (ru ? '% при Стойкости' : '% Fortitude');
      case 'enemyDamage': return '−' + percent + (ru ? ' к урону врага' : ' enemy damage');
      case 'copyDamage': return percent + (ru ? ' от исходного урона' : ' of original damage');
      case 'sparkAtk': return '+' + value + (ru ? ' за Искру' : ' per Spark');
      case 'sparkDamage': return '+' + percent + (ru ? ' к урону Rumble за Искру' : ' Rumble per Spark');
      case 'diving': return '−' + percent + (ru ? ' под водой' : ' while diving');
      case 'skillDamage': return '+' + percent + (ru ? ' к урону навыков' : ' skill damage');
      case 'normalDodge': return '+' + percent + (ru ? ' к обычным атакам и атакам после уклонения' : ' normal & dodge attacks');
      default: return '+' + percent;
    }
  }
  if (rule.partyPct !== undefined && rule.pct !== undefined) {
    const solo = locale === 'ru' ? 'Соло' : translateUiText('Solo', locale);
    const team = locale === 'ru' ? 'Команда' : translateUiText('Team', locale);
    return solo + ' +' + number(rule.pct) + '% · ' + team + ' +' + number(rule.partyPct) + '%';
  }
  if (rule.seconds && rule.composition && typeof rule.composition.element === 'string') {
    const time = new Intl.NumberFormat(locale, {style: 'unit', unit: 'second', unitDisplay: 'narrow'}).format(rule.seconds);
    return '+' + time + ' · ' + rule.composition.count + '× ' + translateUiText(rule.composition.element, locale);
  }
  if (rule.conversionCap) return '≤ ' + number(rule.conversionCap) + '%';
  if (rule.hpScale && rule.pct) {
    const hp = translateUiText('HP', locale);
    return '≤ ' + number(rule.pct) + '% (+' + number(rule.hpScale.bonus) + '% ' + hp + ' > ' + number(rule.hpScale.above) + ')';
  }
  if (rule.flatAmount) return '+' + number(rule.flatAmount);
  if (rule.stat === 'flatAtk' && rule.flatCap) return '≤ +' + number(rule.flatCap);
  if (!rule.pct || rule.stat === 'flatAtk') return;
  const sign = ['enemyAtk', 'shred', 'critShred'].includes(rule.stat) ? '−' : '+';
  const amount = sign + number(rule.pct) + '%';
  if (rule.stackTotals?.length) return sign + rule.stackTotals.map(number).join('/') + '%';
  return rule.stacks && rule.stacks > 1 ? amount + ' × ' + rule.stacks : amount;
}

// A card keeps the same meaning at every width, zoom level and filter.
// Mixed columns (crit rate/ignore, ally/enemy ATK, resistance) need the target.
function columnExplainsEffect(sub: string, label: string, stats: ReturnType<typeof multiplierStatLabels>) {
  if (sub === 'CritDam' || sub === 'CritDamAdded') return label === stats.critDamage;
  if (sub === 'FinalDamageBeExtraUpMult') return label === stats.taken;
  if (sub === 'ArmorDamageExtraDownMultMult') return label === stats.shieldIgnore;
  if (/^(Fire|Ice|Thunder|Phy|Superpower)AtkExtraUpMult$/.test(sub)) return label === stats.elemental;
  if (/^(Fire|Ice|Thunder|Phy|Superpower)AtkBeExtraUpMult$/.test(sub)) return label === stats.taken;
  if (/^(Fire|Ice|Thunder|Phy|Superpower)DefIgnoreMult$/.test(sub)) return label === stats.ignore;
  return /^(Fire|Ice|Thunder|Phy|Superpower)AtkAdded$/.test(sub) && label === stats.flatAtk;
}

function compactAmounts(amounts: Set<string>) {
  const values = [...amounts];
  if (values.length > 1 && values.every(value => /^\+[\d.,]+%$/.test(value))) {
    return '+' + values.map(value => value.slice(1, -1)).join('/') + '%';
  }
  return values.join(' / ');
}

// Group before search so a weapon match still opens the complete carrier list.
// The caller already scopes each group to one module, attribute and file.
function groupPassives(sources: BuffSource[], rules: MultypeSourceCatalog['rules'], main: string, sub: string, file: string) {
  const groups: BuffSource[][] = [];
  const shared = new Map<string, BuffSource[]>();
  for (const source of sources) {
    if (!source.passive || !source.skillName) {
      groups.push([source]);
      continue;
    }
    const effects = rulesFor(rules, source, main, sub, file).map(({links: _links, ...effect}) => effect);
    const key = JSON.stringify([source.kind, source.slot, source.skillName, source.description, effects]);
    const peers = shared.get(key);
    if (peers) peers.push(source);
    else {
      const group = [source];
      shared.set(key, group);
      groups.push(group);
    }
  }
  return groups;
}

export function buildMultypeViewModel(
  rawMapping: Record<string, Record<string, string[]>>,
  renames: RenamesDict,
  filterState: MultypeFilterState,
  locale: Locale = 'en',
  aiGuesses: NonNullable<MultypeRenamesDataset['aiGuesses']> = {},
  owners: Record<string, BuffSource[]> = {},
  rules: MultypeSourceCatalog['rules'] = {},
  ruleSources?: MultypeRuleSources
): MultypeViewModel {
  const isRu = locale === 'ru';
  const copy = localized(MULTYPE_COPY, locale) || MULTYPE_COPY.en;
  const raw = filterState.mode === 'datamined';
  const calculator = filterState.mode === 'calculator';
  const sourceMode = calculator || filterState.mode === 'linked';
  const stats = sourceMode ? multiplierStatLabels(locale) : null;
  const visibleOwners = new Map<string, BuffSource[]>();
  const ownersFor = (file: string) => {
    const cached = visibleOwners.get(file);
    if (cached) return cached;
    const rows = owners[file] ?? [];
    // Internal "balance" tokens can also name a gameplay effect. Only
    // suppress those variants when there is a matching MMO owner.
    const preferMmo = calculator && /_(balance|mmo)(?:[_.]|$)/i.test(file);
    const result = rows.filter(source => {
      if (calculator && !isCalculatorCatalog(source.kind)) return false;
      const server = buffServer(source);
      if (filterState.server && filterState.server !== 'all' && server !== filterState.server) return false;
      return !(preferMmo && server === 'gacha' && rows.some(other =>
        other.kind === source.kind.replace('/gacha', '/mmo') && buffServer(other) === 'mmo'
        && other.id.replace(/-mmo$/, '') === source.id));
    });
    visibleOwners.set(file, result);
    return result;
  };
  const purpose = filterState.mode === 'calculator' ? filterState.purpose ?? 'attack' : 'all';
  const matchingOwners = (file: string, main: string, sub: string) => {
    const rows = ownersFor(file);
    const exact = ruleSources?.[ruleSourceKey(file, main, sub)];
    if (!calculator) {
      // Retain every original scan path. Synthetic bindings only apply in
      // their own column, never to the other modifiers in the file.
      const originals = rows.filter(row => !row.scope ||
        (row.scope.module === main && row.scope.attributes.includes(sub)));
      if (!exact || filterState.server === 'mmo') return originals;
      const enriched = [...originals];
      for (const link of exact) {
        const index = originals.findIndex(row => row.kind === link.kind && row.id === link.id && row.slot === link.slot);
        if (index >= 0) enriched[index] = {...originals[index], ...link};
        else enriched.push(link);
      }
      return enriched;
    }
    // Terminal variant suffixes also occur on indirect Gacha-only paths.
    // Preserve those paths in Scan without inventing an MMO owner.
    const variant = /_(?:balance|mmo)\.json$/i.test(file);
    const corrections = rows.filter(row => row.scope?.module === main && row.scope.attributes.includes(sub));
    const sources = rows.filter(row => row.scope ? corrections.includes(row) : !corrections.some(c =>
      c.kind === row.kind && c.id === row.id && (c.slot === row.slot || c.scope?.trigger === row.slot)));
    const shared = ruleSources?.[ruleSourceKey(file, main, '')];
    const linked = exact ?? (shared?.length === 1 && (shared[0].scanAttributes?.includes(sub) ?? true) ? shared : undefined);
    const resolved = filterState.server !== 'mmo' && linked ? [...linked] : [];
    for (const source of sources) {
      if (linked && buffServer(source) === 'gacha') continue;
      const supported = source.scope ? true : source.scanAttributes?.includes(sub);
      // Text can rule out a direct link, but cannot prove ownership through
      // an intermediate skill, copied buff or another player's passive.
      const suspect = Boolean(linked) || supported === false || (source.depth ?? 0) > 0
        || (source.kind.startsWith('simulacra/') && /(?:^|_)matrix(?:_|\d|\.)/i.test(file));
      if (!suspect) resolved.push(source);
    }
    return resolved.filter(source => {
      if (variant && buffServer(source) === 'gacha') return false;
      if (source.needsReview || (!source.description?.trim() && !source.modelPassive)) return false;
      return purpose === 'all' || isAttack(sub, rulesFor(rules, source, main, sub, file)) === (purpose === 'attack');
    });
  };
  const query = filterState.search.trim().toLocaleLowerCase();
  // Shared buff file names can mention a different simulacrum than their owner.
  const namedSource = sourceMode && query && Object.values(owners).some(rows =>
    rows.some(row => row.aliases?.some(name => name.toLowerCase() === query)));

  const mainEntries = Object.entries(rawMapping || {}).filter(
    ([, subMap]) => subMap && typeof subMap === 'object' && !Array.isArray(subMap)
  );

  mainEntries.sort(([leftKey], [rightKey]) => compareMultypeModules(leftKey, rightKey));

  const rainbowColors = generateRainbowColors(mainEntries.length);
  const groups: MultypeMainGroup[] = [];
  const mainOptions: string[] = [];
  const subOptionsSet = new Set<string>();

  let totalVisibleSubs = 0;
  let totalVisibleValues = 0;

  mainEntries.forEach(([mainKey, subMap], mainIndex) => {
    const columns = Object.entries(subMap).filter(([sub, files]) =>
      !calculator || files.some(file => matchingOwners(file, mainKey, sub).length));
    if (!columns.length) return;
    mainOptions.push(mainKey);
    const mainPalette = createMainSurfacePalette(
      rainbowColors[mainIndex] || '888888'
    );

    if (filterState.mainFilter && filterState.mainFilter !== 'all' && mainKey !== filterState.mainFilter) {
      return;
    }

    const mainRenameDefault = renames.mainRenames?.[mainKey] || mainKey;
    const mainDisplayLabel = raw ? mainKey : categoryLabel(mainKey, locale, renames);

    const mainMatchesQuery =
      !query ||
      mainKey.toLowerCase().includes(query) ||
      (!raw && mainRenameDefault.toLowerCase().includes(query)) ||
      mainDisplayLabel.toLowerCase().includes(query);

    const subColumns: MultypeSubColumn[] = [];

    columns.forEach(([subKey, fileList]) => {
      subOptionsSet.add(subKey);

      if (filterState.subFilter && filterState.subFilter !== 'all' && subKey !== filterState.subFilter) {
        return;
      }

      const subRenameKey = composeSubRenameKey(mainKey, subKey);
      const subRename = renames.subRenames?.[subRenameKey] || '';

      if (filterState.elementFilter && filterState.elementFilter !== 'all') {
        if (!matchesSingleElementFilter(subKey, subRename, filterState.elementFilter)) {
          return;
        }
      }

      const subDisplayLabel =
        raw ? subKey : attributeLabel(mainKey, subKey, locale, renames);

      const subMatchesQuery =
        !query ||
        mainMatchesQuery ||
        subKey.toLowerCase().includes(query) ||
        (!raw && subRename.toLowerCase().includes(query)) ||
        subDisplayLabel.toLowerCase().includes(query);

      const colorMeta = getAttributeColorMeta(subKey);
      const surface = colorMeta
        ? createSubSurfacePalette(colorMeta.hex, colorMeta.isDarkened)
        : createSubSurfacePalette(DEFAULT_NON_ELEMENTAL_COLOR, false);

      const candidateValues: MultypeValueItem[] = [];

      (fileList || []).forEach((cleanValueKey) => {
        const valueBaseKey = stripJsonExtension(cleanValueKey);
        const canonicalBaseKey = canonicalizeValueBaseKey(valueBaseKey);
        const renameResult = raw ? {rename: '', renameSource: '' as const}
          : resolveValueRename(renames, mainKey, subKey, cleanValueKey);
        const hasRename = Boolean(renameResult.rename);
        const matches = sourceMode ? matchingOwners(cleanValueKey, mainKey, subKey) : [];
        const unlinked = filterState.mode === 'linked' && (!filterState.server || filterState.server === 'all')
          && !matches.length;
        if (sourceMode && !unlinked) {
          const groups = filterState.mode === 'calculator'
            ? groupPassives(matches, rules, mainKey, subKey, cleanValueKey) : matches.map(source => [source]);
          for (const group of groups) {
            const source = group[0];
            const sharedPassive = group.length > 1;
            // A trait can offer alternatives at each level. Flattening four
            // values into a set loses the middle one when both levels share it.
            const alternatives = calculator && source.traitLevel && (rules[source.ruleKey ?? ruleKey(source)] ?? [])
              .filter(rule => rule.links?.some(([m, a]) => m === mainKey && a === subKey)).length > 1;
            const displayLabel = sharedPassive
              ? source.skillName + ' · ' + (isRu ? 'Пассивный эффект' : translateUiText('Passive', locale))
              : buffLabel(source, locale, undefined, calculator);
            const identity = [source.kind, sharedPassive ? undefined : source.id, source.slot].filter(Boolean).join(' · ');
            if (!subMatchesQuery && !group.some(row =>
              (row.kind + ':' + row.id).toLowerCase() === query ||
              [displayLabel, !namedSource ? identity : undefined, row.name, row.ru, row.skillName,
                row.weapon, ...(row.aliases ?? []), row.carrier?.en, row.carrier?.ru,
                ...(row.carrier?.weaponNames ?? []), !namedSource ? cleanValueKey : undefined, !namedSource ? renameResult.rename : undefined]
                .some(text => text?.toLowerCase().includes(query)))) continue;
            candidateValues.push({
              primaryValueKey: cleanValueKey, allValueKeys: [cleanValueKey],
              sharedPassive,
              sourceKey: sharedPassive ? JSON.stringify([identity, cleanValueKey, source.id]) : buffSourceKey(source, filterState.density === 'compact' && !alternatives),
              sources: group.map(row => ({ ...row, file: cleanValueKey })),
              valueBaseKey, canonicalValueBaseKey: canonicalBaseKey, hasRename,
              displayLabel, originalLabel: valueBaseKey, renameLabel: renameResult.rename,
              manualRenameLabels: !calculator && renameResult.rename ? [renameResult.rename] : [],
              renameSource: renameResult.renameSource, tooltipTitle: displayLabel,
              tooltipLines: [identity, copy.aiSourceFiles, valueBaseKey],
              aiGuessSuitName: source.carrier ? (isRu && source.ru) || source.name : undefined,
              isDeduped: false, aiGuessLabel: '', aiGuessConfidence: null,
              aiGuessEvidence: [], tiedCandidates: [],
            });
          }
          return;
        }
        const guess = aiGuesses[cleanValueKey] || aiGuesses[valueBaseKey];
        // The scanner ranks filename matches; alphabetical order is not evidence.
        const candidates = guess?.candidates ?? [];
        const first = candidates[0];
        const top = candidates.filter(c => c.confidence === first?.confidence);
        const tied = first && top.some(c => c.entityId !== first.entityId || c.entityType !== first.entityType);
        const alternatives = tied ? top.map(c => ({
          label: (isRu && c.labelRu) || c.label, entityId: c.entityId, entityType: c.entityType,
          score: c.confidence, evidence: c.evidence,
        })) : [];
        const bestGuess = tied ? undefined : first;
        const enriched = filterState.mode === 'ai-guess' ? resolveEnrichedAiGuess(
          cleanValueKey,
          bestGuess?.label,
          bestGuess?.labelRu,
          isRu,
          locale
        ) : undefined;
        const hasKnowledge = !!enriched && enriched.matchedType !== 'generic';
        const aiGuessLabel = enriched && (hasKnowledge || bestGuess) ? enriched.label : '';
        const aiGuessSuitName = enriched?.suitName;
        const aiGuessConfidence = hasKnowledge ? null : bestGuess?.confidence ?? null;
        const aiMatchKind = aiGuessConfidence === null
          ? ''
          : aiGuessConfidence >= 0.97
            ? copy.aiMatchExact
            : aiGuessConfidence >= 0.88
              ? copy.aiMatchStrong
              : copy.aiMatchPartial;


        const hasAiContent = Boolean(first) || hasKnowledge;
        if (
          filterState.mode === 'ai-guess' &&
          !hasRename &&
          !hasAiContent
        ) {
          return;
        }

        const displayLabel = filterState.mode === 'datamined'
          ? valueBaseKey : aiGuessLabel || renameResult.rename || valueBaseKey;

        const valueMatchesQuery =
          subMatchesQuery ||
          cleanValueKey.toLowerCase().includes(query) ||
          valueBaseKey.toLowerCase().includes(query) ||
          canonicalBaseKey.toLowerCase().includes(query) ||
          renameResult.rename.toLowerCase().includes(query) ||
          displayLabel.toLowerCase().includes(query) ||
          (filterState.mode === 'ai-guess' && alternatives.some(a =>
            a.label.toLowerCase().includes(query) || a.entityId.toLowerCase().includes(query))) ||
          Boolean(aiGuessSuitName && aiGuessSuitName.toLowerCase().includes(query));

        if (!valueMatchesQuery) {
          return;
        }

        candidateValues.push({
          primaryValueKey: cleanValueKey,
          sourceKey: unlinked ? JSON.stringify(['file', cleanValueKey]) : undefined,
          allValueKeys: [cleanValueKey],
          valueBaseKey,
          canonicalValueBaseKey: canonicalBaseKey,
          hasRename,
          displayLabel,
          originalLabel: valueBaseKey,
          renameLabel: renameResult.rename,
          manualRenameLabels: renameResult.rename ? [renameResult.rename] : [],
          renameSource: renameResult.renameSource,
          tooltipTitle: displayLabel,
          tooltipLines: filterState.mode === 'ai-guess'
            ? [
                hasKnowledge ? copy.knowledgeLabel
                  : bestGuess ? aiMatchKind
                  : hasRename ? copy.manualRename : '',
                copy.aiSourceFiles,
                valueBaseKey,
              ]
            : unlinked ? [copy.unlinked, ...(hasRename ? [valueBaseKey] : [])] : hasRename ? [renameResult.rename] : [],
          isDeduped: false,
          aiGuessLabel,
          aiGuessConfidence,
          aiGuessEvidence: hasKnowledge ? [cleanValueKey] : bestGuess?.evidence ?? [],
          tiedCandidates: alternatives,
          aiGuessSuitName,
        });
      });

      if (!candidateValues.length) {
        return;
      }

      // Human and AI labels both represent the same entity-level grouping.
      // Collapse identical labels inside a subcolumn while preserving every
      // original buff key for copy/tooltip inspection.
      let valuesToRender: MultypeValueItem[] = candidateValues;

      if (sourceMode || filterState.mode === 'ai-guess') {
        const byDisplay = new Map<string, MultypeValueItem>();

        candidateValues.forEach((entry) => {
          // Preserve each tied file's evidence instead of merging it into a resolved label.
          const groupKey = entry.sourceKey ? entry.sourceKey : filterState.mode === 'ai-guess' && entry.tiedCandidates.length
            ? JSON.stringify([entry.displayLabel, entry.primaryValueKey]) : entry.displayLabel;
          const existing = byDisplay.get(groupKey);
          if (existing) {
            if (!existing.allValueKeys.includes(entry.primaryValueKey)) existing.allValueKeys.push(entry.primaryValueKey);
            if (entry.sources) existing.sources?.push(...entry.sources);
            existing.tooltipLines.push(entry.originalLabel);
            entry.manualRenameLabels.forEach((label) => {
              if (!existing.manualRenameLabels.includes(label)) {
                existing.manualRenameLabels.push(label);
              }
            });
            existing.hasRename = existing.hasRename || entry.hasRename;
            existing.isDeduped = true;
            if (!existing.aiGuessSuitName && entry.aiGuessSuitName) {
              existing.aiGuessSuitName = entry.aiGuessSuitName;
            }
            return;
          }

          byDisplay.set(groupKey, {
            ...entry,
            allValueKeys: [...entry.allValueKeys],
            tooltipLines: [...entry.tooltipLines],
            manualRenameLabels: [...entry.manualRenameLabels],
          });
        });

        valuesToRender = Array.from(byDisplay.values());
        if (sourceMode && filterState.density === 'compact') {
          for (const item of valuesToRender) summarizeBuffLevels(item, locale);
        }
        if (stats) {
          for (const item of valuesToRender) {
            const effects = new Map<string, Set<string>>();
            const sources = [...(item.sources ?? [])].sort((a,b) => a.slot.localeCompare(b.slot, 'en', {numeric: true}));
            for (const source of sources) {
              for (const rule of rulesFor(rules, source, mainKey, subKey, source.file)) {
                const amount = ruleAmount(rule, locale);
                if (!amount) continue;
                const label = (rule.display && rule.display.format !== undefined) || rule.stat === 'common' || rule.stat === 'incomingDamage' || rule.stat === 'defense'
                  ? subDisplayLabel : stats[rule.stat];
                if (!effects.has(label)) effects.set(label, new Set());
                effects.get(label)!.add(amount);
              }
            }
            item.effectDetails = Array.from(effects, ([label, amounts]) =>
              label + ' · ' + [...amounts].join(' / ')).join(' · ');
            item.effectLabel = Array.from(effects, ([label, amounts]) => {
              const redundant = (subKey !== 'FinalCrit' && label === subDisplayLabel)
                || columnExplainsEffect(subKey, label, stats);
              return compactAmounts(amounts) + (redundant ? '' : ' ' + label);
            }).join(' · ');
          }
        }
      }

      totalVisibleSubs += 1;
      totalVisibleValues += valuesToRender.length;

      subColumns.push({
        subKey,
        subRenameKey,
        displayLabel: subDisplayLabel,
        surface,
        values: valuesToRender,
      });
    });

    if (subColumns.length > 0) {
      groups.push({
        mainKey,
        displayLabel: mainDisplayLabel,
        accent: mainPalette.accent,
        accentSoft: mainPalette.accentSoft,
        accentLine: mainPalette.accentLine,
        accentWash: mainPalette.accentWash,
        accentPanel: mainPalette.accentPanel,
        accentInk: mainPalette.accentInk,
        subColumns,
      });
    }
  });

  return {
    groups,
    totalGroups: groups.length,
    totalVisibleSubs,
    totalVisibleValues,
    mainOptions,
    subOptions: Array.from(subOptionsSet).sort(),
  };
}

export function buildGlobalStats(
  rawMapping: Record<string, Record<string, string[]>>,
  renames: RenamesDict
): MultypeGlobalStats {
  let totalCategories = 0;
  let totalSubcategories = 0;
  let totalBuffs = 0;
  let renamedMainCount = 0;
  let renamedSubCount = 0;
  let renamedValueCount = 0;

  for (const [mainKey, subMap] of Object.entries(rawMapping || {})) {
    totalCategories += 1;
    if (renames.mainRenames?.[mainKey]) {
      renamedMainCount += 1;
    }

    for (const [subKey, fileList] of Object.entries(subMap || {})) {
      totalSubcategories += 1;
      const subRenameKey = composeSubRenameKey(mainKey, subKey);
      if (renames.subRenames?.[subRenameKey]) {
        renamedSubCount += 1;
      }

      for (const fileKey of fileList || []) {
        totalBuffs += 1;
        const res = resolveValueRename(renames, mainKey, subKey, fileKey);
        if (res.rename) {
          renamedValueCount += 1;
        }
      }
    }
  }

  return {
    totalCategories,
    totalSubcategories,
    totalBuffs,
    renamedMainCount,
    renamedSubCount,
    renamedValueCount,
  };
}
