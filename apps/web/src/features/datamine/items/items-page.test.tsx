import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {act, fireEvent, render, screen, waitFor, within} from '@testing-library/react';
import {renderToStaticMarkup} from 'react-dom/server';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import ItemsPage from '@/app/datamine/items/page';
import {buildItemsSelection} from './items-domain';

// Only the Next request locale boundary is mocked; the page reads the real datasets from disk.
vi.mock('@/lib/i18n/server', () => ({resolveServerLocale: async () => ({locale: 'en', source: 'fallback'})}));

const row = (id: string, name: string, description_en = '') => ({id, name, description_en, original: '原文', rename: '', quality: 'ITEM_QUALITY_EPIC', icon: ''});
const gacha = {
  '735': row('Item_Gem_004', 'Red Nucleus', 'Special order currency'),
  '736': row('unrelated_item', 'Other item', 'Contains Item_Gem_004 as text'),
  '737': row('Item_Gem_004_suffix', 'Suffix item'),
  ...Object.fromEntries(Array.from({length: 1000}, (_, i) => [String(i + 1000), row('filler_' + i, 'Filler ' + i, 'x'.repeat(500))])),
};
const trade = {section: 'supply', type: 2, currency: {code: 'TradeDiamond', name: 'Trade Diamond'}, basePrice: 200, minPrice: 100, maxPrice: 400, minRatio: .5, maxRatio: 2, canList: true, stepRatio: .1};
const mmo = {
  '1': {...row('Item_Gem_004', 'MMO-only name'), trade},
  '2': {...row('Other_MMO', 'Other MMO'), trade: {...trade, section: 'rare', type: 3}},
};
const categories = [{id: 'supply', name: 'Supply', types: [{index: 2, name: 'Supplies'}]}, {id: 'rare', name: 'Rare', types: [{index: 3, name: 'Rare items'}]}];
const makePage = (params: Record<string, string>) => ItemsPage({searchParams: Promise.resolve(params)});
let dataRoot: string;

beforeEach(() => {
  dataRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'tof-items-page-test-'));
  const dir = path.join(dataRoot, 'en/runtime');
  fs.mkdirSync(dir, {recursive: true});
  fs.writeFileSync(path.join(dir, 'items.json'), JSON.stringify(gacha));
  fs.writeFileSync(path.join(dir, 'items-mmo.json'), JSON.stringify(mmo));
  fs.writeFileSync(path.join(dir, 'items-trade-rules.json'), JSON.stringify({categories}));
  vi.stubEnv('GAME_DATA_ROOT', dataRoot);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  if (path.dirname(path.resolve(dataRoot)) !== path.resolve(os.tmpdir())) throw Error('Invalid scratch path');
  fs.rmSync(dataRoot, {recursive: true, force: true});
});

