// @vitest-environment node
import {mkdtemp, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {afterEach, expect, it, vi} from 'vitest';
import {loadServerVersionStatusSeed} from './server';
vi.mock('server-only',()=>({}));
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();});
it('reads the mounted runtime manifest without an HTTP request and sees an atomically replaced release',async()=>{
 const root=await mkdtemp(path.join(tmpdir(),'tof-version-seed-'));
 vi.stubEnv('GAME_DATA_ROOT',root);
 const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);
 const manifest={schemaVersion:1,gameVersion:'7.4.2',generatedAt:'2026-12-22T12:00:00Z',exporterVersion:'1',locales:['en'],assets:{png:false,webp:true},build:{builtAt:'2026-12-22T12:00:00Z',status:'ok'},snapshot:{version:'7.4.2',exportedAt:'2026-12-22T11:00:00Z',sources:[{client:'QA client',branch:'qa-branch'}]}};
 try {
  await writeFile(path.join(root,'release-manifest.json'),JSON.stringify(manifest));
  expect((await loadServerVersionStatusSeed()).datasetVersion).toBe('7.4.2');
  await writeFile(path.join(root,'release-manifest.json'),JSON.stringify({...manifest,snapshot:{...manifest.snapshot,version:'7.4.3'}}));
  expect((await loadServerVersionStatusSeed()).datasetVersion).toBe('7.4.3');
  await writeFile(path.join(root,'release-manifest.json'),'{broken');
  expect((await loadServerVersionStatusSeed()).datasetVersion).toBeNull();
  expect(fetcher).not.toHaveBeenCalled();
 } finally { await rm(root,{recursive:true,force:true}); }
});
