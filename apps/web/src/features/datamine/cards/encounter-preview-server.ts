import 'server-only';
import {dataminePreviewServerKey,forgetPreviousPreviewRevision} from './preview-revision-server';
import { localizedUi, type Locale } from '@tof-hub/i18n';
import { loadServerGameData } from '@/lib/game-data-server';
import { loadHubSummary } from '@/lib/hub-summary/server';
import { itemQualityToRarity } from '@tof-hub/game-domain';
import type { ItemRow } from '../items/items-types';
import { getDefaultBossSlug } from '../fce/fce-data';
import type { FceBossItem, FceMode, FceViewProps } from '../fce/fce-types';
import type { HandbookTeamRaidData, HandbookMmoRaidData } from '../contracts/handbook';
import { challengeDefenses, challengeRaidVariant } from '../raids/boss-stats';
import { withoutRaidDifficulty } from '../raids/raid-title';
import { normalizeItemRows } from '../items/items-domain';
import { encounterKey, ENCOUNTER_PREVIEW_TTL_MS, ENCOUNTER_PREVIEW_LIMIT, type EncounterMode, type EncounterPreviews, type EncounterSection, type EncounterPreviewSeed, type EncounterStatIcons, type FceEncounterPreview, type RaidEncounterPreview, type ItemEncounterCatalog, type ItemEncounterPreview, type ItemEncounterRow } from './encounter-preview-contract';

