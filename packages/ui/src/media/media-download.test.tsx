import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Blob as NodeBlob } from 'node:buffer';
import { SUPPORTED_LOCALES, translateUiText } from '@tof-hub/i18n';
import { ToastProvider } from '../primitives/toast';
import { Lightbox } from '../overlay/lightbox';
import { MAX_BUFFERED_MEDIA_BYTES, MediaDownloadButton, mediaFailureText, requestMediaBlob, safeMediaHref, saveMediaBlob } from './media-download';

const png = '/game-assets/png/Hotta/Content/example.png';
const webp = '/game-assets/webp/Hotta/Content/example.webp';
const signature = new Uint8Array([137,80,78,71,13,10,26,10]);
const rest = new Uint8Array(8);
const webpMagic = Uint8Array.from([82,73,70,70,0,0,0,0,87,69,66,80]);

function mockBrowser() {
  // Keep the real browser Blob API in the Node-backed jsdom fixture.
  vi.stubGlobal('Blob', NodeBlob);
  const base = URL;
  const create = vi.fn(() => 'blob:download-fixture');
  const revoke = vi.fn();
  vi.stubGlobal('URL', class extends base {static createObjectURL = create; static revokeObjectURL = revoke;});
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  return {create, revoke, click};
}

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function streamed(headers: HeadersInit) {
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({start(value) {controller = value;}});
  return {response: new Response(body, {headers}), controller};
}

