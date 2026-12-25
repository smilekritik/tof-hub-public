import type { OowCurrentSummaryDataset } from '@tof-hub/contracts';
import { getSeasonsList } from './oow-data';
import type { OowDeepLinkParams, OowEnemy, OowFloor, OowMode, OowTab } from './oow-types';

function first(value: string | string[] | undefined): string | null {
  return Array.isArray(value) ? value[0] ?? null : value ?? null;
}

function positiveInt(value: string | null): number | null {
  if (value == null) return null;
  if (!/^\d+$/.test(value)) return 0;
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 ? n : 0;
}

export function readOowSelection(params: Record<string, string | string[] | undefined> | URLSearchParams): OowDeepLinkParams {
  const get = (name: string) => params instanceof URLSearchParams ? params.get(name) : first(params[name]);
  const tab = get('tab');
  const season = positiveInt(get('s'));
  const legacySeason = positiveInt(get('season'));
  return {
    mode: get('mode') === 'mmo' ? 'mmo' : 'standard',
    s: season != null && legacySeason != null && season !== legacySeason ? 0 : season ?? legacySeason,
    tab: tab === 'charts' || tab === 'difficulty' ? tab : 'table',
    floor: positiveInt(get('floor')),
    mob: get('mob'),
  };
}

export function selectOowSeason(summary: OowCurrentSummaryDataset | null | undefined, mode: OowMode, requested: number | null | undefined): number {
  const list = getSeasonsList(summary, mode);
  const current = mode === 'mmo' ? summary?.mmoCurrentSeason?.season : summary?.currentSeason?.season;
  return list.find(season => season.season === requested)?.season ?? list.find(season => season.season === current)?.season ?? list.at(-1)?.season ?? 0;
}

export function findOowEnemy(floors: OowFloor[], floorNumber: number | null | undefined, mobId: string | null | undefined) {
  if (!mobId) return null;
  const candidates = floorNumber == null ? floors : floors.filter(floor => floor.floor === floorNumber);
  // Canonical occurrence keys take precedence over legacy class and boss IDs.
  for (const field of ['key', 'codeName', 'bossId'] as const) {
    for (const floor of candidates) {
      const enemy = floor.enemies.find(item => item[field] === mobId);
      if (enemy) return { floor: floor.floor, enemy };
    }
  }
  return null;
}

export function oowMobKey(enemy: OowEnemy): string {
  return String(enemy.key || enemy.codeName || enemy.bossId || '');
}

/** Project just what unexpanded floor rows and the difficulty table render. */
function floorRow(floor: OowFloor): OowFloor {
  return {
    floor: floor.floor, unlockDay: floor.unlockDay, mobCount: floor.mobCount,
    totalHp: floor.totalHp, maxHp: floor.maxHp, resistPercent: floor.resistPercent,
    effectiveHp: floor.effectiveHp, effectiveHpFormatted: floor.effectiveHpFormatted,
    maxMobEffectiveHp: floor.maxMobEffectiveHp, maxMobEffectiveHpFormatted: floor.maxMobEffectiveHpFormatted,
    dropBuffs: floor.dropBuffs,
    difficultySchedule: floor.difficultySchedule && { ...floor.difficultySchedule, keys: undefined },
    resistanceInfo: floor.resistanceInfo && { effectiveMultiplier: floor.resistanceInfo.effectiveMultiplier },
    enemies: floor.enemies.map(enemy => ({
      wave: enemy.wave, mob: enemy.mob, key: enemy.key, nameEn: enemy.nameEn, nameRu: enemy.nameRu,
      codeName: enemy.codeName, bossId: enemy.bossId, monsterType: enemy.monsterType, enemyKind: enemy.enemyKind,
      count: enemy.count, level: enemy.level, hp: enemy.hp, combinedHp: enemy.combinedHp,
      atk: enemy.atk, def: enemy.def, effectiveHp: enemy.effectiveHp, effHp: enemy.effHp, image: enemy.image,
      imageThumb: enemy.imageThumb, lineupPortraitThumb: enemy.lineupPortraitThumb, lineupPortraitFull: enemy.lineupPortraitFull,
      floor: enemy.floor,
      // Legacy boss aliases and portraits also drive the collapsed row.
      blueprint: enemy.blueprint, monsterClass: enemy.monsterClass, normalizedMonsterClass: enemy.normalizedMonsterClass,
    })),
  };
}

export function initialOowFloorSlice(floors: OowFloor[], selection: OowDeepLinkParams) {
  const match = findOowEnemy(floors, selection.floor, selection.mob);
  const floor = (selection.floor == null ? match?.floor : floors.find(item => item.floor === selection.floor)?.floor) ?? null;
  return {
    floor,
    mob: match ? oowMobKey(match.enemy) : null,
    floors: floors.map(item => item.floor === floor ? item : floorRow(item)),
  };
}

/** Stable query URLs work before hydration, in a new tab, and in browser history. */
export function oowLink(mode: OowMode, season: number, tab: OowTab, floor: number | null, mob: string | null = null, search = ''): string {
  const query = new URLSearchParams(search);
  if (mode === 'mmo') query.set('mode', 'mmo'); else query.delete('mode');
  query.delete('season');
  if (season > 0) query.set('s', String(season)); else query.delete('s');
  if (tab !== 'table') query.set('tab', tab); else query.delete('tab');
  if (floor != null) query.set('floor', String(floor)); else query.delete('floor');
  if (mob) query.set('mob', mob); else query.delete('mob');
  return '/datamine/oow/' + (query.size ? '?' + query.toString() : '');
}

export function oowPrimaryClick(event: Pick<MouseEvent, 'button'|'altKey'|'ctrlKey'|'metaKey'|'shiftKey'>): boolean {
  return event.button === 0 && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;
}
