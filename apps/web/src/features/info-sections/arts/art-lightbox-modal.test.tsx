import { act, fireEvent, render, screen, within, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ArtsCatalogView } from './arts-catalog-view';

const items = ['first', 'second', 'third'].map((id, index) => ({
  id, title: id, addedInRevision: 3 - index, width: 2270, height: 1080,
  sourcePath: `Hotta/Content/${id}`,
  thumbUrl: `/game-assets/webp/Hotta/Content/${id}_thumb.webp`,
  webpUrl: `/game-assets/webp/Hotta/Content/${id}.webp`,
  pngUrl: `/game-assets/png/Hotta/Content/${id}.png`,
}));

function open() {
  render(<ArtsCatalogView initialData={{ total: items.length, items }} />);
  return screen.getByRole('dialog');
}

function img(dialog: HTMLElement, id: string) {
  const element = dialog.querySelector<HTMLImageElement>(`img[src$="/${id}.webp"]`);
  if (!element) throw new Error(`Missing ${id}.webp`);
  return element;
}

beforeEach(() => window.history.replaceState(null, '', '/info/arts/?lang=en&art=first'));
afterEach(() => vi.unstubAllGlobals());

describe('Arts gallery navigation with independent WebP previews', () => {
  it('loads the full-size WebP and thumbnail only, switching before the full image decodes', async () => {
    const dialog = open();
    const controls = within(dialog);
    const first = img(dialog, 'first');
    expect(dialog.querySelector('img[src$=".png"]')).toBeNull();
    fireEvent.load(first);
    fireEvent.click(controls.getByRole('button', { name: 'Next image' }));
    expect(new URL(location.href).searchParams.get('art')).toBe('second');
    expect(dialog.getAttribute('aria-label')).toBe('second');
    expect(first.isConnected).toBe(false);
    expect(controls.getByRole('status').textContent).toBe('Loading image…');

    const thumbnail = img(dialog, 'second_thumb');
    const full = img(dialog, 'second');
    fireEvent.load(thumbnail);
    expect(controls.getByRole('img', { name: 'second' })).toBe(thumbnail);
    expect([thumbnail.width, thumbnail.height]).toEqual([full.width, full.height]);
    let finishDecode!: () => void;
    full.decode = () => new Promise<void>(resolve => { finishDecode = resolve; });
    fireEvent.load(full);
    expect(controls.getByRole('img', { name: 'second' })).toBe(thumbnail);
    await act(async () => finishDecode());
    expect(controls.getByRole('img', { name: 'second' })).toBe(full);
    expect(thumbnail.isConnected).toBe(false);
    expect(dialog.querySelector('img[src$=".png"]')).toBeNull();
  });

  it('keeps the latest selection through keyboard, wraparound and late load/error', () => {
    const dialog = open();
    const controls = within(dialog);
    fireEvent.keyDown(dialog, { key: 'ArrowRight' });
    const stale = img(dialog, 'second');
    fireEvent.keyDown(dialog, { key: 'ArrowLeft' });
    fireEvent.click(controls.getByRole('button', { name: 'Previous image' }));
    fireEvent.load(stale);
    fireEvent.error(stale);
    expect(new URL(location.href).searchParams.get('art')).toBe('third');
    expect(stale.isConnected).toBe(false);
    fireEvent.load(img(dialog, 'third'));
    expect(controls.queryByRole('status')).toBeNull();
    expect(controls.getByRole('img', { name: 'third' })).toBe(img(dialog, 'third'));
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(location.search).toBe('?lang=en');
  });

  it('retains the visible thumbnail when the full WebP fails and can navigate after both fail', () => {
    const dialog = open();
    const controls = within(dialog);
    fireEvent.load(img(dialog, 'first_thumb'));
    fireEvent.error(img(dialog, 'first'));
    expect(controls.getByRole('img', { name: 'first' })).toBe(img(dialog, 'first_thumb'));
    expect(controls.getByRole('status').textContent).toBe('Full image unavailable. Showing preview.');
    fireEvent.keyDown(dialog, { key: 'ArrowRight' });
    fireEvent.error(img(dialog, 'second_thumb'));
    fireEvent.error(img(dialog, 'second'));
    expect(controls.getByRole('status').textContent).toBe('Image unavailable');
    fireEvent.keyDown(dialog, { key: 'ArrowRight' });
    expect(new URL(location.href).searchParams.get('art')).toBe('third');
  });

  it('requests an original only explicitly, reports 503 and retries once clicked, keeping WebP visible', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response(null, {status: 503}))
      .mockResolvedValueOnce(new Response(null, {status: 404}));
    vi.stubGlobal('fetch', fetch);
    const dialog = open();
    const controls = within(dialog);
    const webp = img(dialog, 'first');
    fireEvent.load(webp);
    expect(fetch).not.toHaveBeenCalled();
    fireEvent.click(controls.getByRole('button', {name: 'View original PNG'}));
    await waitFor(() => expect(controls.getByRole('status').textContent).toContain('temporarily unavailable'));
    expect(controls.getByRole('img', {name: 'first'})).toBe(webp);
    expect(fetch.mock.calls[0][0]).toBe(items[0].pngUrl);
    fireEvent.click(controls.getByRole('button', {name: 'View original PNG'}));
    await waitFor(() => expect(controls.getByRole('status').textContent).toContain('Original PNG is unavailable.'));
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(controls.getByRole('img', {name: 'first'})).toBe(webp);
    fireEvent.keyDown(dialog, {key: 'ArrowRight'});
    expect(dialog.querySelector('img[src$=".png"]')).toBeNull();
    expect(controls.getByRole('status').textContent).not.toContain('Original PNG');
  });
});
