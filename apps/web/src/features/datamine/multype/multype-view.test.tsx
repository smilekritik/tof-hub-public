import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { MultypeRenamesDataset } from '@tof-hub/contracts';
import { gameDataCache } from '@/lib/game-data-client';
import { MultypeView } from './multype-view';
import { downloadJson } from '@/lib/download';
import { linkSourceData, sourceData } from './source-data';
import type { MultypeSourceCatalog } from './multype-types';
import { copyText } from '@/lib/clipboard';

vi.mock('@/lib/download', () => ({ downloadJson: vi.fn() }));
vi.mock('@/lib/clipboard', () => ({copyText: vi.fn(async () => true)}));

vi.mock('@/lib/i18n', () => ({
  useI18n: () => ({ locale: 'en' }),
  useLocale: () => ({ locale: 'en' }),
}));
vi.mock('@/lib/version-status', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/lib/version-status')>(),
  useVersionStatus: () => ({ status: { globalVersion: null } }),
}));

const dataset: MultypeRenamesDataset = {
  version: 1,
  mapping: { NoModule: { FinalDamageExtraUpMult: ['test.json'] } },
};
const scan = { gameVersion: '1.2.3', generatedAt: '2026-01-01T00:00:00Z' };

afterEach(() => {
  gameDataCache.clear();
  vi.unstubAllGlobals();
});

