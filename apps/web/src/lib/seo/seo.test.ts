import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {buildCanonicalUrl, buildMetadata, getSiteOrigin} from './index';
import {generatePageMetadata, getLinkPreview} from './server';
import {loadServerGameData} from '@/lib/game-data-server';
import {routeTitle, type PreviewManifest} from './routes';
import {setEntitySelection} from '@/features/info-sections/common/entity-url';
import {serializeSquadState} from '@/features/comp/codecs';
import {loadSquadPreset} from '@/features/comp/state';

vi.mock('@/lib/game-data-server', () => ({loadServerGameData:vi.fn()}));
const manifest: PreviewManifest = {schemaVersion:1, images:{'/info/':'/info.webp'}, entities:[
  {path:'/info/simulacra/?server=gacha&char=sample',title:'Sample',description:'Frost · DPS.',image:'/sample.webp',section:'Simulacra'},
  {path:'/info/simulacra/?server=mmo&char=sample-mmo',title:'Sample MMO',description:'MMO · Frost.',section:'Simulacra',aliases:['sample']},
  {path:'/datamine/fce/?mode=mmo&boss=s2-boss',title:'Boss S2',description:'Season 2.',section:'Bosses',aliases:['boss']},
  {path:'/datamine/fce/?mode=mmo&boss=s10-boss',title:'Boss S10',description:'Season 10.',section:'Bosses',aliases:['boss']},
  {path:'/datamine/oow/?mode=mmo&s=4&floor=3',title:'Floor 3',description:'MMO floor.',section:'Origin of War'},
  {path:'/datamine/oow/?mode=standard&s=4&floor=3',title:'Standard Floor 3',description:'Standard floor.',section:'Origin of War'},
  {path:'/datamine/oow/?mode=mmo&s=4&floor=3&mob=s4-f3-boss',title:'Correct Boss',description:'Correct floor.',section:'Origin of War',aliases:['legacy-boss']},
  {path:'/datamine/oow/?mode=mmo&s=4&floor=4&mob=s4-f4-boss',title:'Other Boss',description:'Other floor.',section:'Origin of War',aliases:['legacy-boss']},
  {path:'/datamine/oow/?mode=mmo&s=5&floor=3&mob=s5-f3-boss',title:'Current Boss',description:'Current season.',section:'Origin of War'},
  {path:'/datamine/bygone/?floor=200',title:'Bygone Phantasm · Floor 200',description:'Standard enemy.',section:'Bygone Phantasm'},
  {path:'/datamine/bygone/?mode=mmo&floor=200',title:'Bygone Phantasm · Floor 200',description:'Enemy attributes and floor scaling.',section:'Bygone Phantasm'},
  {path:'/datamine/bygone/?mode=mmo&season=old&floor=200',title:'Bygone Phantasm · Floor 200',description:'Older MMO floor.',section:'Bygone Phantasm'},
  {path:'/info/food/?server=gacha&view=dishes&item=same',title:'Dish',description:'Food.',section:'Food'},
  {path:'/info/food/?server=gacha&view=potions&item=same',title:'Potion',description:'Potion.',section:'Food'},
  {path:'/info/cosmetics/?type=enemies&outfit=same',title:'Enemy portrait',description:'Portrait.',section:'Cosmetics'},
], defaultSeasons:{oow:{mmo:'5',standard:'4'},bygoneMmo:'current'}};
beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_SITE_URL','https://tof.example');
  vi.mocked(loadServerGameData).mockResolvedValue(manifest);
});
afterEach(() => {vi.unstubAllEnvs();vi.unstubAllGlobals();vi.clearAllMocks();});

