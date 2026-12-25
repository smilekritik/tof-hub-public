import type { CompCatalogView } from '@tof-hub/game-domain';
import type { WishOrder } from './wish-preview';

export interface BannerRecord {
  id: string;
  character_id: string;
  weapon_id: string;
  matrix_id: string;
  name_ru: string;
  name_en: string;
  start_date?: string;
  end_date?: string;
  assets?: { splash?: string; weapon_icon?: string; matrix_icon?: string };
  featured_ssr: string[];
  pity_target: number;
}

export function wishOrders(rows: readonly BannerRecord[], id: string | undefined, catalog: CompCatalogView | null): WishOrder[] {
  const selected = rows.find(row => row.id === id);
  if (!selected) return [];
  // A character may have old reruns or legacy alias rows with the same splash.
  // Match the exact current weapon/matrix pair and banner window, with one entry per order type.
  const seen = new Set<boolean>();
  return rows.filter(row => row.character_id === selected.character_id
      && row.assets?.splash === selected.assets?.splash
      && row.weapon_id === selected.weapon_id && row.matrix_id === selected.matrix_id
      && row.start_date === selected.start_date && row.end_date === selected.end_date)
    .sort((a, b) => Number(b.id === id) - Number(a.id === id))
    .flatMap(row => {
      if (!Array.isArray(row.featured_ssr) || !Number.isFinite(row.pity_target) || row.pity_target <= 0) return [];
      const weapon = Boolean(row.weapon_id && row.featured_ssr.includes(row.weapon_id));
      if (!weapon && !(row.matrix_id && row.featured_ssr.includes(row.matrix_id))) return [];
      if (seen.has(weapon)) return [];
      seen.add(weapon);
      const item = weapon
        ? catalog?.weapons?.find(w => w.weaponId.toLowerCase() === row.weapon_id.toLowerCase())
        : catalog?.matrices.find(m => m.id.toLowerCase() === row.matrix_id.toLowerCase());
      return [{
        weapon, pity: row.pity_target, name: item?.name ?? { en: row.name_en, ru: row.name_ru },
        icon: item?.icon || (weapon ? row.assets?.weapon_icon : row.assets?.matrix_icon) || null,
      }];
    });
}
