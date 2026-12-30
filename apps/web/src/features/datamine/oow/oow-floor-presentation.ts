import type { OowEnemy, OowFloor } from './oow-types';
import type { OowCopyTable } from './oow-copy';

export function enemyKindClass(enemy: OowEnemy): 'boss' | 'elite' | 'normal' {
  const identity = `${enemy.codeName || ''} ${enemy.bossId || ''} ${enemy.monsterType || ''} ${enemy.normalizedMonsterClass || ''} ${enemy.monsterClass || ''} ${enemy.blueprint || ''}`;
  if (enemy.enemyKind === 'boss' || /boss/i.test(identity)) return 'boss';
  if (enemy.enemyKind === 'elite' || /elite/i.test(identity) || enemy.hp >= 50_000_000) return 'elite';
  return 'normal';
}

export function enemySingleHp(enemy: OowEnemy): number {
  if (enemy.hp > 0) return enemy.hp;
  return enemy.count > 0 ? enemy.combinedHp / enemy.count : enemy.combinedHp;
}

export function formatEnemyAtk(atk: number, numLocale: string = 'en-US'): string {
  const millions = atk / 1000;
  return millions >= 1000 ? Math.round(millions).toLocaleString(numLocale) : millions >= 100 ? millions.toFixed(1) : millions.toFixed(2);
}

export function formatEnemyShield(value: unknown, numLocale: string = 'en-US'): string {
  const armor = typeof value === 'number' ? value : Number(value || 0);
  if (!Number.isFinite(armor) || armor <= 0) return '';
  if (armor >= 1e6) return `${(armor / 1e6).toFixed(1)}M`;
  if (armor >= 1000) return `${(armor / 1000).toLocaleString(numLocale)}K`;
  return Math.round(armor).toLocaleString(numLocale);
}

export function formatEnemyDefense(enemy: OowEnemy, shieldPrefix: string, critResPrefix: string, numLocale: string = 'en-US'): string {
  const armor = formatEnemyShield(enemy.stats?.ArmorBase ?? enemy.stats?.Armor, numLocale);
  const crit = Number(enemy.stats?.FinalCritDef ?? enemy.stats?.CritDef ?? 0);
  const parts = [armor ? `${shieldPrefix} ${armor}` : '', crit > 0 ? `${critResPrefix} ${Math.round(crit * 100)}%` : ''].filter(Boolean);
  return parts.join(' · ');
}

export function getEnemyStatBadges(enemy: OowEnemy, shieldPrefix: string, critResPrefix: string, numLocale: string = 'en-US'): Array<{ tone: 'atk' | 'armor' | 'crit'; text: string }> {
  const armor = formatEnemyShield(enemy.stats?.ArmorBase ?? enemy.stats?.Armor, numLocale);
  const crit = Number(enemy.stats?.FinalCritDef ?? enemy.stats?.CritDef ?? 0);
  const items: Array<{ tone: 'atk' | 'armor' | 'crit'; text: string }> = [];
  if (enemy.atk != null) items.push({tone: 'atk', text: `ATK ${formatEnemyAtk(enemy.atk, numLocale)}M`});
  if (armor) items.push({ tone: 'armor', text: `${shieldPrefix} ${armor}` });
  if (crit > 0) items.push({ tone: 'crit', text: `${critResPrefix} ${Math.round(crit * 100)}%` });
  return items;
}

export function buildWaveGroups<T extends OowEnemy>(enemies: T[]): Array<{ wave: number; enemies: T[] }> {
  const waveMap = new Map<number, T[]>();
  enemies.forEach((enemy) => {
    const wave = enemy.wave || 1;
    const list = waveMap.get(wave) || [];
    list.push(enemy);
    waveMap.set(wave, list);
  });
  return [...waveMap.entries()]
    .sort(([a], [b]) => a - b)
    .map(([wave, waveEnemies]) => ({
      wave,
      enemies: waveEnemies.slice().sort((a, b) => {
        const aBoss = enemyKindClass(a) === 'boss';
        const bBoss = enemyKindClass(b) === 'boss';
        if (aBoss !== bBoss) return aBoss ? -1 : 1;
        return enemySingleHp(b) - enemySingleHp(a);
      }),
    }));
}

