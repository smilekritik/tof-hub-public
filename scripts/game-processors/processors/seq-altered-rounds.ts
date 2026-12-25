const dungeon = 'Hotta/Content/ResourcesOverSea/CoreBlueprints/DataTable/Dungeon/';
export const sequentialSource = {
  levels: dungeon + 'EndlessNewLandLevelDataTable_Overseas.json',
  pools: dungeon + 'EndlessNewLandMonsterPoolDataTable_Overseas.json',
  stats: dungeon + 'DT_MonsterStaticData_Overseas.json',
};

type Round = { RoundIndex: number; MonsterWavePool?: string[] };
type Enemy = { AttributeID?: string; MonsterClass?: { AssetPathName?: string }; MonsterCount?: number };
type Pool = { PoolMonsters?: Enemy[] };
type Stat = { MaxHealth?: number; CommonAtkBase?: number };
type Identity = { enemyNameEn?: string; enemyNameRu?: string } | null;
const numberOrNull = (v?: number) => typeof v === 'number' && Number.isFinite(v) ? v : null;

export function buildAlteredRounds(rounds: Round[] | undefined, pools: Record<string, Pool> | undefined,
  stats: Record<string, Stat>, identify: (id: string, pool: string, ref: string) => Identity) {
  if (!Array.isArray(rounds) || !pools) return undefined;
  const seen = new Set<number>();
  return rounds.map(({ RoundIndex: round, MonsterWavePool }) => {
    if (!Number.isInteger(round) || round < 1 || seen.has(round)) throw new Error('Invalid or duplicate Altered round: ' + round);
    seen.add(round);
    return { round, waves: (MonsterWavePool ?? []).map(poolId => ({
      poolId,
      enemies: (pools[poolId]?.PoolMonsters ?? []).map(enemy => {
        const attributeId = enemy.AttributeID ?? '', classPath = enemy.MonsterClass?.AssetPathName ?? '';
        const identity = classPath && attributeId ? identify(attributeId, poolId, classPath) : null;
        const stat = stats[attributeId];
        return { attributeId, classPath, count: numberOrNull(enemy.MonsterCount),
          nameEn: identity?.enemyNameEn ?? null, nameRu: identity?.enemyNameRu ?? null,
          maxHealth: numberOrNull(stat?.MaxHealth), atk: numberOrNull(stat?.CommonAtkBase) };
      }),
    })) };
  }).sort((a, b) => a.round - b.round);
}

const routeKeys = { frost: 'bing', flame: 'huo', volt: 'lei', physical: 'wu', altered: 'yineng' } as const;

export function buildSequentialRoomCounts(levels?: Record<string, { AllRoundInfos?: Round[] }>) {
  const entries = Object.entries(routeKeys).flatMap(([element, key]) => {
    const rooms = levels?.[key]?.AllRoundInfos;
    if (!Array.isArray(rooms)) return [];
    const ids = rooms.map(r => r.RoundIndex);
    if (ids.some(n => !Number.isInteger(n) || n < 1) || new Set(ids).size !== ids.length) {
      throw new Error('Invalid or duplicate Sequential room index in ' + key);
    }
    return [[element, ids.length]];
  });
  return entries.length ? Object.fromEntries(entries) : undefined;
}
