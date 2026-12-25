import type { MouseEvent } from 'react';
import type { BygoneFloorItem, BygoneRangeState } from './bygone-types';

export interface BygoneLinkContext {
  lang?: string;
  season?: string;
  chartTheme?: string | null;
  mode?: 'gacha' | 'mmo';
}

/** Only link to a record that actually exists in the current dataset. */
export function parseBygoneFloor(value?: string | null): number | null {
  const match = value?.trim().match(/^(?:f|floor-?)?(\d+)$/i);
  const floor = Number(match?.[1]);
  return Number.isSafeInteger(floor) && floor > 0 ? floor : null;
}

export function bygoneFloorSelection(
  floors: readonly Pick<BygoneFloorItem, 'floor' | 'is_duplicate'>[],
  requested?: string | null,
  keepRepeats = false,
): { selectedFloor: number | null; showRepeats: boolean; range: BygoneRangeState } {
  const requestedFloor = parseBygoneFloor(requested);
  const selected = floors.find(row => row.floor === requestedFloor);
  const showRepeats = keepRepeats || selected?.is_duplicate === true;
  const available = floors.filter(row => showRepeats || !row.is_duplicate);
  const first = Math.min(...available.map(row => row.floor));
  const last = Math.max(...available.map(row => row.floor));
  if (!available.length) return { selectedFloor: null, showRepeats, range: { minFloor: 1, maxFloor: 0, preset: 'latest20' } };
  const minFloor = selected
    ? Math.max(first, Math.min(selected.floor - 9, last - 19))
    : Math.max(first, last - 19);
  return {
    selectedFloor: selected?.floor ?? null,
    showRepeats,
    range: { minFloor, maxFloor: Math.min(last, minFloor + 19), preset: selected ? 'custom' : 'latest20' },
  };
}

export function bygoneFloorHref(floor: number, context: BygoneLinkContext = {}): string {
  const params = new URLSearchParams({ floor: String(floor) });
  if (context.mode === 'mmo') params.set('mode', 'mmo');
  if (context.season) params.set('season', context.season);
  if (context.lang) params.set('lang', context.lang);
  if (context.chartTheme === 'light' || context.chartTheme === 'dark') params.set('chartTheme', context.chartTheme);
  return `/datamine/bygone/?${params}`;
}

/** Follow real links natively for modified clicks; ordinary navigation avoids a dataset reload. */
export function followBygoneFloorLink(event: MouseEvent<HTMLAnchorElement>, select: () => void) {
  if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
  event.preventDefault();
  const target = new URL(event.currentTarget.href);
  const url = new URL(window.location.href);
  for (const [key, value] of target.searchParams) url.searchParams.set(key, value);
  url.hash = '';
  if (url.href !== window.location.href) window.history.pushState(window.history.state, '', url);
  select();
}