export type FloorBuffCard = {
  id: string;
  name: string;
  description: string;
  icon?: string | null;
  badge: string;
  kind: 'drop' | 'mutator' | 'affix';
  slot?: string;
  slotLabel?: string;
};

export function buildFloorBuffCards(
  floor: OowFloor,
  dictionary: Map<string, { nameEn?: string; nameRu?: string; descEn?: string; descRu?: string; icon?: string | null; probabilityPercent?: number; slot?: string; slotLabelEn?: string; slotLabelRu?: string; buffType?: string }>,
  isRu: boolean,
  copy: OowCopyTable,
): FloorBuffCard[] {
  const cards: FloorBuffCard[] = [];
  const seen = new Set<string>();
  const dropInfo = new Map<string, { probabilityPercent?: number }>();
  const rawDropBuffs = Array.isArray(floor.dropBuffs) ? floor.dropBuffs : [];

  rawDropBuffs.forEach((raw) => {
    const record = typeof raw === 'object' && raw !== null ? raw as Record<string, unknown> : null;
    const id = typeof raw === 'string' ? raw : String(record?.id || '');
    if (!id) return;
    dropInfo.set(id, {
      probabilityPercent: typeof record?.probabilityPercent === 'number' ? record.probabilityPercent : undefined,
    });
  });

  const add = (raw: unknown, kind: FloorBuffCard['kind']) => {
    if (!raw || typeof raw !== 'object') return;
    const record = raw as Record<string, unknown>;
    const id = String(record.id || '');
    if (!id || /immuneeverything/i.test(id) || seen.has(id)) return;
    seen.add(id);
    const fromDictionary = dictionary.get(id) || {};
    const name = String((isRu ? record.nameRu : record.nameEn) || (isRu ? fromDictionary.nameRu : fromDictionary.nameEn) || id);
    const description = String((isRu ? record.descRu : record.descEn) || (isRu ? fromDictionary.descRu : fromDictionary.descEn) || '');
    const icon = String(record.icon || fromDictionary.icon || '') || null;
    const slotSource = String(record.slot || fromDictionary.slot || record.buffType || fromDictionary.buffType || '');
    const slot = slotSource.match(/(?:type[_ ]?)([1-6])$/i)?.[1] || '';
    const slotLabel = String((isRu ? record.slotLabelRu : record.slotLabelEn) || (isRu ? fromDictionary.slotLabelRu : fromDictionary.slotLabelEn) || (slot ? copy.slotTypeFallback.replace('{slot}', slot) : ''));
    const probability = typeof record.probabilityPercent === 'number'
      ? record.probabilityPercent
      : dropInfo.get(id)?.probabilityPercent ?? fromDictionary.probabilityPercent;
    const badge = kind === 'drop'
      ? `${copy.badgeDrop}${probability != null ? `: ${probability.toFixed(2)}%` : ''}`
      : kind === 'mutator'
        ? copy.badgeMutator
        : copy.badgeAffix;
    cards.push({ id, name, description, icon, badge, kind, slot, slotLabel });
  };

  const stageMutators = Array.isArray((floor as Record<string, unknown>).stageMutators)
    ? (floor as Record<string, unknown>).stageMutators as unknown[]
    : [];
  stageMutators.forEach((item) => add(item, dropInfo.has(String((item as Record<string, unknown>)?.id || '')) ? 'drop' : 'mutator'));
  rawDropBuffs.forEach((item) => {
    if (typeof item === 'string') {
      const data = dictionary.get(item);
      add({ id: item, ...data }, 'drop');
    } else add(item, 'drop');
  });
  floor.enemies.forEach((enemy) => (enemy.inherentBuffs || []).forEach((item) => add(item, dropInfo.has(item.id) ? 'drop' : 'affix')));
  return cards;
}
