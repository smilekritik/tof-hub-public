// @vitest-environment node
import {afterEach, expect, it, vi} from 'vitest';
import {loadHubRankingPreview} from './ranking-preview.server';
vi.mock('server-only', () => ({}));
afterEach(() => {vi.unstubAllGlobals();vi.unstubAllEnvs();});
it('reads the routed preview on compute hosts even when the local API is configured', async () => {
  vi.stubEnv('API_INTERNAL_URL','http://fixture/api/v1/');
  vi.stubEnv('RANKING_COMPUTE_ROLE','compute');
  vi.stubEnv('SITE_URL','https://hub.example/');
  const data = {tracks:['all'],boards:{all:{rows:[],total:0}}};
  const fetch = vi.fn().mockResolvedValue({ok:true,json:async()=>data});
  vi.stubGlobal('fetch',fetch);
  expect(await loadHubRankingPreview()).toEqual(data);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch).toHaveBeenCalledWith('https://hub.example/api/v1/ranking/hub-preview',expect.objectContaining({cache:'no-store'}));
});
it('uses the configured internal endpoint and validates an actual compact response', async () => {
  vi.stubEnv('API_INTERNAL_URL','http://fixture/api/v1/');
  const data = {tracks:['all'],boards:{all:{rows:[],total:0}}};
  const fetch=vi.fn().mockResolvedValue({ok:true,json:async()=>data});vi.stubGlobal('fetch',fetch);
  expect(await loadHubRankingPreview()).toEqual(data);
  expect(fetch).toHaveBeenCalledWith('http://fixture/api/v1/ranking/hub-preview',expect.objectContaining({cache:'no-store',signal:expect.any(AbortSignal)}));
  fetch.mockResolvedValue({ok:true,json:async()=>({entries:[]})});expect(await loadHubRankingPreview()).toBeNull();
});
it('accepts a verified compact snapshot during a brief reserve refresh instead of giving up at 1.5 seconds', async () => {
  const data={tracks:['all'],boards:{all:{rows:[],total:1,updating:true,snapshotAt:'2026-12-20T01:00:00.000Z'}}};
  const fetch=vi.fn((_url,options)=>new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>resolve({ok:true,json:async()=>data}),1700);
    options.signal.addEventListener('abort',()=>{clearTimeout(timer);reject(options.signal.reason);},{once:true});
  }));
  vi.stubGlobal('fetch',fetch);
  expect(await loadHubRankingPreview()).toEqual(data);
});
it('returns null on unavailable or timed-out data instead of blocking the hub', async () => {
  const fetch=vi.fn().mockRejectedValueOnce(new Error('offline')).mockImplementationOnce((_url,options) => new Promise((_resolve,reject)=>options.signal.addEventListener('abort',()=>reject(options.signal.reason),{once:true})));
  vi.stubGlobal('fetch',fetch);expect(await loadHubRankingPreview()).toBeNull();
  const started=Date.now();expect(await loadHubRankingPreview()).toBeNull();expect(Date.now()-started).toBeLessThan(3500);
});
