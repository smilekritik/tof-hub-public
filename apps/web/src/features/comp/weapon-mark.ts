import defaults from './generated/preset-choices.json';
import { parseSlotNumber } from './format';
import type { SquadPlayer } from './types';

export const weaponMark = defaults.weaponMark;

export function compMark(player: SquadPlayer) {
  const all = player.weapons.some(w => w.id === weaponMark.simulacrumId &&
    (parseSlotNumber(w.stars) ?? 0) >= weaponMark.allMarksMinAdvancement);
  return { all, marked: (id?: string | null) => !!id && (all || player.markId === id) };
}