describe('Multype sources', () => {
  it('previews module levels together and keeps package text independent of source attribution', () => {
    const level = (n: number) => ({
      kind: 'pet-modules', id: 'rank' + n, name: 'Module ' + n, slot: 'module',
      family: {id: 'family', name: 'Replenish', level: n}, description: 'Recover ' + n * 10 + ' endurance.',
    });
    const owners = {'one.json': [level(1)], 'two.json': [level(2)]};
    const mapping = {NoModule: {Energy: ['two.json', 'one.json', 'unnamed.json']}};
    render(<MultypeView initialData={{...dataset, scan, mapping}} initialMode="linked" initialPurpose="all"
      owners={owners} fileTips={{'unnamed.json': 'Recover endurance on hit.'}} />);
    const card = screen.getByRole('button', {name: /^Replenish · Module/});
    fireEvent.pointerEnter(card);
    expect(screen.getByRole('tooltip').textContent).toContain('Recover 10/20 endurance.');
    fireEvent.click(card);
    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain('Module · 1one');
    expect(dialog.textContent).toContain('Module · 2two');
    fireEvent.keyDown(window, {key:'Escape'});
    const raw = screen.getByRole('button', {name: /^unnamed/});
    fireEvent.pointerEnter(raw);
    expect(screen.getByRole('tooltip').textContent).toContain('Recover endurance on hit.');
    fireEvent.click(raw);
    expect(screen.getByRole('dialog').textContent).toContain('No linked source');
    expect(screen.getByRole('dialog').textContent).toContain('Recover endurance on hit.');
    window.history.replaceState({}, '', '/');
  });

  it('previews the matching advancement, opens files without copying and searches by either name', async () => {
    const hero = {kind: 'simulacra/gacha', id: 'hero', name: 'Hero', slot: 'A6', aliases: ['Hero','Blade']};
    const owners = {'Buff_Hero.json': [hero, {...hero, id: 'other', name: 'Other', aliases: ['Other']}]};
    const character = {id: 'hero', name: 'Hero', weapon_name: 'Blade'};
    linkSourceData(owners, {}, sourceData({total: 1, items: [character], gacha: [character]}, null, null, 'en', {
      'simulacra/gacha:hero/a6': 'Full advancement description.',
      'simulacra/mmo:hero/a6': 'Other server.',
    }, null, {'hero/a6': 'advancement-6'}));
    const initialData = {...dataset, scan, mapping: {NoModule: {FinalCrit: ['Buff_Hero.json']}}};
    render(<MultypeView initialData={initialData} owners={owners} initialSearch="Hero" />);
    expect(screen.queryByText('Other')).toBeNull();
    const card = screen.getByRole('button', {name: /^Hero · A6/});
    fireEvent.pointerEnter(card);
    expect(screen.getByRole('tooltip').textContent).toContain('Full advancement description.');
    fireEvent.pointerLeave(card);
    expect(screen.queryByRole('tooltip')).toBeNull();
    fireEvent.keyDown(card, {key:'Enter'});
    expect(screen.getByRole('dialog').querySelector('code')?.textContent).toBe('Buff_Hero');
    const link = screen.getByRole('link', {name: /Hero · Open in a new tab/});
    expect(link.getAttribute('href')).toBe('/info/simulacra/?char=hero&server=gacha&lang=en#advancement-6');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(copyText).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', {name: /Copy original key/}));
    await waitFor(() => expect(copyText).toHaveBeenCalledWith('Buff_Hero'));
    fireEvent.keyDown(window, {key:'Escape'});
    expect(screen.queryByRole('dialog')).toBeNull();
    window.history.replaceState({}, '', '/');
  });

  it('shows calculator owners of shared files by default and restores other icons in Scan results', () => {
    const hero = {kind: 'simulacra/gacha', id: 'hero', name: 'Hero', slot: 'S6', description: 'Gain damage.'};
    const owners = {'test.json': [
      hero, {...hero, slot: 'trait/4000', traitLevel: 2}, {kind: 'food', id: 'dish', name: 'Soup', slot: 'use'},
    ]};
    const icons = {'simulacra:hero': '/blade.webp', 'trait:hero': '/portrait.webp', 'food:dish': '/dish.webp'};
    render(<MultypeView initialData={{ ...dataset, scan }} owners={owners} icons={icons} />);
    const image = (name: RegExp) => screen.getByRole('button', {name}).querySelector('img')?.src;
    expect(screen.getByRole('button', {name: 'Calculator'}).getAttribute('aria-pressed')).toBe('true');
    expect(image(/^Hero · S6/)).toContain('blade.webp');
    expect(image(/^Hero · Trait Lv\. 2/)).toContain('portrait.webp');
    expect(screen.queryByText('Soup')).toBeNull();
    fireEvent.click(screen.getByRole('button', {name: 'Scan results'}));
    expect(image(/^Soup/)).toContain('dish.webp');
    fireEvent.click(screen.getByRole('button', {name: 'Datamined'}));
    expect(screen.getByRole('region', {name: 'Current filtered table'}).querySelector('img')).toBeNull();
    window.history.replaceState({}, '', '/');
  });

  const carrier = { en: 'Hero', ru: 'Герой', weaponNames: ['Blade', 'Клинок'] };
  it('attributes a triggered matrix bonus to its set while preserving the original scan path', () => {
    const trigger = {kind: 'simulacra/gacha', id: 'hero', name: 'Hero', slot: 'skill/Burst', skillName: 'Burst'};
    const owners = {shared: [trigger, {...trigger, kind: 'simulacra/mmo', id: 'hero-mmo'}]};
    const mapping = {NoModule: {CritDamAdded: ['shared']}};
    const rules: MultypeSourceCatalog['rules'] = {};
    for (const rank of [0, 1]) {
      rules['matrix/suit/2pc/' + rank] = [{stat: 'critDamage', pct: 6, stacks: 4, links: [['NoModule', 'CritDamAdded', 'shared']]}];
    }
    const data = sourceData(null, {total: 1, items: [{
      id: 'Suit', name_en: 'Blade', carriers: [{char_name_en: 'Hero'}],
      effects: [{piece_count: 2, stars: [0, 1].map(star => ({star, text: 'Increase crit damage on hit.'}))}],
    }]}, null, 'en', {'simulacra/gacha:hero/skill/burst': 'Discharge description.'});
    const ruleSources = linkSourceData(owners, rules, data);
    render(<MultypeView initialData={{ ...dataset, mapping, scan }} owners={owners} rules={rules} ruleSources={ruleSources} />);
    const card = screen.getByRole('button', {name: /^Hero 2pc · 0–1★.*\+6% × 4/});
    expect(screen.queryByText(/Burst/)).toBeNull();
    fireEvent.click(card);
    expect(screen.getByRole('dialog').textContent).toContain('Increase crit damage on hit.');
    expect(screen.getByRole('dialog').querySelectorAll('code')).toHaveLength(1);
    fireEvent.keyDown(window, {key:'Escape'});
    fireEvent.click(screen.getByRole('button', {name:'MMO'}));
    expect(screen.queryByText(/Hero 2pc/)).toBeNull();
    fireEvent.click(screen.getByRole('button', {name:'Gacha'}));
    fireEvent.click(screen.getByRole('button', {name:'Scan results'}));
    expect(screen.getByRole('button', {name: /^Hero · Skill · Burst/})).toBeTruthy();
    window.history.replaceState({}, '', '/');
  });

  it('resolves a shared advancement file without assigning its damage amount to shatter', () => {
    const hero = {kind: 'simulacra/gacha', id: 'hero', name: 'Hero'};
    const owners = {shared: [{...hero, slot: 'A1'}, {...hero, slot: 'A6'}]};
    const mapping = {NoModule: {FinalDamageBeExtraUpMult: ['shared'], FireBreakDefBeExtraMultUp: ['shared']}};
    const rules: MultypeSourceCatalog['rules'] = {
      'weapon/hero/a1': [{stat: 'taken', pct: 30, links: [['NoModule', 'FinalDamageBeExtraUpMult', 'shared']]}],
    };
    const ruleSources = linkSourceData(owners, rules, sourceData(null, null, null, 'en', {
      'simulacra/gacha:hero/a1': 'Damage and shatter.',
      'simulacra/gacha:hero/a6': 'Critical hits.',
    }));
    render(<MultypeView initialData={{ ...dataset, mapping, scan }} owners={owners} initialPurpose="all"
      rules={rules} ruleSources={ruleSources} />);
    expect(screen.getAllByRole('button', {name: /^Hero · A1/})).toHaveLength(2);
    expect(screen.getAllByRole('button', {name: /^Hero · A1.*30%/})).toHaveLength(1);
    expect(screen.queryByText('A6')).toBeNull();
    window.history.replaceState({}, '', '/');
  });

  it('uses the exact rule per attribute without merging child skills or changing the scan', () => {
    const hero = {kind: 'simulacra/gacha', id: 'hero', name: 'Hero'};
    const paths = [{...hero, slot: 'A0'}, {...hero, slot: 'skill/Parent'}];
    const owners = {first: paths, second: paths};
    const mapping = {NoModule: {FinalCrit: ['first', 'second'], CritDamAdded: ['first']}};
    const rules: MultypeSourceCatalog['rules'] = {
      'weapon/hero/skill/one': [{stat: 'critRate', pct: 6, links: [['NoModule', 'FinalCrit', 'first']]}],
      'weapon/hero/skill/two': [{stat: 'critRate', pct: 9, links: [['NoModule', 'FinalCrit', 'second']]}],
      'trait/hero/trait/4000': [{stat: 'critDamage', pct: 24, links: [['NoModule', 'CritDamAdded', 'first']]}],
    };
    const data = sourceData(null, null, null, 'en', {
      'simulacra/gacha:hero/skill/one': 'First effect.',
      'simulacra/gacha:hero/skill/two': 'Second effect.',
      'simulacra/gacha:hero/trait/4000': 'Trait effect.',
    });
    const ruleSources = linkSourceData(owners, rules, data, {
      skills: {'hero/skill/One': {en: 'First'}, 'hero/skill/Two': {en: 'Second'}},
      traits: {'hero/trait/4000': 2},
    });
    render(<MultypeView initialData={{ ...dataset, mapping, scan }} owners={owners} rules={rules} ruleSources={ruleSources} />);
    expect(screen.getByRole('button', {name: /^Hero · Skill · First.*\+6%/})).toBeTruthy();
    expect(screen.getByRole('button', {name: /^Hero · Skill · Second.*\+9%/})).toBeTruthy();
    expect(screen.getByRole('button', {name: /^Hero · Trait Lv. 2.*\+24%/})).toBeTruthy();
    expect(screen.queryByText('A0')).toBeNull();
    fireEvent.click(screen.getByRole('button', {name: 'Scan results'}));
    expect(screen.getAllByText('A0')).toHaveLength(2);
    window.history.replaceState({}, '', '/');
  });

  it('groups a shared passive by file and attribute, retaining all carriers on weapon search', () => {
    const hero = {kind: 'simulacra/gacha', slot: 'skill/shared', passive: true, skillName: 'Shared effect',
      description: 'Take more damage.', skillIcon: '/passive.webp'};
    const owners = {shared: [
      {...hero, name: 'Archer', id: 'archer', weapon: 'Bow'},
      {...hero, name: 'Knight', id: 'knight', weapon: 'Sword'},
    ]};
    const mapping = {NoModule: {FinalDamageBeExtraUpMult: ['shared'], PhyAtkBeExtraUpMult: ['shared']}};
    render(<MultypeView initialData={{ ...dataset, mapping, scan }} owners={owners} initialSearch="Bow" icons={{}} />);
    const cards = screen.getAllByRole('button', {name: /^Shared effect · Passive/});
    expect(cards).toHaveLength(2);
    fireEvent.click(cards[0]);
    const dialog = screen.getByRole('dialog');
    expect(dialog.querySelectorAll('li')).toHaveLength(2);
    expect(dialog.querySelectorAll('code')).toHaveLength(1);
    expect(dialog.textContent).toContain('Sword');
    fireEvent.keyDown(window, {key:'Escape'});
    window.history.replaceState({}, '', '/');
  });

  it('separates unlinked slots before grouping and keeps all owners in Scan results', () => {
    const set = {kind: 'matrices', id: 'suit', name: 'Set', carrier};
    const owners = {
      'test.json': [
        {...set, slot: '4pc/0', description: 'Gain damage.'},
        {...set, slot: '4pc/1', description: '  '},
        {kind: 'food', id: 'dish', name: 'Soup', slot: 'use'},
      ],
      'energy.json': [{kind: 'simulacra/gacha', id: 'example', name: 'Example', slot: 'skill/Unknown'}],
    };
    const mapping = {NoModule: {FinalDamageExtraUpMult: ['test.json'], Energy: ['energy.json']}};
    render(<MultypeView initialData={{ ...dataset, mapping, scan }} owners={owners} />);
    expect(screen.getByRole('button', {name: /^Hero 4pc · 0★/})).toBeTruthy();
    expect(screen.queryByRole('button', {name: 'Review'})).toBeNull();
    window.history.replaceState({}, '', '/?mode=review');
    fireEvent(window, new PopStateEvent('popstate'));
    expect(window.location.search).toBe('?mode=linked');
    fireEvent.click(screen.getByRole('button', {name: /^Example · Skill/}));
    expect(screen.getByRole('dialog').querySelector('code')?.textContent).toBe('energy');
    fireEvent.keyDown(window, {key:'Escape'});
    expect(screen.getByRole('button', {name: /^Hero 4pc · 0–1★/})).toBeTruthy();
    expect(screen.getByText('Soup')).toBeTruthy();
    window.history.replaceState({}, '', '/');
  });

  it('highlights the actual matrix rank in the preview and dialog and copies bare identifiers', async () => {
    const set = {kind: 'matrices', id: 'suit', name: 'Set', carrier, slot: '4pc/0', description: 'Gain 21%/24%/27%/30%.'};
    const mapping = {NoModule: {FinalCrit: ['one.json', 'two.json']}};
    const owners = {'one.json': [set], 'two.json': [set]};
    render(<MultypeView initialData={{ ...dataset, mapping, scan }} owners={owners} />);
    const card = screen.getByRole('button', {name: /^Hero 4pc · 0★/});
    fireEvent.pointerEnter(card);
    expect(screen.getByRole('tooltip').querySelector('.sim-num-hl')?.textContent).toBe('21%');
    fireEvent.click(card);
    const dialog = screen.getByRole('dialog');
    expect(dialog.querySelector('.sim-num-hl')?.textContent).toBe('21%');
    expect(dialog.textContent).not.toContain('.json');
    fireEvent.click(screen.getByRole('button', {name: 'Copy all'}));
    await waitFor(() => expect(copyText).toHaveBeenCalledWith('one\ntwo'));
    fireEvent.keyDown(window, {key: 'Escape'});
  });

  it.each(['Hero', 'Герой', 'Blade', 'Клинок'])('finds matrix effects by character or weapon name %s', (query) => {
    const owners = { 'test.json': [{ kind: 'matrices', id: 'suit', name: 'Old suit', slot: '2pc/0', carrier, depth: 0, description: 'Set effect.' }] };
    render(<MultypeView initialData={{ ...dataset, scan }} owners={owners} initialSearch={query} />);
    expect(screen.getByRole('button', { name: /^Hero 2pc/ })).toBeTruthy();
    window.history.replaceState({}, '', '/');
  });

  it('labels matrix sets by character, keeps the suit searchable and preserves each threshold', () => {
    const set = { kind: 'matrices', id: 'suit', name: 'Old suit', carrier, depth: 0, description: 'Set effect.' };
    const owners = { 'test.json': ['2pc/0', '2pc/1', '4pc/0'].map(slot => ({ ...set, slot })) };
    render(<MultypeView initialData={{ ...dataset, scan }} owners={owners} initialSearch="Old suit" />);
    const pair = screen.getByRole('button', { name: /^Hero 2pc · 0–1★/ });
    expect(screen.getByRole('button', { name: /^Hero 4pc · 0★/ })).toBeTruthy();
    fireEvent.focus(pair);
    expect(screen.getByText('Old suit')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', {name: 'Full table'}));
    expect(screen.getByRole('button', { name: /^Hero 2pc · 1★/ })).toBeTruthy();
    window.history.replaceState({}, '', '/');
  });

  it('ignores obsolete rename filters when navigating and resets zoom to the denser baseline', () => {
    const owners = {'test.json': [{kind: 'matrices', id: 'set', name: 'Set', slot: '2pc/0', depth: 0, description: 'Set effect.'}]};
    render(<MultypeView initialData={{ ...dataset, scan }} owners={owners} />);
    const table = screen.getByRole('region', {name: 'Current filtered table'});
    const zoom = () => (table.firstElementChild as HTMLElement).style.zoom;
    expect(Number(zoom())).toBeCloseTo(0.81);
    fireEvent.click(screen.getByRole('button', {name: 'Zoom in'}));
    expect(Number(zoom())).toBeCloseTo(0.891);
    fireEvent.click(screen.getByRole('button', {name: '110%'}));
    expect(Number(zoom())).toBeCloseTo(0.81);
    window.history.pushState({}, '', '/?mode=datamined&rename=renamed');
    fireEvent.popState(window);
    expect(screen.getByRole('button', {name: 'Datamined'}).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('test')).toBeTruthy();
    expect(window.location.search).toBe('?mode=datamined');
    fireEvent.click(screen.getByRole('button', {name: 'Scan results'}));
    expect(screen.getByText('Set')).toBeTruthy();
    expect(window.location.search).toBe('?mode=linked');
    fireEvent.click(screen.getByRole('button', {name: 'Calculator'}));
    expect(window.location.search).toBe('');
  });

  it('keeps different sources of a shared file separate in the table and export', () => {
    const source = { kind: 'simulacra/gacha', id: 'example', name: 'Example', slot: 'A1', depth: 0, description: 'Gain damage.' };
    const owners = { 'test.json': [source, { ...source, slot: 'A3' }] };
    render(<MultypeView initialData={{ ...dataset, scan }} owners={owners} />);
    expect(screen.getByRole('button', {name: /^Example · A1/})).toBeTruthy();
    expect(screen.getByRole('button', {name: /^Example · A3/})).toBeTruthy();
    fireEvent.click(screen.getByText('Export JSON'));
    expect(downloadJson).toHaveBeenCalledWith(expect.objectContaining({
      groups: [expect.objectContaining({ subColumns: [expect.objectContaining({
        values: expect.arrayContaining([expect.objectContaining({ sources: [{ ...source, file: 'test.json' }] })]),
      })] })],
    }), 'tof-multype-dataset.json');
  });

  it('filters owners of the same file separately and groups only matching set sizes', () => {
    const set = {kind: 'matrices', id: 'example', name: 'Example', depth: 0, description: 'Set effect.'};
    const owners = {
      'test.json': [
        {...set, slot: '2pc/0'}, {...set, slot: '2pc/2'}, {...set, slot: '4pc/0'},
        {...set, kind: 'simulacra/mmo', slot: 'A1'},
      ],
    };
    render(<MultypeView initialData={{ ...dataset, scan }} owners={owners}/>);
    expect(screen.getByRole('button', {name: /^Example · Matrices · 2pc · 0, 2★/})).toBeTruthy();
    expect(screen.getByText('Matrices · 4pc · 0★')).toBeTruthy();
    expect(screen.queryByText('MMO · A1')).toBeNull();
    fireEvent.click(screen.getByRole('button', {name: 'Full table'}));
    expect(screen.getByText('Matrices · 2pc · 2★')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', {name: 'MMO'}));
    expect(screen.queryByText('Matrices · 4pc · 0★')).toBeNull();
    expect(screen.getByText('MMO · A1')).toBeTruthy();
    fireEvent.click(within(screen.getByRole('group', {name: 'Server'})).getByRole('button', {name: 'All'}));
    expect(screen.getAllByText('Example')).toHaveLength(4);
    window.history.replaceState({}, '', '/');
  });
});

describe('Multype scan version', () => {
  it('recovers saved scan metadata when the server payload has none', async () => {
    const fetch = vi.fn().mockResolvedValue({
      ok: true, status: 200, json: async () => ({ ...dataset, scan }),
    });
    vi.stubGlobal('fetch', fetch);
    render(<MultypeView initialData={dataset} initialLocale="en" />);

    await screen.findByRole('button', { name: 'Dataset version: 1.2.3' });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][0]).toBe('/game-data/en/runtime/multype.json');
    expect(screen.getByText('v1.2.3')).toBeTruthy();
  });

  it('keeps the supplied scan version without depending on Global or another request', () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    render(<MultypeView initialData={{ ...dataset, scan }} initialLocale="en" />);

    expect(screen.getByRole('button', { name: 'Dataset version: 1.2.3' })).toBeTruthy();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('keeps the unavailable explanation in the popup when loading fails', async () => {
    const fetch = vi.fn().mockRejectedValue(new Error('offline'));
    vi.stubGlobal('fetch', fetch);
    render(<MultypeView initialData={dataset} initialLocale="en" />);

    const badge = screen.getByRole('button', { name: 'Dataset version: Version information is unavailable' });
    expect(badge.textContent).toBe('Dataset version—');
    fireEvent.click(badge);
    expect(screen.getByText('Version information is unavailable')).toBeTruthy();
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
  });
});
