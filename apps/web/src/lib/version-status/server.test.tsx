import React from 'react';
import {renderToString} from 'react-dom/server';
import {render, fireEvent, waitFor, cleanup} from '@testing-library/react';
import {afterEach, beforeEach, expect, it, vi} from 'vitest';
import {loadServerVersionStatusSeed} from './server';
import {VersionStatusProvider} from './provider';
import {SiteHeader} from '@/components/site-shell/site-header';
import {useVersionStatus} from './use-version-status';
import {_resetVersionStatusCache} from './loader';

const state = vi.hoisted(() => ({path:'/',locale:'en', manifest: null as unknown}));
vi.mock('server-only',()=>({}));
vi.mock('@/lib/game-data-server',()=>({loadServerReleaseManifest:async()=>state.manifest}));
vi.mock('next/navigation',()=>({usePathname:()=>state.path,useRouter:()=>({push:vi.fn()})}));
vi.mock('@/lib/i18n',()=>({useI18n:()=>({locale:state.locale,setLocale:vi.fn(),t:(key:string)=>key})}));

const manifest = {schemaVersion:1,gameVersion:'7.4.2',generatedAt:'2026-12-22T12:00:00Z',
  exporterVersion:'1', locales:['en','ru'],assets:{png:true,webp:true},build:{builtAt:'2026-12-22T12:00:00Z',status:'ok'},
  snapshot:{version:'7.4.2',exportedAt:'2026-12-22T11:00:00Z',sources:[{client:'QA client',branch:'qa-branch',clientRu:'QA RU'}]}};
const tracker = {schemaVersion:1,mode:'live',branches:[{id:'live-global',label:'Global',branch:'Global',sourceUrl:'https://example.com',
  version:'7.5.0',changedAt:null,checkedAt:null,attemptedAt:null,error:false,history:[]}]};
beforeEach(()=>{state.manifest=manifest;state.locale='en';state.path='/';_resetVersionStatusCache();});
afterEach(()=>{cleanup();vi.unstubAllGlobals();});
function OtherConsumer(){const {status}=useVersionStatus();return <output>{status.datasetVersion}</output>;}
it.each(['/','/info/','/tools/','/datamine/'])('renders release provenance on first HTML for %s without any fetch',async(path)=>{
  state.path=path;
  const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);
  const seed=await loadServerVersionStatusSeed();
  expect(JSON.parse(JSON.stringify(seed))).toEqual(seed);
  const html=renderToString(<VersionStatusProvider seed={seed}><SiteHeader /></VersionStatusProvider>);
  expect(html).toMatch(/data-datamine-field="version"[^>]*>7\.4\.2</);
  expect(html).toContain('22 Dec 2026');expect(html).toContain('QA client — qa-branch');
  expect(html).not.toContain('Loading...');expect(fetcher).not.toHaveBeenCalled();
});
it.each([null, {invalid:true}, {...manifest,snapshot:{...manifest.snapshot,version:"not a version"}}])('renders unavailable, not a fabricated version, when manifest is %j',async(value)=>{
  state.manifest=value;
  const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);
  const seed=await loadServerVersionStatusSeed();
  const html=renderToString(<VersionStatusProvider seed={seed}><SiteHeader /></VersionStatusProvider>);
  expect(html).toContain('Version unavailable');expect(html).not.toContain('Loading...');expect(fetcher).not.toHaveBeenCalled();
});
it('preserves snapshot and localized details while one comparison runs and shows update notice only on valid live version',async()=>{
  let resolve!:(value:Response)=>void;const pending=new Promise<Response>(r=>{resolve=r});
  const fetcher=vi.fn(()=>pending);vi.stubGlobal('fetch',fetcher);
  const seed=await loadServerVersionStatusSeed();
  const {container,rerender}=render(<VersionStatusProvider seed={seed}><SiteHeader/><OtherConsumer/></VersionStatusProvider>);
  const badge=container.querySelector('[data-datamine-field="version"]');
  expect(badge?.textContent).toBe('7.4.2');
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(fetcher.mock.calls[0]).toEqual(expect.arrayContaining(['/api/v1/version-status/tracker']));
  resolve(Response.json(tracker));await waitFor(()=>expect(container.textContent).toContain('UPDATE AVAILABLE'));
  expect(badge?.textContent).toBe('7.4.2');
  const trigger=badge?.parentElement as HTMLElement;
  fireEvent.click(trigger); expect(trigger.getAttribute('aria-expanded')).toBe('true');
  fireEvent.keyDown(document,{key:'Escape'});expect(trigger.getAttribute('aria-expanded')).toBe('false');
  state.locale='ru';state.path='/tools/';
  rerender(<VersionStatusProvider seed={seed}><SiteHeader/><OtherConsumer/></VersionStatusProvider>);
  expect(container.textContent).toContain('Снимок данных');
  expect(container.textContent).toContain('QA RU — qa-branch');
  expect(fetcher).toHaveBeenCalledTimes(1);
});
it.each([new Response(null,{status:503}), Response.json({...tracker,mode:'archive'}), Response.json({...tracker,branches:tracker.branches.map(b=>({...b,error:true}))})])('does not show an archived or failed live comparison as current',async(resp)=>{
  const fetcher=vi.fn(async()=>resp);vi.stubGlobal('fetch',fetcher);
  const {container}=render(<VersionStatusProvider seed={await loadServerVersionStatusSeed()}><SiteHeader/></VersionStatusProvider>);
  await waitFor(()=>expect(fetcher).toHaveBeenCalledTimes(1));
  expect(container.querySelector('[data-datamine-field="version"]')?.textContent).toBe('7.4.2');
  expect(container.querySelector('[data-version-status-state]')?.getAttribute('data-version-status-state')).toBe('unavailable');
  expect(container.textContent).not.toContain('UPDATE AVAILABLE');
});
