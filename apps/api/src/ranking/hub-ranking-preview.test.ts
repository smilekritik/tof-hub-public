import {describe,expect,it,vi} from 'vitest';
import {hubRankingPreviewSchema, hubRankingTracks} from '@tof-hub/contracts';
import {hubRankingQueries, readHubRankingBoards} from './hub-ranking-preview';
import type {PlayerTopEntry} from './ranking.service';
import {RankingController} from './ranking.controller';

vi.mock('../players/scoring-catalog', () => ({loadScoringCatalog: () => ({tracks: [['Flame'],['Physical'],['Volt'],['Frost'],['Altered'],['Flame','Physical'],['Physical','Flame'],['Volt','Frost']]})}));
const fixture = (rank: number): PlayerTopEntry => ({rank,score:80,maxScore:2000,track:'Flame',verified:true,buildId:'not-needed',updatedAt:'2026-01-01',
  player:{nickname:'Fixture',uid:'123',region:'EU',serverId:null,combatScore:1,maxCombatScore:2},
  gear:[{id:'not-needed',slot:'helmet',itemId:'helmet',stars:5,enhancement:40,titan:true,augmented:true,rareId:null,rareLevel:null,
    stats:[{type:'FlameAtk',value:100}],statsBeforeTitan:[80],augments:[{type:'FlameAtk',value:4}],lastSeenAt:'2026-01-01',source:'self',augmentCount:3}]});

describe('compact public ranking preview', () => {
  it('covers the native unordered filters with no duplicate orientation or arbitrary region/role/search keys', () => {
    expect(hubRankingQueries().map(q => q.track).sort()).toEqual(['all','Altered','Flame','Frost','Frost-Volt','Physical','Physical-Flame','Volt'].sort());
    expect(hubRankingQueries().every(q => q.limit === 100 && q.role === 'dps' && !q.region && !q.verified && !q.q)).toBe(true);
    expect(hubRankingTracks([['Volt','Physical'],['Physical','Volt'],['bad'],['Frost','Frost']])).toEqual(['all','Physical-Volt']);
  });
  it('projects exactly TOP5 with necessary gear scoring fields, distinguishing pending from an empty board and preserving saved provenance', async () => {
    const entries = Array.from({length:100}, (_, index) => fixture(index + 1));
    const result = await readHubRankingBoards(hubRankingQueries(), async q => q.track === 'Frost' ? null : q.track === 'Volt' ? {available:true,entries:[],total:0} : {available:true,entries,total:5000,updating:true,snapshotAt:'2026-01-01T00:00:00Z'});
    expect(hubRankingPreviewSchema.parse(result)).toEqual(result);
    expect(result.boards.Frost).toBeUndefined();
    expect(result.boards.Volt).toEqual({rows:[],total:0,updating:undefined,snapshotAt:undefined});
    expect(result.boards.all.rows.map(row => row.rank)).toEqual([1,2,3,4,5]);
    expect(result.boards.all.total).toBe(5000);
    expect(result.boards.all.snapshotAt).toBe('2026-01-01T00:00:00Z');
    const row = result.boards.all.rows[0];
    expect(row).not.toHaveProperty('buildId'); expect(row.player).not.toHaveProperty('combatScore'); expect(row.gear[0]).not.toHaveProperty('id');
    expect(row.gear[0]).toMatchObject({slot:'helmet',statsBeforeTitan:[80],augmentCount:3});
    expect(JSON.stringify(result.boards.all).length).toBeLessThan(JSON.stringify(entries).length/10);
  });
  it('prepares and refreshes the compact cache without a visitor and stops the timer on teardown', async () => {
    vi.useFakeTimers(); vi.stubEnv('REDIS_URL','redis://unused'); vi.stubEnv('RANKING_COMPUTE_ROLE','gateway');
    const gateway = {enabled:true,readHubPreview:vi.fn(async () => ({tracks:['all'],boards:{}}))};
    const controller = new RankingController({} as never, {} as never, {isReady:() => true} as never, null, null, null, gateway as never);
    try {
      controller.onApplicationBootstrap(); await vi.advanceTimersByTimeAsync(0);
      expect(gateway.readHubPreview).toHaveBeenCalledTimes(1);
      expect(gateway.readHubPreview.mock.calls[0]).toEqual([hubRankingQueries(), true]);
      await vi.advanceTimersByTimeAsync(105_000);
      expect(gateway.readHubPreview).toHaveBeenCalledTimes(2);
      controller.onModuleDestroy(); await vi.advanceTimersByTimeAsync(210_000);
      expect(gateway.readHubPreview).toHaveBeenCalledTimes(2);
    } finally { controller.onModuleDestroy(); vi.unstubAllEnvs(); vi.useRealTimers(); }
  });
  it('coalesces requests; a cold standalone cache never invokes ranking computation', async () => {
    const ranking = {players:vi.fn()};
    const cache = {isReady:vi.fn(() => true), getRevision:vi.fn(async () => '1'), get:vi.fn(async () => null),
      compactHubPreview: (_scope: string[], _tracks: string[], assemble: () => Promise<unknown>) => assemble()};
    const controller = new RankingController(ranking as never, {} as never, cache as never);
    const a = controller.hubPreview(); const b = controller.hubPreview();
    expect(a).toBe(b); expect((await a).boards).toEqual({});
    expect(cache.get).toHaveBeenCalledTimes(8); expect(cache.getRevision).toHaveBeenCalledTimes(2); expect(ranking.players).not.toHaveBeenCalled();
    cache.getRevision.mockResolvedValueOnce('1').mockResolvedValueOnce('2');
    await expect(controller.hubPreview()).rejects.toThrow('Ranking cache changed');
  });
});
