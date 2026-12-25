import {hubRankingBoardSchema, hubRankingTracks, type HubRankingPreview} from '@tof-hub/contracts';
import {loadScoringCatalog} from '../players/scoring-catalog';
import type {CachedRanking} from './cache/ranking-cache.service';
import type {PlayerTopEntry, RankingQuery} from './ranking.service';

export function hubRankingQueries(): RankingQuery[] {
  return hubRankingTracks(loadScoringCatalog()?.tracks).map(track => ({track, role: 'dps', limit: 100}));
}

/** Project existing full ranking cache values. Never compute a board here. Limit concurrent decompressions. */
export async function readHubRankingBoards(queries: readonly RankingQuery[], read: (query: RankingQuery) => Promise<CachedRanking<PlayerTopEntry> | null>): Promise<HubRankingPreview> {
  const boards: HubRankingPreview['boards'] = {};
  for (let index = 0; index < queries.length; index += 4) {
    await Promise.all(queries.slice(index, index + 4).map(async query => {
      const result = await read(query);
      if (!result?.available || !Array.isArray(result.entries)) return;
      const parsed = hubRankingBoardSchema.safeParse({rows: result.entries.slice(0, 5), total: result.total, snapshotAt: result.snapshotAt, updating: result.updating});
      if (parsed.success) boards[query.track] = parsed.data;
    }));
  }
  return {tracks: queries.map(query => query.track), boards};
}
