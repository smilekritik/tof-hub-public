import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import type { BygoneDataset } from '@tof-hub/contracts';
import type { HandbookMmoBygoneData } from '@/features/datamine/contracts/handbook';
import { renderToStaticMarkup } from 'react-dom/server';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const fixtures = vi.hoisted(() => ({
  gacha: { totalFloors: 600, floors: Array.from({ length: 600 }, (_, i) => ({
    floor: i + 1, hp_buff_stacks: i + 1, is_boss_floor: (i + 1) % 5 === 0,
    is_duplicate: i >= 587, duplicated_from_floor: i >= 587 ? 587 : null,
  })) },
  mmo: { rounds: ['old', 'new'].map(id => ({ id, rounds: Array.from({ length: id === 'old' ? 120 : 200 }, (_, i) => ({
    index: i + 1, isBossRound: (i + 1) % 5 === 0, pool: null, common: null, curveValues: {},
  })) })) },
}));
vi.mock('@/lib/seo/server', () => ({ generatePageMetadata: vi.fn() }));
vi.mock('@/lib/i18n/server', () => ({ resolveServerLocale: async () => ({ locale: 'en' }) }));
vi.mock('@/features/datamine/data', () => ({ loadServerBygone: async () => fixtures.gacha, loadServerOowSummary: async () => null }));
vi.mock('@/lib/game-data-server', () => ({
  loadServerGameData: async (_locale: string, name: string) => name === 'mmo-bygone' ? fixtures.mmo : null,
}));

import BygonePage from './page';
import { BygoneView } from '@/features/datamine/bygone';
import { MmoBygoneView } from '@/features/datamine/bygone/mmo-bygone-view';
import { bygoneFloorSelection } from '@/features/datamine/bygone/bygone-navigation';

async function page(query: string) {
  window.history.replaceState(null, '', '/datamine/bygone/' + query);
  return BygonePage({ searchParams: Promise.resolve(Object.fromEntries(new URLSearchParams(query))) });
}