describe('Items direct entity page', () => {
  it('uses the real server page and runtime loader to render one exact row, not the catalog or fuzzy collisions', async () => {
    const page = await makePage({mode: 'gacha', item: 'Item_Gem_004'});
    expect(page.props.initialData).toBeNull();
    expect(Object.keys(page.props.initialSelection.data)).toEqual(['735']);
    expect(page.props.initialSelection.total).toBe(1003);
    expect(JSON.stringify(page.props).length).toBeLessThan(2000);
    expect(JSON.stringify(gacha).length).toBeGreaterThan(500_000);
    const html = renderToStaticMarkup(page);
    expect(html).toContain('Red Nucleus');
    expect(html).toContain('Special order currency');
    expect(html).not.toContain('Other item');
    expect(html).not.toContain('Suffix item');
    expect(html).toContain('href="/datamine/items/?mode=gacha&amp;item=Item_Gem_004"');
    expect(html).toContain('Click to copy ID');
  });

  it('SSR serves the actual MMO selection and Trade Station price/category metadata', async () => {
    const page = await makePage({mode: 'mmo', item: 'Item_Gem_004'});
    expect(Object.keys(page.props.initialSelection.data)).toEqual(['1']);
    expect(page.props.initialSelection.tradeCategories).toEqual(categories);
    const html = renderToStaticMarkup(page);
    expect(html).toContain('MMO-only name');
    expect(html).toContain('Trade Diamond');
    expect(html).toContain('Reference price');
    expect(html).not.toContain('Red Nucleus');
    expect(html).not.toContain('Other MMO');
  });

  it('does not invent a missing item or match arbitrary fields; legacy key aliases remain exact', async () => {
    const missing = await makePage({item: 'Gem_004'});
    expect(Object.keys(missing.props.initialSelection.data)).toEqual([]);
    expect(renderToStaticMarkup(missing)).toContain('No rows match');
    const alias = await makePage({item: '735', q: '735'});
    expect(Object.keys(alias.props.initialSelection.data)).toEqual(['735']);
    expect(renderToStaticMarkup(alias)).toContain('Red Nucleus');
    const duplicate = buildItemsSelection({'735': gacha['735'], '736': gacha['736'], '738': gacha['735']}, 'item_gem_004');
    expect(Object.keys(duplicate.data)).toEqual(['735', '738']);
  });

  it('does not fetch the whole dataset on an exact link, then fetches after clearing and supports row links and history', async () => {
    window.history.replaceState(null, '', '/datamine/items/?mode=gacha&item=Item_Gem_004');
    const fetch = vi.fn(async () => ({ok: true, json: async () => gacha}));
    vi.stubGlobal('fetch', fetch);
    render(await makePage({mode: 'gacha', item: 'Item_Gem_004'}));
    expect(screen.getByRole('link', {name: 'Red Nucleus'})).toBeTruthy();
    expect(fetch).not.toHaveBeenCalled();
    // Enter on an unchanged exact query must not silently change it to a fuzzy search.
    fireEvent.keyDown(screen.getByRole('textbox'), {key: 'Enter'});
    expect(fetch).not.toHaveBeenCalled();
    expect(screen.queryByText('Other item')).toBeNull();
    fireEvent.click(screen.getByRole('button', {name: 'Clear search'}));
    const other = await screen.findByRole('link', {name: 'Other item'});
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(new URL(location.href).searchParams.get('item')).toBeNull();
    fireEvent.click(other);
    expect(new URL(location.href).searchParams.get('item')).toBe('unrelated_item');
    expect(within(screen.getByRole('table')).queryByText('Red Nucleus')).toBeNull();
    expect(screen.getByRole('link', {name: 'Other item'})).toBeTruthy();
    act(() => window.history.back());
    await waitFor(() => expect(new URL(location.href).searchParams.has('item')).toBe(false));
    expect(await screen.findByRole('link', {name: 'Red Nucleus'})).toBeTruthy();
    expect(fetch).toHaveBeenCalledTimes(1);
    act(() => window.history.forward());
    await waitFor(() => expect(new URL(location.href).searchParams.get('item')).toBe('unrelated_item'));
    await waitFor(() => expect(screen.queryByRole('link', {name: 'Red Nucleus'})).toBeNull());
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('loads only the other mode after the switch, keeps exact selection and trade metadata, and returns to the seed', async () => {
    window.history.replaceState(null, '', '/datamine/items/?mode=gacha&item=Item_Gem_004');
    const fetch = vi.fn(async () => ({ok: true, json: async () => mmo}));
    vi.stubGlobal('fetch', fetch);
    render(await makePage({mode: 'gacha', item: 'Item_Gem_004'}));
    fireEvent.click(screen.getByRole('radio', {name: 'MMO'}));
    expect(await screen.findByRole('link', {name: 'MMO-only name'})).toBeTruthy();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith('/game-data/en/runtime/items-mmo.json', expect.anything());
    expect(new URL(location.href).searchParams.get('mode')).toBe('mmo');
    expect(new URL(location.href).searchParams.get('item')).toBe('Item_Gem_004');
    expect(screen.queryByRole('link', {name: 'Other MMO'})).toBeNull();
    expect(screen.getAllByText('Reference price').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('radio', {name: 'Gacha'}));
    expect(await screen.findByRole('link', {name: 'Red Nucleus'})).toBeTruthy();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('reports an unavailable dataset without implying the item is absent', async () => {
    fs.rmSync(path.join(dataRoot, 'en/runtime/items.json'));
    window.history.replaceState(null, '', '/datamine/items/?mode=gacha&item=Item_Gem_004');
    vi.stubGlobal('fetch', vi.fn(async () => ({ok: false})));
    const page = await makePage({mode: 'gacha', item: 'Item_Gem_004'});
    expect(page.props.initialSelection).toBeNull();
    expect(renderToStaticMarkup(page)).not.toContain('No rows match');
    render(page);
    expect(await screen.findByText('Load error')).toBeTruthy();
    expect(screen.queryByText('No rows match the current filter.')).toBeNull();
  });
});
