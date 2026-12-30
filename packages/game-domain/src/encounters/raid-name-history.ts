import type {RaidRankingBoard} from './raid-rankings';

type NameObservation = {nickname: string; date: string};
type HistoryRow = {
  nickname: string;
  date: string | null;
  estimated: boolean;
  seasons: string[];
  site: boolean;
};

/** A board capture can postdate the raid by years. Use the run date, or a date inside its season. */
export function raidNameHistory(
  boards: RaidRankingBoard[],
  identifier: string,
  seasons: ReadonlyMap<string, {label: string; midpoint: string | null}>,
  site: NameObservation[],
): HistoryRow[] {
  if (!identifier) return [];
  const events: HistoryRow[] = [];
  for (const board of boards) {
    const season = seasons.get(board.seasonId);
    for (const entry of board.entries) {
      const member = entry.members?.find(item => item.identifier === identifier);
      if (!member?.nickname || member.nicknameStatus === 'unreadable') continue;
      const day = entry.recordedAt?.match(/^\d{4}-\d{2}-\d{2}/)?.[0];
      events.push({nickname: member.nickname, date: day ?? season?.midpoint ?? null,
        estimated: !day, seasons: [season?.label ?? board.seasonId], site: false});
    }
  }
  for (const observation of site) events.push({...observation, estimated: false, seasons: [], site: true});
  events.sort((a, b) => (a.date ?? '').localeCompare(b.date ?? '') || Number(a.site) - Number(b.site));
  // One row per consecutive name, including a return to a previous nickname.
  const history: HistoryRow[] = [];
  for (const event of events) {
    const last = history.at(-1);
    if (!last || last.nickname !== event.nickname) {
      history.push(event);
      continue;
    }
    if (!last.date || (last.estimated && !event.estimated)) {
      last.date = event.date;
      last.estimated = event.estimated;
    }
    last.site ||= event.site;
    for (const season of event.seasons) if (!last.seasons.includes(season)) last.seasons.push(season);
  }
  return history.reverse();
}
