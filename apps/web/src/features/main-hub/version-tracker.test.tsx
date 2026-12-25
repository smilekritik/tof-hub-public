import {act, fireEvent, render, screen, waitFor, within} from '@testing-library/react';
import {renderToString} from 'react-dom/server';
import {afterEach, expect, it, vi} from 'vitest';
import {VersionTracker} from './version-tracker';
import type {TrackedBranch, VersionTracker as TrackerData} from '@tof-hub/contracts';

const fixtures = [
  ['live-global', 'Global Live'], ['cn-live', 'China Live'],
  ['global', 'Global Pioneer'], ['cn', 'China CBT'],
  ['korea1', 'Korea Dev 1'], ['taiwan1', 'Taiwan Test 1'],
  ['korea2', 'Korea Dev 2'], ['taiwan2', 'Taiwan Test 2'],
];
function live() {
  const now = new Date().toISOString();
  return {schemaVersion: 1, mode: 'live', branches: fixtures.map(([id, label], i): TrackedBranch => ({
    id, label, branch: id, sourceUrl: 'https://example.test/version', version: `9.8.${i}`,
    checkedAt: now, attemptedAt: now, changedAt: now, error: false,
    history: [{id, version: `9.8.${i}`, observedAt: now, precision: 'instant', origin: 'monitor'}],
  }))};
}
const ok = (body: unknown) => ({ok: true, json: async () => body});
const buttons = () => screen.getAllByRole<HTMLButtonElement>('button');
const status = () => screen.getByRole('status').textContent;
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); });

it('reserves four groups and all eight branch names on the server, with no observation or history', () => {
  const element = document.createElement('div');
  element.innerHTML = renderToString(<VersionTracker locale="en" />);
  expect(element.querySelectorAll('[data-version-group]')).toHaveLength(4);
  expect(Array.from(element.querySelectorAll('[data-version-group]')).map(group=>group.getAttribute('aria-label')))
    .toEqual(['Live servers','Player tests','Dev 1','Dev 2']);
  const russian=document.createElement('div');
  russian.innerHTML=renderToString(<VersionTracker locale="ru" />);
  expect(Array.from(russian.querySelectorAll('[data-version-group]')).map(group=>group.getAttribute('aria-label')))
    .toEqual(['Основные серверы','Игровые тесты','Dev 1','Dev 2']);
  expect(Array.from(element.querySelectorAll('button')).map(b => b.getAttribute('aria-label')?.split(' · ')[0])).toEqual(fixtures.map(([, name]) => name));
  expect(element.querySelectorAll('button:disabled')).toHaveLength(8);
  expect(element.querySelectorAll('time, [aria-haspopup]')).toHaveLength(0);
});
it.each([
  ['HTTP 503', {ok: false}], ['malformed response', ok({branches: []})],
  ['archive returned with HTTP 200', ok({...live(), mode: 'archive'})],
])('keeps the live field layout but no scan values for %s', async (_, response) => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response));
  render(<VersionTracker locale="ru" />);
  await waitFor(() => expect(status()).toBe('Трекер пока недоступен.'));
  expect(screen.getAllByRole('group')).toHaveLength(4);
  expect(buttons().map(button => button.disabled)).toEqual(Array(8).fill(true));
  expect(buttons().map(button => button.querySelector('strong')?.textContent)).toEqual(Array(8).fill('—'));
  expect(screen.queryByText(/^9\.8\./)).toBeNull();
});
it('shows only current checks under partial failure; valid history opens, missing history does not', async () => {
  const response = live();
  response.branches[0].error = true;
  response.branches.splice(1, 1);
  response.branches[2].checkedAt = new Date(Date.now() - 21 * 60_000).toISOString();
  response.branches[3].checkedAt = null;
  response.branches[4].history = [];
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(ok(response)));
  render(<VersionTracker locale="en" />);
  await waitFor(() => expect(status()).toBe('Source unavailable'));
  expect(buttons().map(button => button.querySelector('strong')?.textContent)).toEqual(['—','—','9.8.2','—','—','9.8.5','9.8.6','9.8.7']);
  expect(buttons()[5].disabled).toBe(true);
  fireEvent.click(buttons()[2]);
  expect(within(screen.getByRole('dialog')).getByRole('row', {name: /^9\.8\.2 /})).toBeTruthy();
});
it('clears values and open history after a failed refresh and recovers with the next real check', async () => {
  vi.useFakeTimers();
  const fetch = vi.fn().mockResolvedValueOnce(ok(live())).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(ok(live()));
  vi.stubGlobal('fetch', fetch);
  render(<VersionTracker locale="en" />);
  await act(async () => {});
  expect(status()).toBe('Checked every 10 minutes');
  fireEvent.click(buttons()[0]);
  expect(screen.getByRole('dialog')).toBeTruthy();
  await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
  expect(status()).toBe('The tracker is currently unavailable.');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(buttons().every(button => button.disabled)).toBe(true);
  await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
  expect(status()).toBe('Checked every 10 minutes');
  expect(buttons().some(button => button.disabled)).toBe(false);
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('retains unknown branch placeholders when the standalone monitor supplies only two live clients', async () => {
  const response = live();
  response.branches = response.branches.slice(0, 2);
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(ok(response)));
  render(<VersionTracker locale="en" />);
  await waitFor(() => expect(status()).toBe('Source unavailable'));
  expect(buttons().map(button => button.querySelector('strong')?.textContent)).toEqual(['9.8.0','9.8.1', ...Array(6).fill('—')]);
  expect(buttons().map(button => button.disabled)).toEqual([false,false, ...Array(6).fill(true)]);
});

it('renders current SSR observations and waits one minute before the first refresh', async () => {
  vi.useFakeTimers(); const data = live() as TrackerData; const initial = {data,capturedAt:Date.now()};
  const fetch=vi.fn().mockResolvedValue(ok(data));vi.stubGlobal('fetch',fetch);
  const html=renderToString(<VersionTracker locale="en" initial={initial}/>);
  expect(html).toContain('9.8.0');expect(html).toContain('9.8.7');
  render(<VersionTracker locale="en" initial={initial}/>);
  expect(status()).toBe('Checked every 10 minutes');expect(buttons().some(button=>button.disabled)).toBe(false);
  await act(async()=>{await vi.advanceTimersByTimeAsync(59_999);});expect(fetch).not.toHaveBeenCalled();
  await act(async()=>{await vi.advanceTimersByTimeAsync(1);});expect(fetch).toHaveBeenCalledTimes(1);
});
it('an unavailable SSR seed keeps every branch blank and retries only at the next refresh',async()=>{
  vi.useFakeTimers();const fetch=vi.fn().mockResolvedValue(ok(live()));vi.stubGlobal('fetch',fetch);
  render(<VersionTracker locale="en" initial={null}/>);
  expect(status()).toBe('The tracker is currently unavailable.');expect(buttons()).toHaveLength(8);
  expect(buttons().every(button=>button.disabled)).toBe(true);expect(fetch).not.toHaveBeenCalled();
  await act(async()=>{await vi.advanceTimersByTimeAsync(60_000);});expect(fetch).toHaveBeenCalledTimes(1);
  expect(status()).toBe('Checked every 10 minutes');

});
