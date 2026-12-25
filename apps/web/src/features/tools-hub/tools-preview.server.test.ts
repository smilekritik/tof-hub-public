// @vitest-environment node
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
const fixture=vi.hoisted(()=>({revision:1,root:'/fixture',read:vi.fn(),summary:vi.fn(),titan:vi.fn(),catalog:vi.fn(),wish:vi.fn(),comp:vi.fn()}));
vi.mock('server-only',()=>({}));
vi.mock('node:fs/promises',()=>({stat:vi.fn(async()=>({mtimeMs:fixture.revision,size:1}))}));
vi.mock('@/lib/game-data-server',()=>({getServerGameDataRoot:()=>fixture.root,resolveServerManifestPath:()=> 'manifest',
  resolveServerDatasetPath:(culture:string,dataset:string)=>culture+'/'+dataset,loadServerGameData:fixture.read}));
vi.mock('@/lib/hub-summary/server',()=>({loadToolsHubSummary:fixture.summary}));
vi.mock('@tof-hub/game-domain',()=>({adaptCompCatalog:fixture.catalog}));
vi.mock('./wish-orders',()=>({wishOrders:fixture.wish}));
vi.mock('./titan-preview',()=>({buildTitanPreview:fixture.titan}));
vi.mock('./comp-preview-catalog',()=>({projectCompPreviewCatalog:fixture.comp}));
import {loadToolsStaticPreview} from './tools-preview.server';
beforeEach(()=>{
  vi.useFakeTimers();vi.setSystemTime(1_000_000);fixture.revision++;
  fixture.read.mockReset().mockResolvedValue({});
  fixture.summary.mockReset().mockResolvedValue({tools:{wish:null}});
  fixture.catalog.mockReset().mockReturnValue({});
  fixture.titan.mockReset().mockReturnValue({scenarios:[{gain:0.0051}]});
  fixture.comp.mockReset().mockReturnValue({catalog:{}});
  fixture.wish.mockReset().mockReturnValue([]);
});
afterEach(()=>vi.useRealTimers());
it('coalesces expensive static projections and does no repeated Titan work on a warm read',async()=>{
  const [a,b]=await Promise.all([loadToolsStaticPreview('en'),loadToolsStaticPreview('en')]);
  expect(a).toBe(b);expect(a.titanPreview).not.toBeNull();
  expect(fixture.titan).toHaveBeenCalledTimes(1);expect(fixture.read).toHaveBeenCalledTimes(4);
  expect(await loadToolsStaticPreview('en')).toBe(a);
  expect(fixture.titan).toHaveBeenCalledTimes(1);expect(fixture.read).toHaveBeenCalledTimes(4);
  expect(a).not.toHaveProperty('rankingPreview');
  vi.setSystemTime(1_120_001);expect(await loadToolsStaticPreview('en')).not.toBe(a);
  expect(fixture.titan).toHaveBeenCalledTimes(2);
});
it('invalidates on source, locale or root changes even within the normal TTL',async()=>{
  const a=await loadToolsStaticPreview('en');
  fixture.revision++;const b=await loadToolsStaticPreview('en');expect(b).not.toBe(a);
  const c=await loadToolsStaticPreview('ru');expect(c).not.toBe(b);
  expect(fixture.catalog).toHaveBeenCalledTimes(4);
  fixture.root='/another-fixture';expect(await loadToolsStaticPreview('en')).not.toBe(b);
  expect(fixture.titan).toHaveBeenCalledTimes(4);
  fixture.root='/fixture';
});
it('returns unavailable data honestly and retries after a short bounded backoff',async()=>{
  fixture.titan.mockReturnValueOnce(null);
  const a=await loadToolsStaticPreview('en');expect(a.titanPreview).toBeNull();
  expect(await loadToolsStaticPreview('en')).toBe(a);
  vi.setSystemTime(1_010_001);
  const b=await loadToolsStaticPreview('en');expect(b.titanPreview).not.toBeNull();
  expect(fixture.titan).toHaveBeenCalledTimes(2);
});
