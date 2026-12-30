import {RaidForecastSchema} from '@tof-hub/contracts';
import type {HandbookTeamRaidData} from '../contracts/handbook';

/** A local preview may outlive its Global snapshot after an offline update. */
export function matchingRaidForecast(raids: HandbookTeamRaidData['raids'] | undefined, snapshot: unknown) {
  const parsed = RaidForecastSchema.safeParse(snapshot);
  if (!parsed.success || !raids?.length) return [];
  const {baseId, baseIndex, baseBossIds, raids: future} = parsed.data;
  const last = raids.reduce((a,b) => a.index > b.index ? a : b);
  const challenge = last.variants.find(v => v.id === last.id + '_D_II');
  if (baseId !== last.id || baseIndex !== last.index ||
      challenge?.bossIds.slice().sort().join(',') !== baseBossIds.join(',')) return [];
  const ids = new Set(raids.map(r => r.id));
  for (const [i, raid] of future.entries()) {
    if (raid.index !== baseIndex + i + 1 || ids.has(raid.id)) return [];
    ids.add(raid.id);
  }
  return future;
}