describe('public metadata', () => {
  it('formats the home page title without redundant suffix', async () => {
    const m = await generatePageMetadata('/');
    expect(m.title).toBe('Tower of Fantasy Hub');
  });
  it('titles pages as a short name followed by the site name', async () => {
    expect((await generatePageMetadata('/datamine/handbook/')).title).toBe('Handbook | ToF Hub');
    expect((await generatePageMetadata('/datamine/oow/',{searchParams:Promise.resolve({mode:'mmo',s:'4',floor:'3'})})).title).toBe('Floor 3 | ToF Hub');
  });
  it.each(['c', 'comp'])('keeps the Comp tab name for shared squads via %s', async (param) => {
    const code = serializeSquadState(loadSquadPreset('frost-4p'));
    const metadata = await generatePageMetadata('/tools/comp/', {searchParams:Promise.resolve({[param]:code})});
    expect(metadata.title).toBe('Comp showcase | ToF Hub');
    expect(metadata.openGraph).toMatchObject({title:'Frost'});
  });
  it('uses English previews for a Russian UI title', () => {
    const m = buildMetadata({path:'/info/relics/',title:'Реликвии',description:'Описание'});
    expect(m.openGraph).toMatchObject({title:'Relics',locale:'en_US',siteName:'ToF Hub'});
    expect(m.twitter).toMatchObject({title:'Relics',card:'summary_large_image'});
  });
  it('validates origins and separates the pathname from its query and hash', () => {
    vi.stubEnv('NODE_ENV','production');vi.stubEnv('NEXT_PUBLIC_SITE_URL','http://127.0.0.1:3000');vi.stubEnv('SITE_URL','javascript:alert(1)');
    expect(getSiteOrigin()).toBe('https://tof.smilekritik.beer');
    vi.stubEnv('NEXT_PUBLIC_SITE_URL','https://tof.example/nested');
    expect(buildCanonicalUrl('/info/simulacra?char=sample#skills')).toBe('https://tof.example/info/simulacra/?char=sample');
  });
  it('selects the exact edition, keeps identity parameters and discards filters', async () => {
    const m = await generatePageMetadata('/info/simulacra/', {searchParams:Promise.resolve({server:'mmo',char:'sample-mmo',q:'anything',sort:'name'})});
    expect(m.openGraph).toMatchObject({title:'Sample MMO',description:'MMO · Frost.'});
    expect(m.alternates?.canonical).toBe('https://tof.example/info/simulacra/?server=mmo&char=sample-mmo');
    expect(m.openGraph).toMatchObject({url:'https://tof.example/info/simulacra/?server=mmo&char=sample-mmo'});
  });
  it('prefers an exact standard ID over an MMO alias', async () => {
    expect(await getLinkPreview('/info/simulacra/?char=sample')).toMatchObject({title:'Sample'});
  });
  it('resolves old short boss IDs to the latest numeric season', async () => {
    expect(await getLinkPreview('/datamine/fce/?mode=mmo&boss=boss')).toMatchObject({title:'Boss S10'});
  });
  it('requires the matching OOW season for a floor', async () => {
    expect(await getLinkPreview('/datamine/oow/?mode=mmo&s=4&floor=3')).toMatchObject({title:'Floor 3'});
    expect(await getLinkPreview('/datamine/oow/?mode=mmo&s=1&floor=3')).toMatchObject({noindex:true});
  });
  it('keeps distinct Bygone mode and historical season identities without changing title convention',async()=>{
    const gacha=await generatePageMetadata('/datamine/bygone/',{searchParams:Promise.resolve({floor:'200'})});
    const mmo=await generatePageMetadata('/datamine/bygone/',{searchParams:Promise.resolve({mode:'mmo',floor:'200',q:'filter'})});
    expect(mmo.title).toBe(gacha.title);
    expect(mmo.alternates?.canonical).toBe('https://tof.example/datamine/bygone/?mode=mmo&floor=200');
    expect(mmo.openGraph).toMatchObject({description:'Enemy attributes and floor scaling.'});
    expect(await getLinkPreview('/datamine/bygone/?mode=mmo&season=current&floor=200')).toMatchObject({path:'/datamine/bygone/?mode=mmo&floor=200'});
    expect(await getLinkPreview('/datamine/bygone/?mode=mmo&season=old&floor=200')).toMatchObject({path:'/datamine/bygone/?mode=mmo&season=old&floor=200'});
    for (const path of ['/datamine/bygone/?mode=mmo&floor=300','/datamine/bygone/?floor=600',
      '/datamine/bygone/?mode=garbage&floor=200','/datamine/bygone/?mode=mmo&season=unknown&floor=200',
      '/datamine/bygone/?mode=mmo&server=gacha&floor=200']) expect(await getLinkPreview(path)).toMatchObject({noindex:true,pageTitle:'Bygone'});
    const conflict=await generatePageMetadata('/datamine/bygone/',{searchParams:Promise.resolve({mode:['mmo','gacha'],floor:'200'})});
    expect(conflict.robots).toMatchObject({index:false});
  });
  it('requires the same OoW mode, season, floor and enemy occurrence; preserves a valid old alias',async()=>{
    expect(await getLinkPreview('/datamine/oow/?mode=mmo&s=4&floor=3&mob=legacy-boss')).toMatchObject({title:'Correct Boss',path:'/datamine/oow/?mode=mmo&s=4&floor=3&mob=s4-f3-boss'});
    expect(await getLinkPreview('/datamine/oow/?mode=mmo&season=4&floor=3&mob=s4-f3-boss')).toMatchObject({title:'Correct Boss'});
    expect(await getLinkPreview('/datamine/oow/?mode=mmo&floor=3&mob=s5-f3-boss')).toMatchObject({title:'Current Boss'});
    expect(await getLinkPreview('/datamine/oow/?s=4&floor=3')).toMatchObject({title:'Standard Floor 3'});
    for(const path of ['/datamine/oow/?mode=mmo&s=4&floor=4&mob=s4-f3-boss','/datamine/oow/?mode=mmo&s=5&floor=3&mob=s4-f3-boss',
      '/datamine/oow/?mode=standard&s=4&mob=s4-f3-boss','/datamine/oow/?mode=mmo&s=4&mob=legacy-boss',
      '/datamine/oow/?mode=mmo&s=4&season=5&floor=3','/datamine/oow/?mode=invalid&s=4&floor=3','/datamine/oow/?mode=mmo&s=4&floor=3x']) {
      expect(await getLinkPreview(path)).toMatchObject({noindex:true,pageTitle:'Origin of War'});
    }
  });
  it('does not cross editions or canonical identity categories',async()=>{
    for (const path of ['/info/simulacra/?server=gacha&char=sample-mmo','/info/simulacra/?server=invalid&char=sample',
      '/info/simulacra/?server=mmo&mode=gacha&char=sample','/info/cosmetics/?type=outfits&outfit=same',
      '/info/food/?view=potions&dish=same']) expect(await getLinkPreview(path)).toMatchObject({noindex:true});
    expect(await getLinkPreview('/info/food/?dish=same')).toMatchObject({title:'Dish'});
    expect(await getLinkPreview('/info/food/?potion=same')).toMatchObject({title:'Potion'});
  });
  it('does not turn unknown IDs into invented content', async () => {
    const m = await generatePageMetadata('/info/simulacra/',{searchParams:Promise.resolve({char:'unknown-private-value'})});
    expect(m.robots).toMatchObject({index:false,follow:true});
    expect(m.openGraph).toMatchObject({title:'Simulacra'});
    expect(JSON.stringify(m)).not.toContain('unknown-private-value');
  });
  it('keeps saved build previews unindexed and falls back when the API is unavailable', async () => {
    vi.stubGlobal('fetch',vi.fn().mockRejectedValue(new Error('unavailable')));
    const m = await generatePageMetadata('/tools/build/12345678/dps-frost/');
    expect(m.robots).toMatchObject({index:false,follow:true});
    expect(m.alternates?.canonical).toBe('https://tof.example/tools/build/12345678/dps-frost/');
  });
  it('keeps the queue and profile directory out of search', () => {
    for (const path of ['/tools/queue/','/tools/build/profiles/']) expect(buildMetadata({path,title:'Page',description:'Page'}).robots).toMatchObject({index:false});
  });
  it('uses short header titles for canonical routes', () => {
    expect(routeTitle('/info/arts/')).toBe('Arts');
    expect(routeTitle('/datamine/bygone/')).toBe('Bygone');
    expect(routeTitle('/datamine/seq/')).toBe('Sequential');
    expect(routeTitle('/datamine/multype/')).toBe('Multype');
    expect(routeTitle('/tools/ranking/')).toBe('Ranking');
    expect(routeTitle('/tools/optimizer/')).toBe('Gear optimizer');
    expect(routeTitle('/tools/comp/')).toBe('Comp showcase');
  });
});

it('replaces an old entity hash with a query while retaining unrelated filters', () => {
  const url = new URL('https://tof.example/info/food/?server=mmo&view=potions&dish=old&q=test#old');
  setEntitySelection(url,'item','new');
  expect(url.searchParams.get('server')).toBe('mmo');expect(url.searchParams.get('q')).toBe('test');
  expect(url.searchParams.get('item')).toBe('new');expect(url.searchParams.has('dish')).toBe(false);expect(url.hash).toBe('');
  setEntitySelection(url,'item',null);expect(url.searchParams.has('item')).toBe(false);
});