const read = <T>(namespace:string,name:string) => loadServerGameData<T|null>(namespace,name,{throwOnNotFound:false});
async function statIcons(locale:Locale):Promise<EncounterStatIcons> {
  const data = await read<{statIcons?:EncounterStatIcons}>(locale,'oow');
  return data?.statIcons && {hp:data.statIcons.hp,crit:data.statIcons.crit};
}
async function fce(locale:Locale):Promise<FceEncounterPreview|null> {
  const cards = await read<NonNullable<FceViewProps['initialCards']>>('','fce-cards');
  if(!cards)return null;
  function pick(mode:FceMode):FceBossItem|null {
    const rows=cards![mode];
    const slug=rows?.length?getDefaultBossSlug(mode,rows):null;
    const boss=rows?.find(row=>row.slug===slug);
    if(!boss)return null;
    // All geometry remains native. Keep only the requested localization plus the English fallback.
    const own=boss.l10n?.[locale];
    return {...boss,l10n:own?{[locale]:own}:undefined,ru_mechanics:locale==='ru'?boss.ru_mechanics:undefined};
  }
  return {gacha:pick('standard'),mmo:pick('mmo'),icons:await statIcons(locale)};
}
async function raids(locale:Locale):Promise<RaidEncounterPreview|null> {
  // Only latest native encounter in each mode. Data records and reward arrays never reach the hub browser.
  const original=await read<HandbookTeamRaidData>('handbook','team-raids');
  const raid=original?.raids.filter(r=>r.variants.some(v=>v.id.endsWith('_D_II'))).sort((a,b)=>a.index-b.index).at(-1);
  const variant=challengeRaidVariant(raid);
  const gacha=raid&&variant?{
    id:raid.id,index:raid.index,title:withoutRaidDifficulty(localizedUi(variant.name,locale)||variant.id),
    bossNames:variant.bossIds.map(id=>localizedUi(raid.bosses.find(b=>b.id===id)?.name,locale)||id),
    art:variant.artwork?.title||variant.artwork?.thumbnail,defenses:challengeDefenses(raid,variant.bossIds),
    mechanics:variant.mechanics.map(m=>{
      const step=variant.tactics?.steps.find(x=>x.key===m.key);
      return {index:m.index,text:localizedUi(m.text,locale)||'',icon:m.icon,action:localizedUi(step?.action,locale)||undefined,parameters:step?.parameters.map(p=>({label:localizedUi(p.label,locale)||p.label.en||'',value:p.value,seconds:p.seconds,declaredFirstChange:p.label.en==='First change'}))??[]};
    }),
  }:null;
  const mmoData=await read<HandbookMmoRaidData>('handbook','mmo-raids');
  const floorNumber=(value:string|null)=>Number(/_(\d+)$/.exec(value??'')?.[1]??-1);
  // Stage numbers repeat in each floor group. Rank the normalized client floor first.
  const stage=mmoData?.stages.filter(x=>x.difficultyEnum?.endsWith('Multi2')).sort((a,b)=>floorNumber(a.floorEnum)-floorNumber(b.floorEnum)||(a.stageNumber??-1)-(b.stageNumber??-1)||a.id.localeCompare(b.id,'en',{numeric:true})).at(-1);
  const levels=stage?.requiredLevel?.regionalOverrides.filter(x=>x.serverMode==='MMOServer');
  const mmo=stage?{
    id:stage.id,index:stage.stageNumber,title:withoutRaidDifficulty(localizedUi(stage.name,locale)||stage.id),
    bossNames:stage.bosses.map(x=>localizedUi(x.name,locale)||x.id),art:stage.stageImages.title||stage.stageImages.small,
    floor:stage.floorEnum,level:(levels?.find(x=>x.region==='Region_Oversea')??levels?.[0])?.range?.lower,team:stage.team,
    mechanics:stage.mechanics.map(m=>({index:m.index,text:localizedUi(m.text,locale)||'',icon:m.icon,parameters:[]})),
  }:null;
  return gacha||mmo?{gacha,mmo,icons:await statIcons(locale)}:null;
}
// Four diverse, real examples, selected from the current generated catalog rather than pinned item IDs.
// Gacha: use the pipeline's most recent available character weapon trial sample, then a shard, food and an SR item.
// MMO: demonstrate listable high-rarity, shard, ordinary/food and prohibited listings using native trade flags.
async function itemMode(locale:Locale,mode:EncounterMode):Promise<ItemEncounterPreview|null> {
  const payload=await read<Record<string,unknown>>(locale,mode==='mmo'?'items-mmo':'items');
  if(!payload)return null;
  const summary=mode==='gacha'?await loadHubSummary():null;
  const weaponRanks=new Map((summary?.datamine.items.sample??[]).map((row,index)=>[row.id,100-index]));
  const rows=Array.isArray(payload.items)?payload.items.map((row,i)=>[String(row.num??i+1),row] as const):Object.entries(payload);
  type Candidate={key:string;row:Record<string,unknown>;score:number};
  const slots:Array<Candidate|undefined>=new Array(4),fallback:Candidate[]=[];
  function pick(slot:number,candidate:Candidate,score:number){if(!slots[slot]||score>=slots[slot]!.score)slots[slot]={...candidate,score};}
  let count=0;
  for(const [key,value] of rows){
    if(!value||typeof value!=='object'||!('id' in value))continue;
    count++;
    const row=value as Record<string,unknown>,id=String(row.id),icon=String(row.icon??'');
    if(!icon||(!row.rename&&(!row.name||row.name===id)))continue;
    const candidate={key,row,score:0},rarity=itemQualityToRarity(String(row.quality??''));
    const trade=row.trade as ItemRow['trade'];
    const shard=(row.shard??trade?.shard)===true,ssr=rarity==='SSR';
    const food=/cooking/i.test(id)||/\/(?:caiyao|food|cooking)\//i.test(icon);
    fallback.push(candidate);if(fallback.length>8)fallback.shift();
    if(mode==='gacha'){
      const rank=weaponRanks.get(id);if(rank!==undefined)pick(0,candidate,rank);else if(/\/weapon\//i.test(icon)&&!shard)pick(0,candidate,ssr?2:1);
      if(shard)pick(1,candidate,ssr?2:1);
      if(food&&!shard)pick(2,candidate,ssr?2:1);
      if(rarity==='SR'&&!shard)pick(3,candidate,/chip/i.test(id)?2:1);
    }else{
      const fashion=/fashion/i.test(trade?.section??'');
      if(trade?.canList===true&&!shard){
        pick(0,candidate,(ssr?2:0)+(fashion?1:0));
        pick(2,candidate,(food?2:0)+(rarity==='N'?1:0));
      }
      if(trade?.canList===true&&shard)pick(1,candidate,ssr?2:1);
      if(trade?.canList===false&&!shard)pick(3,candidate,(ssr?2:0)+(fashion?1:0));
    }
  }
  const picked:ItemEncounterRow[]=[],seen=new Set<string>();
  for(const candidate of [...slots,...fallback.reverse()]){
    if(!candidate||picked.length>=4||seen.has(String(candidate.row.id)))continue;
    const [item]=normalizeItemRows({[candidate.key]:candidate.row});
    if(!item)continue;
    seen.add(item.id);
    picked.push({id:item.id,name:item.rename||item.name||item.id,original:item.original,icon:item.icon,rarity:item.rarity,shard:item.shard,trade:item.trade,description:locale==='ru'?item.description_ru||item.description_en:item.description_en});
  }
  return {count,examples:picked};
}
async function items(locale:Locale):Promise<ItemEncounterCatalog|null>{
  const gacha=await itemMode(locale,'gacha'),mmo=await itemMode(locale,'mmo');
  return gacha||mmo?{gacha,mmo}:null;
}
type Entry={promise:Promise<EncounterPreviews[EncounterSection]|null>;expires:number};
const compact=new Map<string,Entry>();
function build(section:EncounterSection,locale:Locale){return section==='fce'?fce(locale):section==='raids'?raids(locale):items(locale);}
export function loadEncounterPreview<K extends EncounterSection>(section:K,locale:Locale):Promise<EncounterPreviews[K]|null>{
  const publicKey=encounterKey(locale,section),key=dataminePreviewServerKey(publicKey),now=Date.now();
  forgetPreviousPreviewRevision(compact,key,publicKey);
  const old=compact.get(key);
  if(old&&old.expires>now){compact.delete(key);compact.set(key,old);return old.promise as Promise<EncounterPreviews[K]|null>;}
  compact.delete(key);
  // Reap old resolved projections, keeping pending work deduplicated.
  for(const [id,e] of compact)if(e.expires<=now)compact.delete(id);
  for(const [id,e] of compact){if(compact.size<ENCOUNTER_PREVIEW_LIMIT)break;if(e.expires!==Infinity)compact.delete(id);}
  const entry:Entry={expires:Infinity,promise:Promise.resolve(null)};
  entry.promise=build(section,locale).then(data=>{if(data)entry.expires=Date.now()+ENCOUNTER_PREVIEW_TTL_MS;else if(compact.get(key)===entry)compact.delete(key);return data;},error=>{if(compact.get(key)===entry)compact.delete(key);throw error;});
  compact.set(key,entry);
  return entry.promise as Promise<EncounterPreviews[K]|null>;
}
export async function loadEncounterPreviewSeed(locale:Locale):Promise<EncounterPreviewSeed>{
  // Sequential cold reads: avoid three large source parses at once. Only the small results are cached/shipped.
  const fce=await loadEncounterPreview('fce',locale).catch(()=>null);
  const raids=await loadEncounterPreview('raids',locale).catch(()=>null);
  const items=await loadEncounterPreview('items',locale).catch(()=>null);
  return {locale,fce,raids,items};
}
