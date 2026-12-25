// @vitest-environment node
import {afterEach, expect, it, vi} from 'vitest';
import {loadVersionTrackerSeed} from './version-tracker.server';
vi.mock('server-only',()=>({}));
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();});
it('accepts only live observations from the internal monitor, preserving their timestamps',async()=>{
  vi.stubEnv('API_INTERNAL_URL','http://fixture/api/v1/');const data={schemaVersion:1,mode:'live',branches:[]};
  const fetch=vi.fn().mockResolvedValueOnce({ok:true,json:async()=>data}).mockResolvedValueOnce({ok:true,json:async()=>({...data,mode:'archive'})});vi.stubGlobal('fetch',fetch);
  const result=await loadVersionTrackerSeed();expect(result?.data).toEqual(data);expect(result?.capturedAt).toBeGreaterThan(0);
  expect(fetch).toHaveBeenCalledWith('http://fixture/api/v1/version-status/tracker',expect.objectContaining({cache:'no-store',signal:expect.any(AbortSignal)}));
  expect(await loadVersionTrackerSeed()).toBeNull();
});
it('bounds the server load even if the internal monitor hangs',async()=>{
  const fetch=vi.fn((_url,options)=>new Promise((_resolve,reject)=>options.signal.addEventListener('abort',()=>reject(options.signal.reason),{once:true})));vi.stubGlobal('fetch',fetch);
  const start=Date.now();expect(await loadVersionTrackerSeed()).toBeNull();expect(Date.now()-start).toBeLessThan(2200);
});