async function serverHtml(query: string) {
  const root = document.createElement('div');
  root.innerHTML = renderToStaticMarkup(await page(query));
  return root;
}

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Bygone floor URLs', () => {
  const realGacha = path.join(process.cwd(), 'apps/web/public/game-data/en/runtime/bygone.json');
  const realMmo = path.join(process.cwd(), 'apps/web/public/game-data/handbook/mmo-bygone.json');

  it.skipIf(!fs.existsSync(realGacha))('renders the published Gacha snapshot floor data before hydration', () => {
    const data = JSON.parse(fs.readFileSync(realGacha, 'utf8')) as BygoneDataset;
    const row = data.floors.find(item => item.floor === 100);
    expect(row).toBeDefined();
    const fragment = document.createElement('div');
    fragment.innerHTML = renderToStaticMarkup(<BygoneView initialData={data} initialLocale="en" initialFloor="100" />);
    expect(fragment.querySelector('#floor-100 a[aria-current=location]')?.getAttribute('href')).toBe('/datamine/bygone/?floor=100');
    expect(fragment.querySelector('#floor-100')?.textContent).toContain(Number(row?.hp_buff_stacks).toLocaleString('en-US'));
  });

  it.skipIf(!fs.existsSync(realMmo))('renders the published MMO snapshot floor link before hydration', () => {
    const data = JSON.parse(fs.readFileSync(realMmo, 'utf8')) as HandbookMmoBygoneData;
    const season = data.rounds.at(-1)!;
    expect(season.rounds.some(round => round.index === 100)).toBe(true);
    window.history.replaceState(null, '', '/datamine/bygone/?mode=mmo&floor=100');
    const fragment = document.createElement('div');
    fragment.innerHTML = renderToStaticMarkup(<MmoBygoneView data={data} selection={{floor: '100', season: season.id}} />);
    expect(fragment.querySelector('a[aria-current=location]')?.getAttribute('href')).toBe('/datamine/bygone/?floor=100&mode=mmo&season=' + season.id);
  });

  it('renders the actual requested Floor 100 and crawlable neighboring floors on the server', async () => {
    const root = await serverHtml('?floor=100');
    expect(root.querySelector('#floor-100 a[aria-current=location]')?.getAttribute('href')).toBe('/datamine/bygone/?floor=100');
    expect(root.querySelector('#floor-91')).not.toBeNull();
    expect(root.querySelector('#floor-110')).not.toBeNull();
    expect(root.querySelector('#floor-568')).toBeNull();
  });

  it('renders the latest unique floor at the upper bound and a requested repeat as a repeat', async () => {
    const end = await serverHtml('?floor=587');
    expect(end.querySelector('#floor-587 a[aria-current=location]')).not.toBeNull();
    expect(end.querySelector('#floor-588')).toBeNull();
    const repeat = await serverHtml('?floor=600');
    expect(repeat.querySelector('#floor-600 a[aria-current=location]')?.getAttribute('href')).toBe('/datamine/bygone/?floor=600');
    expect(repeat.querySelector('#floor-600')?.textContent).toContain('587');
  });

  it.each(['601', '0', '-1', '100junk', 'nan'])('falls back to the latest configured unique floors for invalid %s', async value => {
    const root = await serverHtml('?floor=' + value);
    expect(root.querySelector('#floor-587')).not.toBeNull();
    expect(root.querySelector('#floor-600')).toBeNull();
    expect(root.querySelector('a[aria-current=location]')).toBeNull();
  });

  it('uses the actual dataset limit and does not create sparse or invented floor links', () => {
    const selection = bygoneFloorSelection([{floor: 7, is_duplicate: false}, {floor: 9, is_duplicate: false}], '8');
    expect(selection.selectedFloor).toBeNull();
    expect(selection.range.maxFloor).toBe(9);
  });

  it('follows real Gacha links without a reload and restores the URL-linked window on back', async () => {
    render(await page('?floor=100&chartTheme=dark&lang=en'));
    const link = screen.getByRole('link', {name: 'Floor 109'});
    expect(link.getAttribute('href')).toBe('/datamine/bygone/?floor=109&lang=en&chartTheme=dark');
    fireEvent.click(link);
    expect(new URLSearchParams(window.location.search).get('floor')).toBe('109');
    expect(screen.getByRole('link', {name: 'Floor 109'}).getAttribute('aria-current')).toBe('location');
    act(() => window.history.back());
    await waitFor(() => {
      expect(new URLSearchParams(window.location.search).get('floor')).toBe('100');
      expect(screen.getByRole('link', {name: 'Floor 100'}).getAttribute('aria-current')).toBe('location');
    });
  });

  it('leaves modified clicks to native link navigation', async () => {
    render(await page('?floor=100'));
    const target = screen.getByRole('link', {name: 'Floor 101'});
    let defaultPrevented: boolean | undefined;
    const inspect = (event: MouseEvent) => {
      defaultPrevented = event.defaultPrevented;
      // Do not launch the new browsing context during a DOM test.
      event.preventDefault();
    };
    window.addEventListener('click', inspect, {once: true});
    fireEvent.click(target, {ctrlKey: true});
    expect(defaultPrevented).toBe(false);
    expect(new URLSearchParams(window.location.search).get('floor')).toBe('100');
  });

  it('renders MMO season-specific floor and prev/next links with mode and language', async () => {
    const root = await serverHtml('?mode=mmo&season=old&floor=100&lang=en');
    const selected = root.querySelector('a[aria-current=location]');
    expect(selected?.getAttribute('href')).toBe('/datamine/bygone/?floor=100&mode=mmo&season=old&lang=en');
    expect(root.querySelector('a[aria-label="Previous floor"]')?.getAttribute('href')).toContain('floor=99&mode=mmo&season=old');
    expect(root.querySelector('a[aria-label="Next floor"]')?.getAttribute('href')).toContain('floor=101&mode=mmo&season=old');
    expect(root.querySelector('a[href*="floor=200"]')).toBeNull();
  });

  it('uses the selected MMO season limit instead of inventing invalid floors', async () => {
    const root = await serverHtml('?server=mmo&season=old&floor=-1');
    expect(root.querySelector('a[aria-current=location]')?.getAttribute('href')).toContain('floor=120&mode=mmo&season=old');
    expect(root.querySelector('a[aria-label="Next floor"]')).toBeNull();
  });

  it('follows MMO floor links, retains season and updates current floor', async () => {
    render(await page('?mode=mmo&season=old&floor=100'));
    fireEvent.click(screen.getByRole('link', {name: 'Previous floor'}));
    expect(new URLSearchParams(window.location.search).get('floor')).toBe('99');
    expect(new URLSearchParams(window.location.search).get('season')).toBe('old');
    await waitFor(() => expect(screen.getByRole('link', {name: 'Floor 99'}).getAttribute('aria-current')).toBe('location'));
    act(() => window.history.back());
    await waitFor(() => {
      expect(new URLSearchParams(window.location.search).get('floor')).toBe('100');
      expect(screen.getByRole('link', {name: 'Floor 100 · Boss'}).getAttribute('aria-current')).toBe('location');
    });
  });
});