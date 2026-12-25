'use client';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Locale } from '@tof-hub/i18n';
import { gameAsset } from '@tof-hub/game-assets';
import { useI18n } from '@/lib/i18n';
import { resolveMediaUrl, FRAGMENT_BADGE_ICON } from '../items/items-domain';
import { encounterKey, encounterUrl, ENCOUNTER_PREVIEW_TTL_MS, ENCOUNTER_PREVIEW_LIMIT, type EncounterPreviewSeed, type EncounterSection, type EncounterPreviews } from './encounter-preview-contract';

type Projection=EncounterPreviews[EncounterSection];
type Entry={data?:Projection;pending?:Promise<Projection>;expires:number};
const entries=new Map<string,Entry>();
const sections=['fce','raids','items'] as const;
const context=createContext<EncounterPreviewSeed|null>(null);

function put(key:string,entry:Entry){
  entries.delete(key);entries.set(key,entry);
  for(const [id,value] of entries){if(entries.size<=ENCOUNTER_PREVIEW_LIMIT)break;if(!value.pending)entries.delete(id);}
  return entry;
}
function seedCache(seed:EncounterPreviewSeed|null|undefined){
  if(typeof window==='undefined'||!seed)return;
  for(const section of sections){const data=seed[section],key=encounterKey(seed.locale,section);const old=entries.get(key);if(data&&(!old||(!old.pending&&old.expires<=Date.now())))put(key,{data,expires:Date.now()+ENCOUNTER_PREVIEW_TTL_MS});}
}
export function EncounterPreviewProvider({seed,children}:{seed?:EncounterPreviewSeed|null;children:ReactNode}){
  const value=useMemo(()=>{seedCache(seed);return seed??null;},[seed]);
  return <context.Provider value={value}>{children}</context.Provider>;
}
function cached<K extends EncounterSection>(section:K,locale:Locale):EncounterPreviews[K]|undefined{
  return entries.get(encounterKey(locale,section))?.data as EncounterPreviews[K]|undefined;
}
function fetchPreview<K extends EncounterSection>(section:K,locale:Locale):Promise<EncounterPreviews[K]>{
  const key=encounterKey(locale,section),previous=entries.get(key);
  if(previous?.pending)return previous.pending as Promise<EncounterPreviews[K]>;
  if(previous?.data&&previous.expires>Date.now()){put(key,previous);return Promise.resolve(previous.data as EncounterPreviews[K]);}
  const entry:Entry={data:previous?.data,expires:0};
  const pending=fetch(encounterUrl(locale,section)).then(async response=>{
    if(!response.ok)throw Error('Missing encounter preview');
    const data=await response.json() as EncounterPreviews[K];
    entry.data=data;entry.expires=Date.now()+ENCOUNTER_PREVIEW_TTL_MS;entry.pending=undefined;put(key,entry);return data;
  }).catch(error=>{entry.pending=undefined;if(!entry.data)entries.delete(key);throw error;});
  entry.pending=pending;put(key,entry);
  return pending;
}

// Warm only visible-card assets. Browser cache holds bytes; this map retains no Image instances.
const warmed=new Map<string,Promise<void>>();
function warm(url:string){
  const existing=warmed.get(url);if(existing)return existing;
  const promise=new Promise<void>(resolve=>{
    const image=new Image();let done=false;
    const end=()=>{if(done)return;done=true;clearTimeout(timer);image.onload=image.onerror=null;resolve();};
    const timer=setTimeout(end,1000);image.onload=end;image.onerror=end;image.src=url;
    if(image.complete)end();
  });
  warmed.set(url,promise);while(warmed.size>48){const first=warmed.keys().next().value;if(first===undefined)break;warmed.delete(first);}
  return promise;
}
function assetUrls(section:EncounterSection,data:Projection):string[]{
  const urls:string[]=[];const add=(value:string|null|undefined,resolver:(url:string)=>string=(url)=>gameAsset(url))=>{if(value)urls.push(resolver(value));};
  if(section==='fce'){
    const value=data as EncounterPreviews['fce'];urls.push('/datamine/fce/assets/layer-2.webp');
    for(const mode of ['gacha','mmo'] as const){const boss=value[mode];add(boss?.displayWebpUrl||boss?.art);}
    add(value.icons?.hp);add(value.icons?.crit);
  }else if(section==='raids'){
    const value=data as EncounterPreviews['raids'];
    for(const mode of ['gacha','mmo'] as const){const row=value[mode];add(row?.art);row?.mechanics.forEach(m=>add(m.icon));}
    add(value.icons?.hp);add(value.icons?.crit);
  }else{
    const value=data as EncounterPreviews['items'];
    for(const mode of ['gacha','mmo'] as const){value[mode]?.examples.forEach(item=>{add(item.icon,resolveMediaUrl);if(item.shard)urls.push(FRAGMENT_BADGE_ICON);add(item.trade?.currency.icon,resolveMediaUrl);});}
  }
  return [...new Set(urls.filter(Boolean))];
}
export async function prefetchEncounterPreview(tabId:string,locale:Locale):Promise<unknown>{
  if(!sections.includes(tabId as EncounterSection))return;
  const section=tabId as EncounterSection,data=await fetchPreview(section,locale);
  if(typeof window!=='undefined'){
    const urls=assetUrls(section,data);
    // Two lightweight images at a time; user navigation never waits indefinitely for an optional image.
    const deadline=Date.now()+1500;
    for(let i=0;i<urls.length&&Date.now()<deadline;i+=2)await Promise.all(urls.slice(i,i+2).map(warm));
  }
  return data;
}
function fromSeed<K extends EncounterSection>(seed:EncounterPreviewSeed|null, locale:Locale, section:K):EncounterPreviews[K]|undefined {
  if(seed?.locale!==locale)return undefined;
  // The mapped seed uses exactly the same section-to-projection relationship.
  return (seed[section]??undefined) as EncounterPreviews[K]|undefined;
}
export function useEncounterPreview<K extends EncounterSection>(section:K){
  const {locale}=useI18n(),seed=useContext(context);
  const initial=fromSeed(seed,locale,section);
  const [state,setState]=useState<{data?:EncounterPreviews[K];failed?:boolean}>(()=>({data:(typeof window==='undefined'?undefined:cached(section,locale))??initial}));
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    let live=true;
    const ready=cached(section,locale)??initial;
    if(ready)setState({data:ready});else setState(previous=>({...previous,failed:false}));
    fetchPreview(section,locale).then(data=>{if(live)setState({data});},()=>{if(live)setState(previous=>({...previous,failed:true}));});
    return()=>{live=false;};
  },[section,locale,initial,retry]);
  // Retain last successful paint (both modes) during a locale refresh. A later source response controls the replacement.
  const data=state.data;
  return {data,failed:state.failed,isLoading:!data&&!state.failed,reload:()=>{const key=encounterKey(locale,section),entry=entries.get(key);if(entry&&!entry.pending)entry.expires=0;setRetry(value=>value+1);}};
}
