import 'server-only';
import {dataminePreviewServerKey,forgetPreviousPreviewRevision} from './preview-revision-server';
import {gameAsset} from '@tof-hub/game-assets';
import {localized,localizedUi,type Locale} from '@tof-hub/i18n';
import type {BygoneDataset,SeqCacheDataset,OowCurrentSummaryDataset} from '@tof-hub/contracts';
import {loadServerGameData} from '@/lib/game-data-server';
import {mergeBygoneData} from '../bygone/bygone-data';
import {getFloorPowercreep,getWeaknessGameIcon} from '../bygone/bygone-domain';
import {mmoBygoneLineup,mmoBygoneMaxEnemyHp,mmoBygoneRounds,mmoBygoneValue} from '../bygone/mmo-bygone-domain';
import {mergeSeqData} from '../seq/seq-data';
import {getBuffsDictionary,getSeasonsList} from '../oow/oow-data';
import {getEnemyPresentation} from '../oow/oow-domain';
import {buildFloorBuffCards,buildWaveGroups,enemyKindClass,getEnemyStatBadges} from '../oow/oow-floor-presentation';
import {OOW_COPY} from '../oow/oow-copy';
import type {OowSeasonFloor} from '../oow/oow-types';
import type {FceViewProps} from '../fce/fce-types';
import type {HandbookMmoBygoneData,HandbookMmoBygoneMedia} from '../contracts/handbook';
import {floorPreviewKey,floorPreviewMode,FLOOR_PREVIEW_TTL_MS,type FloorPreviewMode,type FloorPreviewSection,type FloorPreviews,type FloorPreviewSeed,type OowPreviewData,type BygonePreviewData,type SeqPreviewRoom} from './floor-preview-contract';

// Read and normalize the native data on the server. Nothing from a full source table travels in these projections.
async function oowPreview(locale:Locale,mode:FloorPreviewMode):Promise<OowPreviewData|null>{
  const today=new Date().toISOString().slice(0,10),base=mode==='gacha'?'standard':'mmo',prefix=mode==='gacha'?'s':'mmo_s';
  const oow=await loadServerGameData<OowCurrentSummaryDataset|null>(locale,'oow',{throwOnNotFound:false});
  // Use the full native season summary, including currentSeason, rather than the six-card hub list.
  const seasons=getSeasonsList(oow,base);
  const selected=seasons.filter(s=>s.startDate<=today&&today<=s.endDate).at(-1)??seasons.at(-1);
  if(!selected)return null;
  const season={season:selected.season,startDate:selected.startDate,endDate:selected.endDate,displayNumber:mode==='mmo'?seasons.indexOf(selected)+1:selected.season};
  const [seasonData,fce]=await Promise.all([
    loadServerGameData<{floors:OowSeasonFloor[]}|null>(locale,`oow/seasons/${prefix}${String(season.season).padStart(2,'0')}`,{throwOnNotFound:false}),
    loadServerGameData<FceViewProps['initialCards']>('', 'fce-cards', {throwOnNotFound:false}),
  ]);
  const floor=seasonData?.floors?.reduce<OowSeasonFloor|undefined>((latest,current)=>Number.isFinite(current.floor)&&(!latest||current.floor>latest.floor)?current:latest,undefined);
  if(!floor||!Array.isArray(floor.enemies))return null;
  const labels=localized(OOW_COPY,locale),fceIndex={mode:base,bosses:fce?.[base]??[]};
  const waves=buildWaveGroups(floor.enemies).map(w=>({wave:w.wave,enemies:w.enemies.map(enemy=>{
    const p=getEnemyPresentation(enemy,fceIndex);const crit=Number(enemy.stats?.FinalCritDef??enemy.stats?.CritDef);
    return {key:enemy.key,name:locale==='ru'?p.nameRu:p.nameEn,artwork:p.avatar?gameAsset(p.avatar):null,nameColor:p.color,
      kind:enemyKindClass(enemy),count:enemy.count,level:enemy.level,hp:enemy.hp,combinedHp:enemy.combinedHp,effectiveHp:enemy.effectiveHp,
      atk:enemy.atk,def:enemy.def,critResist:Number.isFinite(crit)?crit:null,badges:getEnemyStatBadges(enemy,labels.defenseShieldPrefix,labels.defenseCritResPrefix,locale)};
  })}));
  const {unlockDay,mobCount,totalHp,maxHp,resistPercent,effectiveHp,maxMobEffectiveHp,difficultySchedule}=floor;
  const schedule=difficultySchedule?{unlockDay:difficultySchedule.unlockDay,finalPct:difficultySchedule.finalPct,daysToMin:difficultySchedule.daysToMin,
    steps:difficultySchedule.steps?.map(({startDay,endDay,durationDays,pct,multiplier})=>({startDay,endDay,durationDays,pct,multiplier}))}:undefined;
  return {season,floor:{floor:floor.floor,unlockDay,mobCount,totalHp,maxHp,resistPercent,effectiveHp,maxMobEffectiveHp,difficultySchedule:schedule},waves,icons:oow?.statIcons??{},effects:buildFloorBuffCards(floor,getBuffsDictionary(oow?.buffs),locale==='ru',labels)};
}
async function bygonePreview(locale:Locale,mode:FloorPreviewMode):Promise<BygonePreviewData|null>{
  if(mode==='gacha'){
    const data=await loadServerGameData<BygoneDataset|null>(locale,'bygone',{throwOnNotFound:false});if(!data?.floors.length)return null;
    const floors=mergeBygoneData(data).filter(f=>!f.is_duplicate).sort((a,b)=>a.floor-b.floor);
    if(!floors.length)return null;
    return {floors:floors.map(f=>{
      const primary=f.floor<=500?f.primary_enemy:null;
      const name=primary?(locale==='ru'?primary.name_ru:primary.name_en):'';
      return {key:f.floor,value:f.hp_buff_stacks,growth:getFloorPowercreep(floors,f)?.percent??null,
        weakness:f.weakness.map(w=>({name:(locale==='ru'?w.name_ru||w.element_name_ru:w.name_en||w.element_name_en)||w.element,icon:getWeaknessGameIcon(w.element)??(w.icon?gameAsset(w.icon):null)})),
        ...(primary&&name?{enemy:{name,art:primary.imageThumb||primary.image?gameAsset((primary.imageThumb||primary.image)!):null,reference:f.enemySource==='historical'}}:{})};
    })};
  }
  const [data,media]=await Promise.all([loadServerGameData<HandbookMmoBygoneData|null>('handbook','mmo-bygone',{throwOnNotFound:false}),loadServerGameData<HandbookMmoBygoneMedia|null>('handbook','mmo-bygone-media',{throwOnNotFound:false})]);
  const season=data?.rounds.at(-1);if(!season)return null;
  const rounds=mmoBygoneRounds(season,media?.identities);
  return {seasonId:season.id,floors:rounds.flatMap((r,i)=>{
    const hp=mmoBygoneMaxEnemyHp(r).hp;if(hp==null)return [];
    return [{key:r.index,value:hp,growth:mmoBygoneValue(r,'powercreep',rounds[i-1]),weakness:[],level:r.monsterLevelCurveValue,boss:r.isBossRound,
      lineup:mmoBygoneLineup(r).map(e=>{const pic=e.classPath?media?.portraits[e.classPath]:null;return {name:localizedUi(e.name,locale)||e.classPath||'',art:pic?gameAsset(pic.thumbnail||pic.full):null,kind:e.type?.endsWith('_BOSS')?'boss' as const:e.type?.endsWith('_ELITE')?'elite' as const:'normal' as const,count:e.count,hp:e.hp??null};})}];
  })};
}
async function seqPreview(locale:Locale):Promise<SeqPreviewRoom[]|null>{
  const data=await loadServerGameData<SeqCacheDataset|null>(locale,'seq',{throwOnNotFound:false});if(!data?.stages.length)return null;
  return mergeSeqData({...data,stages:[...data.stages].sort((a,b)=>a.stage-b.stage)}).map(({stage,enemyNameRu,enemyNameEn,codename,maxHealth,effectiveHp,atk,def,critResist,portrait,isMechanicsAdjusted,powercreep})=>({stage,name:(locale==='ru'?enemyNameRu:enemyNameEn)||codename,maxHealth,effectiveHp,atk,def,critResist,portrait,isMechanicsAdjusted,powercreep}));
}

