import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SUPPORTED_LOCALES } from '@tof-hub/i18n';
import { Lightbox } from './lightbox';
import { mediaFailureText, MediaDownloadButton } from '../media/media-download';

const png = '/game-assets/png/Hotta/Content/art.png';
const webp = '/game-assets/webp/Hotta/Content/art.webp';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('independent media originals', () => {
  it.each([503, 404, 'network'] as const)('shows a useful error and retries the original (%s)', async (failure) => {
    const fetch = vi.fn();
    if (failure === 'network') fetch.mockRejectedValueOnce(new TypeError('network'));
    else fetch.mockResolvedValueOnce(new Response(null, {status: failure}));
    fetch.mockResolvedValueOnce(new Response(new Uint8Array([137,80,78,71,13,10,26,10]), {headers: {'content-type': 'image/png'}}));
    vi.stubGlobal('fetch', fetch);
    const base = URL;
    const create = vi.fn(() => 'blob:test-image');
    vi.stubGlobal('URL', class extends base {static createObjectURL = create; static revokeObjectURL = vi.fn();});
    const save = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    render(<Lightbox isOpen onClose={() => {}} src={png} webpSrc={webp} alt="Artwork" title="Artwork" zoomable={false}/>);
    expect(screen.getByAltText('Artwork').getAttribute('src')).toBe(webp);
    expect(fetch).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', {name: 'Download PNG'}));
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain(failure === 404 ? 'Original PNG is unavailable.' : 'Original PNG is temporarily unavailable.'));
    expect(screen.getByAltText('Artwork').getAttribute('src')).toBe(webp);
    expect(save).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', {name: 'Download PNG'}));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(fetch.mock.calls.map(call => call[0])).toEqual([png, png]);
    expect(screen.getByRole('status').textContent).toContain('File handed to your browser');
    expect(screen.getByAltText('Artwork').getAttribute('src')).toBe(webp);
  });

  it('does not save a proxy HTML response as PNG and card download does not open a failed link', async () => {
    const fetch = vi.fn().mockResolvedValue(new Response('<html>Offline</html>', {headers: {'content-type':'text/html'}}));
    vi.stubGlobal('fetch', fetch);
    const save = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    render(<MediaDownloadButton src={png} filename="art.png" format="png" locale="ru">PNG</MediaDownloadButton>);
    fireEvent.click(screen.getByRole('button', {name:'PNG'}));
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Не удалось получить оригинал PNG'));
    expect(save).not.toHaveBeenCalled();
  });

  it('uses the canonical WebP counterpart even when only the original path was supplied', () => {
    render(<Lightbox isOpen onClose={() => {}} src={png} alt="Artwork" zoomable={false}/>);
    expect(screen.getByAltText('Artwork').getAttribute('src')).toBe(webp);
  });

  it('has localized temporary and missing-original text for every supported culture', () => {
    const english = mediaFailureText('png', 'temporary', 'en', true);
    for (const locale of SUPPORTED_LOCALES.filter(value => value !== 'en')) {
      expect(mediaFailureText('png', 'temporary', locale, true)).not.toBe(english);
      expect(mediaFailureText('png', 'missing', locale)).not.toBe(mediaFailureText('png','missing','en'));
    }
  });
});
