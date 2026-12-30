type Floor = {
  floor: number;
  hp_buff_stacks: number;
  is_duplicate?: boolean;
  duplicated_from_floor?: number | null;
  weakness?: {element?: string}[];
};

// Global Gacha only. Extrapolate the ordinary part of the recent cycle, never the jump.
export function projectBygone(rows: readonly Floor[]) {
  let end = rows.length - 1;
  while (end >= 0 && rows[end].is_duplicate) end--;
  const base = rows[end];
  const period = 10;
  if (!base || end < 2 * period || end === rows.length - 1) return [];
  const history = rows.slice(end - 2 * period, end + 1);
  if (history.some((r, i) => r.is_duplicate || r.floor !== base.floor - 2 * period + i ||
      !Number.isSafeInteger(r.hp_buff_stacks) || r.hp_buff_stacks <= 0)) return [];

  const growth = (i: number) => Math.round(10000 * (rows[i].hp_buff_stacks / rows[i - 1].hp_buff_stacks - 1));
  const elements = (row: Floor) => (row.weakness ?? []).map(w => w.element).sort();
  const size = (row: Floor) => new Set(elements(row).filter(Boolean)).size;
  let start = end;
  while (start > end - period && growth(start) !== 5000) start--;
  if (start === end - period || growth(start - period) !== 5000) return [];
  const pairs: Floor[] = [];
  const cycle = new Set<string | undefined>();
  for (let i = start - period; i <= end; i++) {
    if (growth(i) !== (i === start || i === start - period ? 5000 : 800)) return [];
    const row = rows[i];
    if (size(row) !== row.weakness?.length || (size(row) !== 2 && size(row) !== 4)) return [];
    for (const element of elements(row)) cycle.add(element);
    if (cycle.size > 4) return [];
    if (i >= start && size(row) !== size(rows[i - period])) return [];
    if (size(row) === 4) continue;
    if (pairs.at(-1)?.weakness?.some(w => elements(row).includes(w.element))) return [];
    pairs.push(row);
  }
  // Four-element rooms interrupt the alternating pairs without consuming a turn.
  const result: {floor: number; hp_buff_stacks: number; weakness: Floor['weakness']}[] = [];
  let hp = base.hp_buff_stacks;
  for (let i = end + 1; i < Math.min(rows.length, start + period); i++) {
    const slot = rows[i];
    const recent = rows[i - period], older = rows[i - 2 * period];
    if (!slot.is_duplicate || slot.duplicated_from_floor !== base.floor || slot.weakness?.length ||
        slot.hp_buff_stacks !== base.hp_buff_stacks || slot.floor !== base.floor + result.length + 1 ||
        growth(i - period) !== 800 || growth(i - 2 * period) !== 800 ||
        size(recent) !== 2 || size(older) !== 2 || pairs.length < 2) break;
    const pair = pairs[pairs.length - 2];
    hp = Math.round(hp * 1.08);
    if (!Number.isSafeInteger(hp)) break;
    result.push({floor: slot.floor, hp_buff_stacks: hp, weakness: pair.weakness});
    pairs.push(pair);
  }
  return result;
}