describe('media transfer notices and progressive original download', () => {
  it('shows preparation, reliable received-byte progress, and handoff without changing the download label', async () => {
    const {click} = mockBrowser();
    const fixture = streamed({'content-type':'image/png', 'content-length':'16'});
    let resolve!: (response: Response) => void;
    const fetch = vi.fn(() => new Promise<Response>(value => {resolve = value;}));
    vi.stubGlobal('fetch', fetch);
    render(<Lightbox isOpen onClose={()=>{}} src={png} webpSrc={webp} alt="Artwork" zoomable={false}/>);
    const button = screen.getByRole('button', {name:'Download PNG'});
    expect(fetch).not.toHaveBeenCalled();
    fireEvent.click(button);
    expect(screen.getByRole('status').textContent).toContain('Preparing download');
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect(button.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(button);
    expect(fetch).toHaveBeenCalledTimes(1);
    await act(async () => { resolve(fixture.response); });
    await waitFor(()=>expect(screen.getByRole('progressbar').getAttribute('max')).toBe('16'));
    await act(async()=>{fixture.controller.enqueue(signature);});
    await waitFor(()=>expect(screen.getByRole('progressbar').getAttribute('value')).toBe('8'));
    expect(screen.getByText('50%')).toBeTruthy();
    expect(click).not.toHaveBeenCalled();
    await act(async()=>{fixture.controller.enqueue(rest);fixture.controller.close();});
    await waitFor(()=>expect(click).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('status').textContent).toContain('File handed to your browser');
    expect(screen.getByRole('button',{name:'Download PNG'})).toBe(button);
    expect(screen.getByRole('link',{name:'Open file in browser'}).getAttribute('href')).toBe(new URL(png,window.location.href).href);
    expect(screen.getByRole('link',{name:'Open file in browser'}).getAttribute('rel')).toContain('noopener');
    expect(screen.getByAltText('Artwork').getAttribute('src')).toBe(webp);
  });

  it.each([{}, {'content-length':'8','content-encoding':'gzip'}] as Record<string,string>[])('uses indeterminate progress when byte length is not reliable', async headers => {
    const {click}=mockBrowser();
    const fixture=streamed({'content-type':'image/png',...headers});
    vi.stubGlobal('fetch',vi.fn().mockResolvedValue(fixture.response));
    render(<MediaDownloadButton src={png} filename="example.png" format="png">PNG</MediaDownloadButton>);
    fireEvent.click(screen.getByRole('button',{name:'PNG'}));
    await waitFor(()=>expect(screen.getByRole('progressbar')).toBeTruthy());
    expect(screen.getByRole('progressbar').hasAttribute('value')).toBe(false);
    await act(async()=>{fixture.controller.enqueue(signature);fixture.controller.close();});
    await waitFor(()=>expect(click).toHaveBeenCalledTimes(1));
  });

  it('exposes retry and the known WebP alternative only after a failed PNG request, without automatic fallback', async () => {
    const {click}=mockBrowser();
    const fetch=vi.fn().mockResolvedValueOnce(new Response(null,{status:503}))
      .mockResolvedValueOnce(new Response(webpMagic,{headers:{'content-type':'image/webp','content-length':String(webpMagic.length)}}));
    vi.stubGlobal('fetch',fetch);
    render(<Lightbox variant="art" isOpen onClose={()=>{}} src={png} webpSrc={webp} alt="Artwork" zoomable={false}/>);
    fireEvent.click(screen.getByRole('button',{name:'Download PNG'}));
    await waitFor(()=>expect(screen.getByRole('status').textContent).toContain('Original PNG is temporarily unavailable'));
    const dialog=screen.getByRole('dialog');
    expect(within(dialog).getByRole('button',{name:'Retry'})).toBeTruthy();
    expect(within(dialog).getByRole('link',{name:'Open file in browser'})).toBeTruthy();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(click).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button',{name:'Download WebP'}));
    await waitFor(()=>expect(click).toHaveBeenCalledTimes(1));
    expect(fetch.mock.calls.map(call=>call[0])).toEqual([png,webp]);
    expect(screen.getByRole('status').textContent).toContain('WEBP');
  });

  it('does not buffer an original larger than the memory cap, offering an explicit direct-open alternative', async()=>{
    const {click}=mockBrowser();
    const fetch=vi.fn().mockResolvedValue(new Response(signature,{headers:{'content-type':'image/png','content-length':String(MAX_BUFFERED_MEDIA_BYTES+1)}}));
    vi.stubGlobal('fetch',fetch);
    render(<MediaDownloadButton src={png} filename="example.png" format="png">PNG</MediaDownloadButton>);
    fireEvent.click(screen.getByRole('button',{name:'PNG'}));
    await waitFor(()=>expect(screen.getByRole('status').textContent).toContain('too large'));
    expect(click).not.toHaveBeenCalled();
    expect(screen.getByRole('link',{name:'Open file in browser'})).toBeTruthy();
    expect(screen.queryByRole('button',{name:'Retry'})).toBeNull();
  });

  it('cancels stale scope changes and cannot save or report a different gallery image', async()=>{
    const {click}=mockBrowser();
    let resolve!: (response: Response)=>void;
    const fetch=vi.fn((_src:string,_init:RequestInit)=>new Promise<Response>(r=>{resolve=r;}));
    vi.stubGlobal('fetch',fetch);
    const view=render(<Lightbox isOpen onClose={()=>{}} src={png} webpSrc={webp} alt="Artwork" zoomable={false}/>);
    fireEvent.click(screen.getByRole('button',{name:'Download PNG'}));
    const signal=fetch.mock.calls[0][1].signal!;
    view.rerender(<Lightbox isOpen onClose={()=>{}} src="/game-assets/png/new.png" webpSrc="/game-assets/webp/new.webp" alt="New art" zoomable={false}/>);
    expect(signal.aborted).toBe(true);
    await act(async()=>{resolve(new Response(signature,{headers:{'content-type':'image/png'}}));});
    expect(click).not.toHaveBeenCalled();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('uses the existing toast viewport for ordinary cards, keeps modal recovery controls in that dialog', async()=>{
    mockBrowser();
    vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response(null,{status:404})));
    render(<ToastProvider><MediaDownloadButton src={png} filename="example.png" format="png">Card PNG</MediaDownloadButton>
      <div role="dialog" aria-label="Local detail"><MediaDownloadButton src="/game-assets/png/detail.png" filename="detail.png" format="png">Detail PNG</MediaDownloadButton></div></ToastProvider>);
    fireEvent.click(screen.getByRole('button',{name:'Card PNG'}));
    await waitFor(()=>expect(within(screen.getByLabelText('Notifications')).getByText(/Original PNG is unavailable/)).toBeTruthy());
    fireEvent.click(screen.getByRole('button',{name:'Detail PNG'}));
    const dialog=screen.getByRole('dialog');
    await waitFor(()=>expect(within(dialog).getByText(/Original PNG is unavailable/)).toBeTruthy());
    expect(within(dialog).getByRole('button',{name:'Retry'})).toBeTruthy();
  });

  it('rejects partial/truncated files and proxy content without saving anything', async()=>{
    mockBrowser();
    const fetch=vi.fn().mockResolvedValueOnce(new Response(signature,{status:206}))
      .mockResolvedValueOnce(new Response(signature,{headers:{'content-type':'image/png','content-length':'16'}}))
      .mockResolvedValueOnce(new Response('<html>error</html>',{headers:{'content-type':'text/html'}}));
    vi.stubGlobal('fetch',fetch);
    const signal=new AbortController().signal;
    await expect(requestMediaBlob(png,'png',signal)).rejects.toMatchObject({reason:'invalid'});
    await expect(requestMediaBlob(png,'png',signal)).rejects.toMatchObject({reason:'temporary'});
    await expect(requestMediaBlob(png,'png',signal)).rejects.toMatchObject({reason:'invalid'});
  });

  it('offers only safe same-origin original image URLs',()=>{
    const base='https://example.com/gallery/';
    expect(safeMediaHref('/game-assets/png/image.png','png',base)).toBe('https://example.com/game-assets/png/image.png');
    for(const bad of ['https://other.example/image.png','javascript:alert(1)','data:image/png;base64,AA','https://u:p@example.com/a.png','/page','/image.webp']){
      expect(safeMediaHref(bad,'png',base)).toBeNull();
    }
  });

  it('revokes a handed-off object URL after safe delay, and immediately on failed handoff',()=>{
    vi.useFakeTimers();
    const {click,revoke}=mockBrowser();
    const blob=new Blob([signature],{type:'image/png'});
    saveMediaBlob(blob,'example.png');
    expect(revoke).not.toHaveBeenCalled();
    vi.advanceTimersByTime(30_000);
    expect(revoke).toHaveBeenCalledWith('blob:download-fixture');
    click.mockImplementationOnce(()=>{throw new Error('fixture');});
    expect(()=>saveMediaBlob(blob,'example.png')).toThrow();
    expect(revoke).toHaveBeenCalledTimes(2);
  });

  it('localizes every new media state in all supported cultures',()=>{
    for(const locale of SUPPORTED_LOCALES.filter(value=>value!=='en')){
      for(const message of ['Preparing download…','Downloading file…','File handed to your browser. Check Downloads.','Open file in browser']){
        expect(translateUiText(message,locale)).not.toBe(message);
      }
      expect(mediaFailureText('png','large',locale)).not.toBe(mediaFailureText('png','large','en'));
    }
  });
});
