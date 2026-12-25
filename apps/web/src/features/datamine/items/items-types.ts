import type { DatamineItemsDataset, ItemTradeData, ItemTradeReference, TradeSection } from '@tof-hub/contracts';
import type { Rarity } from '@tof-hub/game-domain';

export type ItemsMode = 'gacha' | 'mmo';
export type ItemsFilter = 'all' | 'renamed' | 'tradeable' | 'unlistable';
export interface ItemsTradeFilter {
  section: string;
  type: number | null;
}

export function resolveItemsTradeFilter(mode: ItemsMode, section?: string | null, type?: string | null): ItemsTradeFilter {
  if (mode !== 'mmo' || !section) return {section: '', type: null};
  const index = type && /^\d+$/.test(type) ? Number(type) : null;
  return {section, type: index !== null && Number.isSafeInteger(index) ? index : null};
}

export function resolveItemsFilter(mode: ItemsMode, value?: string | null): ItemsFilter {
  if (value === 'renamed') return value;
  if (mode === 'mmo' && (value === 'tradeable' || value === 'unlistable')) return value;
  return 'all';
}
export type ItemsSortColumn = 'num' | 'icon' | 'id' | 'name' | 'description' | 'original' | 'rename' | 'trade';
export type ItemsSortDirection = 'ascending' | 'descending';

export interface ItemRow {
  key: string;
  num: number | string;
  id: string;
  name: string;
  original: string;
  rename: string;
  quality: string;
  hasQuality: boolean;
  icon: string;
  description_en: string;
  description_ru: string;
  rarity: Rarity;
  searchText: string;
  shard?: boolean;
  trade?: ItemTradeData;
}

export interface ItemsFilterState {
  mode: ItemsMode;
  filter: ItemsFilter;
  search: string;
  qualityFilter: string;
  page: number;
  pageSize: number;
}

export interface ItemsSelection {
  id: string;
  data: DatamineItemsDataset;
  total: number;
  hasRenamed: boolean;
  tradeCategories: TradeSection[];
}

/** Legacy links used both item and q with the same value. A different q remains a text search. */
export function resolveItemsQuery(item?: string | null, q?: string | null) {
  const search = q || item || '';
  return {search, selectedId: item && (!q || q === item) ? item : null};
}

export function itemHref(id: string, mode: ItemsMode): string {
  return `/datamine/items/?${new URLSearchParams({mode, item: id})}`;
}

export interface ItemsViewProps {
  initialData?: DatamineItemsDataset | null;
  initialSelectedId?: string | null;
  initialSelection?: ItemsSelection | null;
  tradeRules?: ItemTradeReference | null;
  initialLocale?: string;
  initialMode?: ItemsMode | null;
  initialFilter?: ItemsFilter | null;
  initialSearch?: string | null;
  initialTradeFilter?: ItemsTradeFilter;
}

export interface ItemsExportPayload {
  dataset: ItemsMode;
  count: number;
  items: Array<{
    num: number | string;
    id: string;
    name: string;
    original: string;
    rename: string;
    quality?: string;
    icon?: string;
    description_en?: string;
    description_ru?: string;
    shard?: true;
    trade?: ItemTradeData;
  }>;
}
