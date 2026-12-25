import { beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { OowCurrentSummaryDataset } from '@tof-hub/contracts';
import type { OowEnemy, OowFloor } from './oow-types';
import { findOowEnemy, initialOowFloorSlice, oowLink, readOowSelection, selectOowSeason } from './oow-selection';
import OowPage from '@/app/datamine/oow/page';

const mocks = vi.hoisted(() => ({
  summary: vi.fn(),
  dataset: vi.fn(),
}));
vi.mock('@/lib/i18n', async importOriginal => ({
  ...await importOriginal<object>(),
  useI18n: () => ({ locale: 'en', t: (key: string) => key }),
}));
vi.mock('@/lib/i18n/server', () => ({ resolveServerLocale: async () => ({locale: 'en'}) }));
vi.mock('@/lib/seo/server', () => ({ generatePageMetadata: vi.fn() }));
vi.mock('@/features/datamine/data', () => ({ loadServerOowSummary: mocks.summary }));
vi.mock('@/lib/game-data-server', () => ({ loadServerGameData: mocks.dataset }));

function enemy(key: string, floor: number, name = 'Franken'): OowEnemy {
  return {
    wave: 1, mob: 3, key, floor, nameEn: name, nameRu: name,
    codeName: 'boss_hum_001_EX', enemyKind: 'boss', count: 1, level: 95,
    hp: 13938165000, combinedHp: 13938165000, atk: 115314, def: 4000,
    effectiveHp: 92921100000, resistanceInfo: { resistPercent: 85, effectiveMultiplier: 1 / 0.15 },
    stats: { MaxHealth: 139381650, CommonAtkBase: 115314, ArmorBase: 15000, FinalCritDef: 0.45 },
    diagnostics: 'EXACT_DEEP_RECORD',
  };
}
function floor(number: number, key: string, name?: string): OowFloor {
  const targets = [enemy(key, number, name)];
  return {
    floor: number, unlockDay: number, mobCount: 1, totalHp: targets[0].hp, maxHp: targets[0].hp,
    resistPercent: 85, effectiveHp: targets[0].effectiveHp, effectiveHpFormatted: '',
    maxMobEffectiveHp: targets[0].effectiveHp, maxMobEffectiveHpFormatted: '',
    dropBuffs: [], resistanceInfo: targets[0].resistanceInfo, enemies: targets,
  };
}
const standard = [floor(1, 's24_f01_w1_3'), floor(18, 's24_f18_w1_3')];
const mmo = [floor(3, 'mmo_f03_w1_3', 'Fixture MMO enemy')];
const summary = {
  recentSeasons: [{season: 23}, {season: 24}],
  currentSeason: {season: 24, floorCount: 28},
  mmoRecentSeasons: [{season: 4}, {season: 5}],
  mmoCurrentSeason: {season: 5, floorCount: 36},
} as unknown as OowCurrentSummaryDataset;

async function renderPage(searchParams: Record<string, string | undefined>) {
  const element = await OowPage({searchParams: Promise.resolve(searchParams)});
  // Do not hydrate: assert the actual rendered page, not SEO-only metadata.
  const html = renderToStaticMarkup(element);
  return {element, dom: new DOMParser().parseFromString(html, 'text/html')};
}

describe('OoW server-rendered selections and links', () => {
  beforeEach(() => {
    mocks.summary.mockResolvedValue(summary);
    mocks.dataset.mockReset().mockImplementation(async (_locale, dataset) =>
      dataset === 'oow/seasons/s24' ? {floors: standard}
        : dataset === 'oow/seasons/mmo_s05' ? {floors: mmo}
          : null);
  });

  it('renders the exact selected floor and native boss dialog in the initial HTML', async () => {
    const {dom, element} = await renderPage({s: '24', floor: '18', mob: 's24_f18_w1_3', lang: 'en'});
    expect(mocks.dataset.mock.calls.filter(([, key]) => key.startsWith('oow/seasons/'))).toEqual([['en', 'oow/seasons/s24', {throwOnNotFound: false}]]);
    const dialog = dom.querySelector('[role="dialog"]')!;
    expect(dialog.querySelector('#oow-boss-dialog-title')?.textContent).toContain('Franken');
    expect(dialog.textContent).toContain('115,314');
    expect(dialog.textContent).toContain('85.0%');
    const drawer = dom.querySelector('#oow-floor-24-18');
    expect(drawer?.hasAttribute('data-ssr-open')).toBe(true);
    expect(drawer?.hasAttribute('aria-hidden')).toBe(false);
    const link = drawer?.querySelector('a[href*="mob=s24_f18_w1_3"]');
    expect(link?.textContent).toContain('Franken');
    expect(link?.querySelector('a,button,[role="button"]')).toBeNull();
    expect(link?.getAttribute('href')).toContain('lang=en');
    expect(dom.querySelector('a[data-season-pill="23"]')?.getAttribute('href')).toContain('s=23');
    expect(dom.querySelector('a[aria-controls="oow-floor-24-18"]')?.getAttribute('aria-expanded')).toBe('true');
    expect(element.props.initialFloors[1].enemies[0]).toEqual(standard[1].enemies[0]);
    expect(element.props.initialFloors[0].enemies[0].diagnostics).toBeUndefined();
  });

  it('selects early floors outside the default ramp and uses the exact MMO shard', async () => {
    const {dom} = await renderPage({mode: 'mmo', season: '5', floor: '3', mob: 'mmo_f03_w1_3'});
    expect(mocks.dataset.mock.calls.some(([, key]) => key === 'oow/seasons/mmo_s05')).toBe(true);
    expect(dom.querySelector('#oow-floor-5-3 a[href*="mob=mmo_f03_w1_3"]')).not.toBeNull();
    expect(dom.querySelector('[role="dialog"]')).not.toBeNull();
  });

  it.each([
    {s: '23', floor: '18', mob: 's24_f18_w1_3'},
    {s: '24', floor: '1', mob: 's24_f18_w1_3'},
    {s: '24', floor: 'oops', mob: 's24_f18_w1_3'},
    {s: '24', floor: '18', mob: 'missing'},
    {s: '24', season: '23', floor: '18', mob: 's24_f18_w1_3'},
  ])('does not show an unrelated boss for mismatching selectors (%j)', async params => {
    const {dom} = await renderPage(params);
    expect(dom.querySelector('[role="dialog"]')).toBeNull();
  });

  it('uses the manifest current seasons and resolves old class names within the requested floor', () => {
    expect(selectOowSeason(summary, 'standard', null)).toBe(24);
    expect(selectOowSeason(summary, 'mmo', null)).toBe(5);
    expect(findOowEnemy(standard, 18, 'boss_hum_001_EX')?.enemy.key).toBe('s24_f18_w1_3');
    expect(initialOowFloorSlice(standard, {mob: 's24_f18_w1_3'}).floor).toBe(18);
    expect(readOowSelection({season: '24'}).s).toBe(24);
    expect(oowLink('standard', 24, 'table', 18, 's24_f18_w1_3', 'season=24&lang=ru')).toBe('/datamine/oow/?lang=ru&s=24&floor=18&mob=s24_f18_w1_3');
  });
});
