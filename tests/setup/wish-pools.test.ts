import {describe, expect, it} from 'vitest';
import {buildImportPools} from '../../scripts/normalize-game-data/adapters/wish-import-pools';
import {WishImportService} from '../../apps/api/src/wish/wish-import.service';

const character = {id:'test', name_en:'Test', weapon_id:'Blade', matrix_suit_id:'suit_SSR900',
  matrix:{pieces:[1,2,3,4].map(slot => ({slot}))}};
const pool = {kind:'matrix' as const, key:'suit_ssr900', recordName:'ArtifactLottery_Test',
  featuredItems:[1,2,3,4].map(slot => 'matrix_SSR900_' + slot), featuredItem:'matrix_SSR900_1',
  maxUnluckyCount:40, voucherItem:null, awardPool:null, widgetPath:null, sourcePath:'test'};
const window = {character:'test', weapon:'WeaponLottery_Test', matrix:pool.recordName,
  weaponId:'Blade', suit:'suit_SSR900', openingDay:'2026-01-01', end:'2026-01-31T12:00:00Z'};

describe('Wish pool identity and Global order windows', () => {
  it('matches reviewed equipment IDs across case changes but still rejects a different suit or overlapping dates', () => {
    const renamed = {...character, weapon_id:'BLADE', matrix_suit_id:'Suit_SSR900'};
    const build = (windows: typeof window[]) => buildImportPools([renamed], [pool], [], windows);
    expect(build([window]).find(p => p.raw_banner_codes.includes(pool.recordName))).toMatchObject({
      character_id:character.id, matrix_id:renamed.matrix_suit_id, opening_day:window.openingDay,
    });
    expect(() => build([{...window,suit:'suit_SSR901'}])).toThrow(/Invalid/);
    expect(() => build([window,window])).toThrow(/overlapping/);
  });

  it('only links a unique, complete pool without inventing schedule dates', () => {
    const build = (candidate: typeof pool) => buildImportPools([character], [candidate], [], []);
    expect(build(pool)).toMatchObject([{character_id:'test', opening_day:null, end_date:null, featured_ssr:pool.featuredItems}]);
    expect(build({...pool,featuredItems:pool.featuredItems.slice(1)})).toEqual([]);
    expect(build({...pool,featuredItems:[...pool.featuredItems.slice(1),'matrix_SSR901_1']})).toEqual([]);
    expect(buildImportPools([character,character],[pool],[],[])).toEqual([]);
    expect(buildImportPools([character],[pool,pool],[],[])).toEqual([]);
    expect(buildImportPools([character],[pool],[{raw_banner_codes:[pool.recordName]}],[])).toEqual([]);
    expect(() => buildImportPools([character],[pool],[],[window,window])).toThrow(/overlapping/);
  });

  it('repairs unknown SSR slots once, respecting track, blank periods and rerun boundaries', async () => {
    const pools = buildImportPools([character],[pool],[],[window,{...window,openingDay:'2026-03-01', end:'2026-04-01T00:00:00Z'}]);
    const records = ['2026-01-01','2026-01-31T12:00:00Z','2026-03-02','2026-03-03'].map((pullTimestamp,i) => ({
      pullTimestamp, rawBannerCode:pool.recordName, bannerId:'unresolved-test', itemId:'Matrix_SSR900_2',
      itemName:'Matrix_SSR900_2', rarity:0, pityCount:40, bannerType:i===3?'weapon_limited':'matrix_limited',
    }));
    const repo = {getCommunityWishRecords:async()=>records, saveBanner:async()=>{}, updateWishRecordDerived:async()=>{}};
    const service = new WishImportService(repo as never, {} as never);
    Object.assign(service,{pools});
    expect(service.getExporterCatalog().banners[pool.recordName]).toBeUndefined();
    expect(await service.reconcileUnresolvedBanners()).toBe(2);
    expect(records[0]).toMatchObject({bannerId:pools[0].id, rarity:5, isFeatured:true, streakOutcome:'win', isGuaranteedPity:true});
    expect(records[2].bannerId).toBe(pools[1].id);
    expect(records[1].bannerId).toBe('unresolved-test');
    expect(records[3].bannerId).toBe('unresolved-test');
    expect(await service.reconcileUnresolvedBanners()).toBe(0);
  });
});