type Projection=FloorPreviews[FloorPreviewSection];
type Entry={promise:Promise<Projection|null>;expiresAt:number};
const entries=new Map<string,Entry>();
const MAX_ENTRIES=30;
function prune(){for(const [id,value] of entries){if(entries.size<=MAX_ENTRIES)break;if(value.expiresAt!==Infinity)entries.delete(id);}}
function build(section:FloorPreviewSection,locale:Locale,mode:FloorPreviewMode):Promise<Projection|null>{
  if(section==='oow')return oowPreview(locale,mode);
  if(section==='bygone')return bygonePreview(locale,mode);
  return seqPreview(locale);
}
export function loadFloorPreview<K extends FloorPreviewSection>(section:K,locale:Locale,mode:FloorPreviewMode='gacha'):Promise<FloorPreviews[K]|null>{
  const now=Date.now(),publicKey=floorPreviewKey(locale,section,mode),key=dataminePreviewServerKey(publicKey);
  forgetPreviousPreviewRevision(entries,key,publicKey);
  for(const [id,value] of entries)if(value.expiresAt<=now)entries.delete(id);
  const cached=entries.get(key);if(cached){entries.delete(key);entries.set(key,cached);return cached.promise as Promise<FloorPreviews[K]|null>;}
  const entry:Entry={expiresAt:Infinity,promise:Promise.resolve(null)};
  entry.promise=build(section,locale,floorPreviewMode(section,mode)).then(value=>{if(value)entry.expiresAt=Date.now()+FLOOR_PREVIEW_TTL_MS;else if(entries.get(key)===entry)entries.delete(key);prune();return value;},error=>{if(entries.get(key)===entry)entries.delete(key);throw error;});
  entries.set(key,entry);
  // Pending requests remain deduplicated; only resolved entries can be evicted early.
  prune();
  return entry.promise as Promise<FloorPreviews[K]|null>;
}
export async function loadFloorPreviewSeed(locale:Locale):Promise<FloorPreviewSeed>{
  const [oowGacha,oowMmo,seq]=await Promise.all([loadFloorPreview('oow',locale).catch(()=>null),loadFloorPreview('oow',locale,'mmo').catch(()=>null),loadFloorPreview('seq',locale).catch(()=>null)]);
  return {locale,oowGacha,oowMmo,seq};
}
