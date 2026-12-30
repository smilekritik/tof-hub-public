import fs from 'node:fs';
import path from 'node:path';
import type { WishPoolCandidate } from '../types';

type Character = {
  id?: string;
  weapon_id?: string | null;
  matrix_suit_id?: string | null;
  weapon_name_en?: string;
  name_en?: string;
  name_ru?: string;
  matrix?: { pieces?: { slot: number; name_en?: string }[] };
  assets?: { id?: string; webpUrl?: string }[];
};
type Window = {
  character: string; weapon: string; matrix: string; weaponId: string; suit: string;
  openingDay: string; end: string;
};
const reviewed: Window[] = JSON.parse(fs.readFileSync(path.join(__dirname, '../curated/wish-global-orders.json'), 'utf8'));

// Identity comes from a complete pool, never from a portrait, a release date or the code suffix.
// Unscheduled identities are import-only. They never enter the calendar or imply a live event.
export function buildImportPools(characters: readonly Character[], candidates: WishPoolCandidate[],
  scheduled: readonly {raw_banner_codes: string[]}[], windows = reviewed) {
  const claimed = new Set(scheduled.flatMap(row => row.raw_banner_codes));
  const codes = new Set([...candidates.map(c => c.recordName), ...windows.flatMap(w => [w.weapon, w.matrix])]);
  const pools = [];
  for (const code of [...codes].sort()) {
    if (claimed.has(code)) continue;
    const raw = candidates.filter(c => c.recordName === code);
    if (raw.length > 1 || raw[0]?.mappingIssue) continue;
    const pool = raw[0];
    const events = windows.filter(w => w.weapon === code || w.matrix === code)
      .sort((a,b) => a.openingDay.localeCompare(b.openingDay));
    if (!pool && !events.length) continue;
    const matrix = pool ? pool.kind === 'matrix' : events[0].matrix === code;
    if (!code.startsWith(matrix ? 'ArtifactLottery_' : 'WeaponLottery_')) continue;
    const key = pool?.key ?? (matrix ? events[0].suit : events[0].weaponId);
    const matches = characters.filter(c => (matrix ? c.matrix_suit_id : c.weapon_id)?.toLowerCase() === key.toLowerCase());
    if (matches.length !== 1) continue;
    const c = matches[0];
    if (!c.id || !c.name_en || !c.weapon_id || !c.matrix_suit_id) continue;
    const slots = c.matrix?.pieces?.map(p => p.slot).sort() ?? [];
    if (matrix && slots.join(',') !== '1,2,3,4') continue;
    const featured = matrix ? slots.map(slot => c.matrix_suit_id!.replace(/^suit_/i, 'matrix_') + '_' + slot) : [c.weapon_id];
    const pity = matrix ? 40 : 80;
    if (pool && (pool.maxUnluckyCount !== pity || pool.featuredItems?.length !== featured.length ||
      !featured.every(id => pool.featuredItems?.some(item => item.toLowerCase() === id.toLowerCase())))) continue;
    if (events.some((w,i) => (matrix ? w.matrix : w.weapon) !== code || w.character !== c.id ||
      w.weaponId.toLowerCase() !== c.weapon_id!.toLowerCase() || w.suit.toLowerCase() !== c.matrix_suit_id!.toLowerCase() ||
      !/^\d{4}-\d{2}-\d{2}$/.test(w.openingDay) || !(Date.parse(w.openingDay) < Date.parse(w.end)) ||
      (i > 0 && Date.parse(events[i-1].end) > Date.parse(w.openingDay)))) {
      throw new Error('Invalid or overlapping Global Wish windows for ' + code);
    }
    const asset = (id: string) => c.assets?.find(a => a.id === id)?.webpUrl ?? '';
    const icon = matrix ? asset('icon_matrix_' + c.matrix_suit_id.slice(5).toLowerCase() + '_512') : asset('weapon_icon');
    for (const event of events.length ? events : [null]) {
      const suffix = event ? '-' + event.openingDay : '';
      const name = c.name_en + (matrix ? ' Matrix Special Order' : ' Special Order');
      pools.push({
        id: 'pool-' + code + suffix, name, name_en: name,
        name_ru: (matrix ? 'Спецзаказ матриц: ' : 'Спецзаказ: ') + (c.name_ru || c.name_en),
        banner_type: matrix ? 'matrix_limited' : 'weapon_limited', character_id: c.id,
        weapon_id: c.weapon_id, matrix_id: c.matrix_suit_id, raw_banner_codes: [code],
        featured_ssr: featured, pity_target: pity,
        featured_names: Object.fromEntries(featured.map((id, i) => [id, matrix
          ? c.matrix?.pieces?.find(p => p.slot === slots[i])?.name_en : c.weapon_name_en]).filter(([, name]) => !!name)),
        currency: matrix ? 'special_voucher' : 'red_nucleus',
        cashback_currency: matrix ? 'overclocking_chip' : 'flame_gold',
        assets: { background: c.assets?.find(a => a.id?.startsWith('linked_Bg_Up'))?.webpUrl ?? '',
          splash: asset('card_lihui'), icon: icon || asset('role_icon') },
        opening_day: event?.openingDay ?? null, end_date: event?.end ?? null,
      });
    }
  }
  return pools;
}
