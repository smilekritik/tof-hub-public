import type { BygoneDataset } from '@tof-hub/contracts';
import type { BygoneFloorItem, BygonePrimaryEnemyItem } from './bygone-types';
import historicalLineups from './historical-lineups.json';

// Old pool assignments are reference labels, not observations of the current encounter.
const referenceEnemies = new Map<number, BygonePrimaryEnemyItem>();
for (const { floors, enemy } of historicalLineups) {
  for (const floor of floors) referenceEnemies.set(floor, enemy);
}

const numberOrNull = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : null;
const text = (value: unknown) => typeof value === 'string' ? value : '';

function currentEnemy(row: Record<string, unknown> | null | undefined): BygonePrimaryEnemyItem | null {
  if (!row) return null;
  const canonicalEnemyId = text(row.canonicalEnemyId) || text(row.class_name) || text(row.classPath);
  const name_en = text(row.name_en) || text(row.name);
  const name_ru = text(row.name_ru) || name_en;
  if (!canonicalEnemyId && !name_en && !name_ru) return null;
  return {
    canonicalEnemyId, name_en, name_ru, element: text(row.element), is_boss: row.is_boss === true,
    image: text(row.image) || null, imageThumb: text(row.imageThumb) || null,
  };
}

export function mergeBygoneData(data: BygoneDataset | null | undefined, showRepeats = false): BygoneFloorItem[] {
  if (!Array.isArray(data?.floors)) return [];
  const projections = new Map((showRepeats ? [] : data.forecast ?? []).map(point => [point.floor, point]));
  return data.floors.flatMap((row) => {
    const estimate = row.is_duplicate === true ? projections.get(row.floor) : undefined;
    const hp = numberOrNull(estimate?.hp_buff_stacks ?? row.hp_buff_stacks);
    // The chart requires a measured scaling point. Missing HP is not zero or a point from an older patch.
    if (hp === null) return [];
    const enemy = estimate ? null : currentEnemy(row.primary_enemy);
    const reference = !estimate && !enemy ? referenceEnemies.get(row.floor) : undefined;
    const weakness = estimate?.weakness ?? row.weakness;
    return [{
      floor: row.floor, is_boss_floor: row.is_boss_floor, is_duplicate: row.is_duplicate === true,
      duplicated_from_floor: row.is_duplicate === true ? numberOrNull(row.duplicated_from_floor) : null,
      hp_buff_stacks: hp, atk_buff_stacks: numberOrNull(row.atk_buff_stacks),
      displayed_difficulty: numberOrNull(row.displayed_difficulty) ?? hp + 100,
      monster_level: numberOrNull(row.monster_level), round_gs: numberOrNull(row.round_gs),
      final_hp: numberOrNull(row.final_hp), final_atk: numberOrNull(row.final_atk),
      ...(estimate && {
        forecast: true, is_duplicate: false, duplicated_from_floor: null, is_boss_floor: false,
        displayed_difficulty: hp + 100, atk_buff_stacks: null, monster_level: null, round_gs: null,
        final_hp: null, final_atk: null,
      }),
      weakness: (Array.isArray(weakness) ? weakness : []).map(w => ({
        element: text(w.element), element_name_en: text(w.element_name_en) || text(w.element),
        element_name_ru: text(w.element_name_ru) || text(w.element_name_en) || text(w.element),
        name_en: text(w.name_en), name_ru: text(w.name_ru) || text(w.name_en), icon: text(w.icon) || null,
      })),
      primary_enemy: enemy ?? reference ?? null,
      enemySource: enemy ? 'snapshot' as const : reference ? 'historical' as const : null,
    }];
  });
}
