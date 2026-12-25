import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {loadServerGameData} from '@/lib/game-data-server';
import {GET as index} from '@/app/sitemap.xml/route';
import {GET as segment} from '@/app/sitemap/[section]/route';

vi.mock('@/lib/game-data-server',()=>({loadServerGameData:vi.fn()}));
const url='https://tof.example';
const valid=['/info/arts/?art=raid_background_taofazuozhan','/info/cosmetics/?type=enemies&outfit=enemy_raid_1',
  '/datamine/items/?mode=mmo&item=123','/datamine/bygone/?mode=mmo&floor=200','/datamine/oow/?mode=standard&s=4&floor=2&mob=abc'];
beforeEach(()=>{
  vi.stubEnv('NEXT_PUBLIC_SITE_URL',url);
  vi.mocked(loadServerGameData).mockResolvedValue({schemaVersion:1,paths:[...valid,...valid,
    '/unlisted-service/?id=secret','/tools/queue/','/tools/build/profiles/','//outside.invalid/info/arts/?art=id',
    '/info/arts/?art=x&q=private','/datamine/oow/?mode=mmo&floor=3','/info/arts/?art=x&art=y']});
});
afterEach(()=>{vi.unstubAllEnvs();vi.clearAllMocks();});

describe('sitemap index and XML endpoints',()=>{
  it('keeps advertised root and non-overlapping canonical public subsets',async()=>{
    const res=await index();
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/xml');
    const xml=await res.text();
    expect(xml).toContain('<sitemapindex');
    const names=[...xml.matchAll(/<loc>[^<]+\/sitemap\/([^<]+)<\/loc>/g)].map(match=>match[1]);
    expect(names).toEqual(['core.xml','info.xml','items.xml','datamine.xml']);
    const locs=[];
    for(const section of names){
      const response=await segment(new Request(url+'/sitemap/'+section),{params:Promise.resolve({section})});
      expect(response.status).toBe(200);
      const body=await response.text();
      expect(body).toContain('<urlset');
      expect(body).not.toContain('<lastmod>');
      expect(body).not.toMatch(/outside\.invalid|unlisted-service|secret|private|\/tools\/queue\/|\/tools\/build\/profiles\//);
      locs.push(...[...body.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match=>match[1].replaceAll('&amp;','&')));
    }
    expect(locs).toContain(url+'/');
    for(const path of valid)expect(locs).toContain(url+path);
    expect(new Set(locs).size).toBe(locs.length);
    expect(locs).not.toContain(url+'/datamine/oow/?mode=mmo&floor=3');
  });
  it('only lists core if the generated data is unavailable and rejects arbitrary files',async()=>{
    vi.mocked(loadServerGameData).mockResolvedValue(null);
    const text=await(await index()).text();
    expect(text).toContain('/sitemap/core.xml');
    expect(text).not.toContain('/sitemap/items.xml');
    expect((await segment(new Request(url+'/sitemap/unknown.xml'),{params:Promise.resolve({section:'unknown.xml'})})).status).toBe(404);
  });
});
