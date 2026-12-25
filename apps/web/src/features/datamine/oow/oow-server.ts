import { loadServerGameData } from '@/lib/game-data-server';
import type { OowFloor, OowMode } from './oow-types';

/** Read one materialized localized season shard, never the monolithic export. */
export async function loadServerOowFloors(locale: string, mode: OowMode, season: number): Promise<OowFloor[]> {
  if (!Number.isSafeInteger(season) || season < 1) return [];
  const shard = `${mode === 'mmo' ? 'mmo_s' : 's'}${String(season).padStart(2, '0')}`;
  const data = await loadServerGameData<{floors?: OowFloor[]} | null>(locale, `oow/seasons/${shard}`, { throwOnNotFound: false });
  return Array.isArray(data?.floors) ? data.floors : [];
}
