import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {cleanup, fireEvent, render, screen} from '@testing-library/react';
import {afterEach, expect, it, vi} from 'vitest';
import type {HandbookTeamRaidData} from '../contracts/handbook';
import {matchingRaidForecast} from './raid-forecast';
import {RaidsView} from './raids-view';

vi.mock('@/lib/i18n', async importOriginal => ({
  ...await importOriginal<typeof import('@/lib/i18n')>(), useI18n: () => ({locale: 'en'}),
}));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

it('keeps Global selected, isolates preview mechanics and retires the preview when Global catches up', () => {
  vi.stubGlobal('ResizeObserver', class {observe() {} disconnect() {}});
  const file = resolve(import.meta.dirname, '../../../../public/game-data/handbook/team-raids.json');
  const catalog: HandbookTeamRaidData = JSON.parse(readFileSync(file, 'utf8'));
  const raids = catalog.raids.slice(0, -1);
  const base = raids.at(-1)!;
  const next = catalog.raids.at(-1)!;
  const name = {en: 'Future boss', ru: 'Босс', 'zh-CN': '测试'};
  const snapshot = {baseId: base.id, baseIndex: base.index,
    baseBossIds: base.variants.find(v => v.id.endsWith('_D_II'))!.bossIds.slice().sort(),
    raids: [{id: next.id, index: next.index, title: name, bosses: [name], translated: false,
      art: null, thumbnail: null, mechanics: [{index: 1, text: {...name, en: 'Preview attack'}, icon: null}]}]};
  const forecasts = matchingRaidForecast(raids, snapshot);
  expect(matchingRaidForecast(catalog.raids, snapshot)).toEqual([]);
  expect(matchingRaidForecast(raids, {...snapshot, baseBossIds: ['other']})).toEqual([]);
  render(<RaidsView originalData={{...catalog, raids}} mmoData={null} forecasts={forecasts} />);
  const button = screen.getByRole('button', {name: /Forecast · Future boss/});
  expect(button.getAttribute('aria-pressed')).toBe('false');
  fireEvent.click(button);
  expect(new URLSearchParams(location.search).get('raid')).toBe(next.id);
  expect(screen.getByText('Preview attack')).toBeTruthy();
  expect(screen.queryByText('In-game raid description')).toBeNull();
  expect(screen.queryByLabelText('Boss resistances')).toBeNull();
});
