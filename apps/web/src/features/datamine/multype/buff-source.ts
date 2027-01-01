import { translateUiText, type Locale } from '@tof-hub/i18n';
import type { BuffSource, MultypePurpose, MultypeServer, MultypeValueItem } from './multype-types';

export function resolvePurpose(param: string | null, sub: string | null): MultypePurpose {
  if (param === 'all' || param === 'defense' || param === 'attack') return param;
  return sub && sub !== 'all' ? 'all' : 'attack';
}

// The catalog includes unmodelled effects, skills and synthesis links too.
export function isCalculatorCatalog(kind: string) {
  return kind === 'role' || kind === 'content' || kind === 'matrices' || kind.startsWith('simulacra/') || kind.startsWith('relics/');
}

export function ruleSourceKey(file: string, main: string, sub: string) {
  return JSON.stringify([file, main, sub]);
}

export function resolveMultypeDisplay(mode: string | null, query: string | null = null) {
  if (mode === 'combined' || mode === 'renamed' || mode === 'datamined') return 'datamined';
  if (mode === 'calculator') return mode;
  // Keep old links from catalogs outside the calculator usable.
  const [kind, id] = query?.split(':') ?? [];
  if (mode || (id && !isCalculatorCatalog(kind.toLowerCase()))) return 'linked';
  return 'calculator';
}

export function sourceProfile(id: string, server: 'gacha' | 'mmo', locale: string) {
  return '/info/simulacra/?' + new URLSearchParams({char: id, server, lang: locale});
}

export function sourceAnchor(profile: string, slot: string, panel?: string) {
  const anchor = panel ?? (slot === 'A0' ? 'sim-char-hero' : undefined);
  return anchor ? profile + '#' + encodeURIComponent(anchor) : undefined;
}

export function sourceIconKey({kind, id, slot}: BuffSource) {
  const catalog = slot.startsWith('trait/') ? 'trait' : isCalculatorCatalog(kind) ? kind.split('/')[0] : kind;
  return catalog + ':' + id.toLowerCase();
}

export function sourceIconPath(source: BuffSource, icons: Record<string, string>, passive?: boolean) {
  return passive ? source.skillIcon : icons[sourceIconKey(source)] ?? source.skillIcon;
}

// The catalog owns the mode. A shared buff file can have owners in both catalogs.
export function buffServer({kind, id}: Pick<BuffSource, 'kind' | 'id'>) {
  return /[-/]mmo$/.test(kind) || (kind === 'pets' && id.startsWith('MMO_')) ? 'mmo' : 'gacha';
}

export function resolveBuffServer(param: string | null, query: string | null, mode?: string | null): MultypeServer {
  if (param === 'all' || param === 'mmo' || param === 'gacha') return param;
  if (mode === 'linked' || mode === 'review') return 'all';
  const [kind, id] = query?.split(':') ?? [];
  return kind && id ? buffServer({kind, id}) : 'gacha';
}

function levelOf(source: BuffSource) {
  if (source.family) return {group: source.family.id, level: source.family.level};
  if (source.traitLevel) return {group: 'trait', level: source.traitLevel};
  const match = /^(\d+pc|star|trait)\/(\d+)$/.exec(source.slot);
  return match ? {group: match[1], level: Number(match[2])} : null;
}

export function buffSourceKey(source: BuffSource, compact: boolean) {
  const level = compact && levelOf(source);
  return JSON.stringify([source.kind, level && source.family ? null : source.id, level ? level.group : source.slot]);
}

/** Derive ranges from the surviving rows, keeping gaps and the file behind each level. */
export function summarizeBuffLevels(item: MultypeValueItem, locale: Locale) {
  const ru = locale === 'ru';
  const sources = item.sources;
  if (!sources || sources.length < 2 || !levelOf(sources[0])) return;
  const sorted = sources.map(source => ({source, ...levelOf(source)!})).sort((a,b) => a.level - b.level);
  const levels = Array.from(new Set(sorted.map(row => row.level)));
  if (levels.length === 1) return;
  const {source, group} = sorted[0];
  const last = levels[levels.length - 1];
  const range = last - levels[0] === levels.length - 1 ? levels[0] + '–' + last : levels.join(', ');
  const slot = source.family ? (ru ? 'Модуль' : translateUiText('Module', locale)) + ' · ' + range
    : group === 'trait' ? traitLabel(source.traitLevel, range, locale)
    : (group === 'star' ? '' : group + ' · ') + range + '★';
  item.displayLabel = item.tooltipTitle = buffLabel(source, locale, slot);
  item.tooltipLines = [
    [source.kind, source.family?.id ?? source.id, slot].join(' · '),
    item.tooltipLines[1],
    ...sorted.map(({source}) => (source.family ? source.id : source.slot) + ' · ' + source.file),
  ];
}

export function buffSlot(slot: string, locale: Locale, traitLevel?: number) {
  const ru = locale === 'ru';
  const [type, detail] = slot.split('/');
  switch (type) {
    case 'skill':
      return ru ? 'Навык' : translateUiText('Skill', locale);
    case 'trait':
      return traitLabel(traitLevel, traitLevel ? String(traitLevel) : detail, locale);
    case 'star':
      return detail + '★';
    case 'initial':
      return ru ? 'Базовый эффект' : translateUiText('Base effect', locale);
    case 'module':
      return ru ? 'Модуль' : translateUiText('Module', locale);
    case 'pet-class':
      return ru ? 'Питомец' : translateUiText('Pet', locale);
    case 'use':
      return ru ? 'Использование' : translateUiText('Use', locale);
    case 'effect':
      return 'OoW';
    default:
      return type.endsWith('pc') ? type + ' · ' + detail + '★' : slot;
  }
}

function traitLabel(level: number | undefined, range: string, locale: Locale) {
  const ru = locale === 'ru';
  if (!level) return (ru ? 'Черта ' : translateUiText('Trait', locale) + ' ') + range;
  return (ru ? 'Черта ур. ' : translateUiText('Trait', locale) + ' ' + translateUiText('Lv.', locale) + ' ') + range;
}

export function buffLabel(source: BuffSource, locale: Locale, levelLabel?: string, calculator = false) {
  const ru = locale === 'ru';
  if (source.kind === 'role' || source.kind === 'content') return (ru && source.ru) || source.name;
  const kind = source.kind.split('/')[0].replace(/-mmo$/, '');
  if (kind === 'matrices' && source.carrier) {
    const [pieces, stars] = (levelLabel ?? buffSlot(source.slot, locale)).split(' · ');
    const character = (ru && source.carrier.ru) || source.carrier.en;
    return [character + ' ' + (ru ? pieces.replace('pc', ' шт.') : pieces), stars].filter(Boolean).join(' · ');
  }
  const labels: Record<string, string> = {
    matrices: ru ? 'Матрицы' : translateUiText('Matrices', locale),
    relics: ru ? 'Реликвия' : translateUiText('Relic', locale),
    items: ru ? 'Предмет' : translateUiText('Item', locale),
    food: ru ? 'Еда' : translateUiText('Food', locale),
  };
  return [
    (levelLabel && source.family?.name) || (ru && source.ru) || source.name,
    buffServer(source) === 'mmo' && 'MMO',
    labels[kind],
    levelLabel ?? buffSlot(source.slot, locale, source.traitLevel),
    source.slot.startsWith('skill/') && (calculator ? source.skillName : source.slot.slice(6)),
  ]
    .filter(Boolean)
    .join(' · ');
}
