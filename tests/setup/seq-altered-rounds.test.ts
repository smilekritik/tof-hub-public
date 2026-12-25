// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { buildAlteredRounds, buildSequentialRoomCounts } from '../../scripts/game-processors/processors/seq-altered-rounds';

describe('Altered Sequential table joins', () => {
  it('keeps displayed indices, repeated pools, variant stats and additional enemies', () => {
    const rounds = [{ RoundIndex: 2, MonsterWavePool: ['shared'] }, { RoundIndex: 1, MonsterWavePool: ['shared', 'missing'] }];
    const pools = { shared: { PoolMonsters: [
      { AttributeID: 'boss_9_yi', MonsterCount: 1, MonsterClass: { AssetPathName: '/Game/B.B_C' } },
      { AttributeID: 'add', MonsterCount: 2 },
    ] } };
    const result = buildAlteredRounds(rounds, pools, { boss_9: { MaxHealth: 1 }, boss_9_yi: { MaxHealth: 123, CommonAtkBase: 0 } },
      (id, key, cls) => ({ enemyNameEn: [id, key, cls].join('/') }));
    expect(result?.map(r => r.round)).toEqual([1, 2]);
    expect(result?.[0].waves[0].enemies).toMatchObject([
      { attributeId: 'boss_9_yi', maxHealth: 123, atk: 0, nameEn: 'boss_9_yi/shared//Game/B.B_C' },
      { attributeId: 'add', count: 2, maxHealth: null, atk: null, nameEn: null },
    ]);
    expect(result?.[0].waves[1]).toEqual({ poolId: 'missing', enemies: [] });
    expect(result?.[1].waves[0]).toEqual(result?.[0].waves[0]);
  });
  it('does not use a different route when the Altered source is unavailable', () => {
    expect(buildAlteredRounds(undefined, {}, {}, () => null)).toBeUndefined();
    expect(buildAlteredRounds([], undefined, {}, () => null)).toBeUndefined();
    expect(() => buildAlteredRounds([{ RoundIndex: 1 }, { RoundIndex: 1 }], {}, {}, () => null)).toThrow(/duplicate/);
  });
});


it('counts configured rooms, not boss IDs: missing elements remain absent and repeats count separately', () => {
  expect(buildSequentialRoomCounts({ yineng: { AllRoundInfos: [
    { RoundIndex: 1, MonsterWavePool: ['yi_25'] }, { RoundIndex: 2, MonsterWavePool: ['yi_25'] },
  ] }, bing: { AllRoundInfos: [] } })).toEqual({ altered: 2, frost: 0 });
  expect(buildSequentialRoomCounts(undefined)).toBeUndefined();
  expect(() => buildSequentialRoomCounts({ lei: { AllRoundInfos: [{ RoundIndex: 3 }, { RoundIndex: 3 }] } })).toThrow(/duplicate/);
});
