import type { Locale } from '@tof-hub/i18n';
import type { FceBossItem, FceViewProps } from '../fce/fce-types';
import type { BossDefenses } from '../raids/boss-stats';
import type { ItemRow } from '../items/items-types';

export type EncounterMode = 'gacha' | 'mmo';
export type EncounterStatIcons = FceViewProps['statIcons'];
export interface FceEncounterPreview {
  gacha: FceBossItem | null;
  mmo: FceBossItem | null;
  icons: EncounterStatIcons;
}
export interface RaidMechanicPreview {
  index: number;
  text: string;
  icon: string | null;
  action?: string;
  parameters: {label:string;value:number;seconds:boolean;declaredFirstChange:boolean}[];
}
export interface RaidEncounterRow {
  id: string;
  index: number | null;
  title: string;
  bossNames: string[];
  art?: string | null;
  floor?: string | null;
  level?: number | null;
  team?: {minPlayers:number|null;maxPlayers:number|null;roleCounts:Record<string,number|null>} | null;
  defenses?: BossDefenses | null;
  mechanics: RaidMechanicPreview[];
}
export interface RaidEncounterPreview {
  gacha: RaidEncounterRow | null;
  mmo: RaidEncounterRow | null;
  icons: EncounterStatIcons;
}
export type ItemEncounterRow = Pick<ItemRow,'id'|'name'|'original'|'icon'|'rarity'|'shard'|'trade'> & {description:string};
export interface ItemEncounterPreview {count:number;examples:ItemEncounterRow[]}
export type ItemEncounterCatalog = Record<EncounterMode,ItemEncounterPreview|null>;
export interface EncounterPreviews {fce:FceEncounterPreview;raids:RaidEncounterPreview;items:ItemEncounterCatalog}
export type EncounterSection = keyof EncounterPreviews;
export type EncounterPreviewSeed = {locale:Locale} & {[K in EncounterSection]:EncounterPreviews[K]|null};
export const ENCOUNTER_PREVIEW_TTL_MS=60_000;
export const ENCOUNTER_PREVIEW_LIMIT=24;
export function encounterKey(locale:Locale,section:EncounterSection){return `${locale}:${section}`;}
export function encounterUrl(locale:Locale,section:EncounterSection){return `/api/datamine/encounter-preview/${section}/?${new URLSearchParams({locale})}`;}
