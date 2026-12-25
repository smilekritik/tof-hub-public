import type { Locale } from '@tof-hub/i18n';
import type { CombatStatIcons } from '../components/enemy-combat-details';
import type { HubOowSeason } from '@/lib/hub-summary';
import type { OowFloorDifficulty } from '../oow/oow-types';
import type { FloorBuffCard } from '../oow/oow-floor-presentation';

export type FloorPreviewMode = 'gacha' | 'mmo';
export type OowPreviewEnemy = {
  key: string; name: string; artwork: string|null; nameColor: string|null;
  kind: 'boss'|'elite'|'normal'; count: number; level: number; hp: number; combinedHp: number;
  effectiveHp: number; atk: number; def: number; critResist: number|null;
  badges: {tone:'atk'|'armor'|'crit';text:string}[];
};
export type OowPreviewData = {
  season: Pick<HubOowSeason,'season'|'displayNumber'|'startDate'|'endDate'>;
  floor: {floor:number;unlockDay:number;mobCount:number;totalHp:number;maxHp:number;resistPercent:number;effectiveHp:number;maxMobEffectiveHp:number;difficultySchedule?:OowFloorDifficulty};
  waves: {wave:number;enemies:OowPreviewEnemy[]}[];
  effects: FloorBuffCard[];
  icons: CombatStatIcons;
};
export type BygonePreviewFloor={key:number;value:number;growth:number|null;weakness:{name:string;icon:string|null}[];
  enemy?:{name:string;art:string|null;reference:boolean};level?:number|null;boss?:boolean;
  lineup?:{name:string;art:string|null;kind:'boss'|'elite'|'normal';count:number;hp:number|null}[]};
export type BygonePreviewData={seasonId?:string;floors:BygonePreviewFloor[]};
export type SeqPreviewRoom={stage:number;name:string;maxHealth:number;effectiveHp:number;atk:number|null;def:number|null;critResist:number;portrait:string|null;isMechanicsAdjusted:boolean;powercreep:number};
export type FloorPreviews={oow:OowPreviewData;bygone:BygonePreviewData;seq:SeqPreviewRoom[]};
export type FloorPreviewSection=keyof FloorPreviews;
export const FLOOR_PREVIEW_TTL_MS=60_000;
export function floorPreviewMode(section:FloorPreviewSection,mode:FloorPreviewMode):FloorPreviewMode{return section==='seq'?'gacha':mode;}
export function floorPreviewKey(locale:Locale,section:FloorPreviewSection,mode:FloorPreviewMode){return `${locale}:${section}:${floorPreviewMode(section,mode)}`;}
export function floorPreviewUrl(locale:Locale,section:FloorPreviewSection,mode:FloorPreviewMode){return `/api/datamine/floor-preview/${section}/?${new URLSearchParams({locale,server:floorPreviewMode(section,mode)})}`;}
export type FloorPreviewSeed={locale:Locale;oowGacha:OowPreviewData|null;oowMmo:OowPreviewData|null;seq:SeqPreviewRoom[]|null};
export function readFloorSeed<K extends FloorPreviewSection>(seed:FloorPreviewSeed|null|undefined,locale:Locale,section:K,mode:FloorPreviewMode):FloorPreviews[K]|undefined{
  if(seed?.locale!==locale)return undefined;
  const value=section==='oow'?(mode==='gacha'?seed.oowGacha:seed.oowMmo):section==='seq'?seed.seq:null;
  return value==null?undefined:value as FloorPreviews[K];
}