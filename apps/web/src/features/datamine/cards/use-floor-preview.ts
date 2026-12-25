'use client';
import {createContext,createElement,useCallback,useContext,useEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import type {Locale} from '@tof-hub/i18n';
import {gameAsset} from '@tof-hub/game-assets';
import {getWeaknessGameIcon} from '../bygone/bygone-domain';
import {useI18n} from '@/lib/i18n';
import {floorPreviewKey,floorPreviewMode,floorPreviewUrl,readFloorSeed,FLOOR_PREVIEW_TTL_MS,type FloorPreviewMode,type FloorPreviewSection,type FloorPreviewSeed,type FloorPreviews} from './floor-preview-contract';

type Projection=FloorPreviews[FloorPreviewSection];
type Cached<T=Projection>={value:T;receivedAt:number};
type SeedState={seed:FloorPreviewSeed;receivedAt:number};
const Seed=createContext<SeedState|null>(null);
const resolved=new Map<string,Cached>(),pending=new Map<string,Promise<Projection>>();
const MAX_ENTRIES=24;
function remember(key:string,value:Projection,receivedAt=Date.now()){
  const previous=resolved.get(key);if(previous&&previous.receivedAt>receivedAt)return;
  resolved.delete(key);resolved.set(key,{value,receivedAt});
  while(resolved.size>MAX_ENTRIES){const oldest=resolved.keys().next().value;if(oldest===undefined)break;resolved.delete(oldest);}
}
function read<K extends FloorPreviewSection>(locale:Locale,section:K,mode:FloorPreviewMode,seed:SeedState|null):Cached<FloorPreviews[K]>|undefined{
  const key=floorPreviewKey(locale,section,mode),cache=typeof window==='undefined'?undefined:resolved.get(key) as Cached<FloorPreviews[K]>|undefined;
  const initial=readFloorSeed(seed?.seed,locale,section,mode);
  return initial!==undefined&&seed&&(!cache||seed.receivedAt>cache.receivedAt)?{value:initial,receivedAt:seed.receivedAt}:cache;
}
function fetchPreview<K extends FloorPreviewSection>(locale:Locale,section:K,mode:FloorPreviewMode,seed:SeedState|null):Promise<FloorPreviews[K]>{
  const key=floorPreviewKey(locale,section,mode),cached=read(locale,section,mode,seed);
  if(cached&&Date.now()-cached.receivedAt<FLOOR_PREVIEW_TTL_MS){remember(key,cached.value,cached.receivedAt);return Promise.resolve(cached.value);}
  const existing=pending.get(key);if(existing)return existing as Promise<FloorPreviews[K]>;
  const startedAt=Date.now(),controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),16_000);
  const request=fetch(floorPreviewUrl(locale,section,mode),{signal:controller.signal}).then(async response=>{
    if(!response.ok)throw new Error(`Preview unavailable (${response.status})`);
    const data=await response.json() as FloorPreviews[K]|null;if(!data)throw new Error('Empty floor preview');
    remember(key,data,startedAt);return data;
  }).finally(()=>{clearTimeout(timer);if(pending.get(key)===request)pending.delete(key);});
  pending.set(key,request);return request;
}
export function FloorPreviewProvider({seed,children}:{seed?:FloorPreviewSeed|null;children:ReactNode}){
  const value=useMemo<SeedState|null>(()=>seed?{seed,receivedAt:Date.now()}:null,[seed]);
  useEffect(()=>{if(!value)return;const {seed,receivedAt}=value;
    if(seed.oowGacha)remember(floorPreviewKey(seed.locale,'oow','gacha'),seed.oowGacha,receivedAt);
    if(seed.oowMmo)remember(floorPreviewKey(seed.locale,'oow','mmo'),seed.oowMmo,receivedAt);
    if(seed.seq)remember(floorPreviewKey(seed.locale,'seq','gacha'),seed.seq,receivedAt);
  },[value]);
  return createElement(Seed.Provider,{value},children);
}
// Prime only artwork used by the default panel; optional assets never block selection indefinitely.
const warmedAssets=new Map<string,Promise<void>>();
function warmAsset(url:string){
  const existing=warmedAssets.get(url);if(existing)return existing;
  const request=new Promise<void>(resolve=>{const img=new Image();let done=false;const finish=()=>{if(done)return;done=true;clearTimeout(timer);img.onload=img.onerror=null;resolve();};const timer=setTimeout(finish,850);img.onload=finish;img.onerror=finish;img.src=url;if(img.complete)finish();});
  warmedAssets.set(url,request);while(warmedAssets.size>32){const first=warmedAssets.keys().next().value;if(first===undefined)break;warmedAssets.delete(first);}
  return request;
}
async function warmAssets(section:FloorPreviewSection,data:Projection){
  if(typeof window==='undefined')return;
  const urls:string[]=[];const add=(url:string|null|undefined)=>{if(url)urls.push(url);};
  if(section==='oow'){const row=data as FloorPreviews['oow'];row.waves[0]?.enemies.forEach(e=>add(e.artwork));Object.values(row.icons).forEach(icon=>add(icon?gameAsset(icon):null));}
  else if(section==='bygone'){const row=data as FloorPreviews['bygone'];row.floors.slice(-10).forEach(f=>f.weakness.forEach(w=>add(w.icon)));const floor=row.floors.at(-1);add(floor?.enemy?.art);floor?.lineup?.forEach(e=>add(e.art));}
  else{const rows=data as FloorPreviews['seq'];add(rows.at(-1)?.portrait);for(const element of ['Frost','Flame','Volt','Physical'])add(getWeaknessGameIcon(element));}
  const list=[...new Set(urls)];
  const queue=async()=>{for(let i=0;i<list.length;i+=3)await Promise.all(list.slice(i,i+3).map(warmAsset));};
  await Promise.race([queue(),new Promise(resolve=>setTimeout(resolve,950))]).catch(()=>{});
}
/** Shared deck scheduler warms only the requested panel's default projection. */
export async function prepareFloorPreview(locale:Locale,section:FloorPreviewSection,seed?:FloorPreviewSeed|null){
  const key=floorPreviewKey(locale,section,'gacha'),cached=resolved.get(key),initial=readFloorSeed(seed,locale,section,'gacha');
  if(cached){if(Date.now()-cached.receivedAt>=FLOOR_PREVIEW_TTL_MS)void fetchPreview(locale,section,'gacha',null).catch(()=>{});await warmAssets(section,cached.value);return cached.value;}
  if(initial){remember(key,initial);await warmAssets(section,initial);return initial;}
  const data=await fetchPreview(locale,section,'gacha',null);await warmAssets(section,data);return data;
}
function useAccess(){
  const {locale}=useI18n(),seed=useContext(Seed);
  const peek=useCallback(<K extends FloorPreviewSection>(section:K,mode:FloorPreviewMode)=>read(locale,section,mode,seed),[locale,seed]);
  const preload=useCallback(<K extends FloorPreviewSection>(section:K,mode:FloorPreviewMode)=>fetchPreview(locale,section,mode,seed),[locale,seed]);
  return {locale,peek,preload};
}
export function useFloorPreview<K extends FloorPreviewSection>(section:K,mode:FloorPreviewMode='gacha'){
  const {locale,peek,preload}=useAccess(),dataMode=floorPreviewMode(section,mode),key=floorPreviewKey(locale,section,dataMode);
  const cached=peek(section,dataMode);
  const [result,setResult]=useState<{key:string;failed:boolean;at:number}>();
  const [retry,setRetry]=useState(0);
  const previous=useRef<{mode:FloorPreviewMode;value:FloorPreviews[K]}|null>(null);
  if(cached)previous.current={mode:dataMode,value:cached.value};
  const data=cached?.value??(previous.current?.mode===dataMode?previous.current.value:undefined);
  useEffect(()=>{
    const entry=peek(section,dataMode);if(!retry&&entry&&Date.now()-entry.receivedAt<FLOOR_PREVIEW_TTL_MS)return;
    let live=true;void preload(section,dataMode).then(()=>{if(live)setResult({key,failed:false,at:Date.now()});},()=>{if(live)setResult({key,failed:true,at:Date.now()});});
    return()=>{live=false;};
  },[dataMode,key,peek,preload,section,retry]);
  return {data,loading:!cached&&result?.key!==key,failed:result?.key===key&&result.failed,retry:()=>{setResult(undefined);setRetry(n=>n+1);}};
}
/** A mode stays selected until its exact data exists. A slow or failed request never removes a useful preview. */
export function useFloorMode(section:'oow'|'bygone'){
  const {locale,peek,preload}=useAccess(),[mode,setMode]=useState<FloorPreviewMode>('gacha'),[pendingMode,setPending]=useState<FloorPreviewMode|null>(null),[failedMode,setFailed]=useState<FloorPreviewMode|null>(null);
  const token=useRef(0),localeRef=useRef(locale);localeRef.current=locale;
  useEffect(()=>{setPending(null);setFailed(null);return()=>{token.current++;};},[locale]);
  const warm=useCallback((next:FloorPreviewMode)=>{void preload(section,next).then(value=>warmAssets(section,value)).catch(()=>{});},[preload,section]);
  const select=useCallback((next:FloorPreviewMode)=>{
    const n=++token.current;setFailed(null);
    if(next===mode){setPending(null);return;}
    if(peek(section,next)){setMode(next);setPending(null);warm(next);return;}
    const requestLocale=locale;setPending(next);
    void preload(section,next).then(async value=>{await warmAssets(section,value);if(n===token.current&&localeRef.current===requestLocale){setMode(next);setPending(null);}}).catch(()=>{if(n===token.current&&localeRef.current===requestLocale){setPending(null);setFailed(next);}});
  },[locale,mode,peek,preload,section,warm]);
  return {mode,pendingMode,failedMode,warm,select};
}