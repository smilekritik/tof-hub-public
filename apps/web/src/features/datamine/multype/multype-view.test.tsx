import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { MultypeRenamesDataset } from '@tof-hub/contracts';
import { gameDataCache } from '@/lib/game-data-client';
import { MultypeView } from './multype-view';
import { downloadJson } from '@/lib/download';

vi.mock('@/lib/download', () => ({ downloadJson: vi.fn() }));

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

describe('Multype suggested names', () => {
  it('shows equally ranked reference IDs on focus without naming either as the source', () => {
    const candidate = { entityType: 'buffs', label: 'Reference A', entityId: 'Buff_A', evidence: ['reference buffs.json'], confidence: 0.98 };
    render(<MultypeView initialData={{
      ...dataset, scan, aiGuesses: { 'test.json': { sourceKey: 'test.json', candidates: [
        candidate, { ...candidate, label: 'Reference B', entityId: 'Buff_B' },
      ] } },
    }} initialLocale="en" />);
    const cell = screen.getByRole('button', { name: /Copy original key: test.*Equally ranked matches/ });
    expect(cell.textContent).toBe('test?');
    fireEvent.focus(cell);
    expect(screen.getByText('Reference A (Buff_A)')).toBeTruthy();
    expect(screen.getByText('Reference B (Buff_B)')).toBeTruthy();
    expect(screen.getByText('Filename match score: 0.98')).toBeTruthy();
    expect(screen.getAllByText('reference buffs.json')).toHaveLength(2);
    fireEvent.click(screen.getByText('Export JSON'));
    expect(downloadJson).toHaveBeenCalledWith(expect.objectContaining({
      groups: [expect.objectContaining({ subColumns: [expect.objectContaining({
        values: [expect.objectContaining({ label: 'test', tiedCandidates: [
          expect.objectContaining({ entityId: 'Buff_A', score: 0.98, evidence: ['reference buffs.json'] }),
          expect.objectContaining({ entityId: 'Buff_B' }),
        ] })],
      })] })],
    }), 'tof-multype-dataset.json');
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
