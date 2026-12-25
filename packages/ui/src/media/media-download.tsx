'use client';

import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { translateUiText, type Locale } from '@tof-hub/i18n';
import { useOptionalToast } from '../primitives/toast';

export type MediaFormat = 'png' | 'webp' | 'gif';
type Failure = 'missing' | 'temporary' | 'invalid' | 'large' | 'unsupported';
export type MediaProgress = {received: number; total: number | null};
type MediaRequest = {src: string; filename: string; format: MediaFormat};
type DownloadState = {scope: string; request: MediaRequest} & (
  {status: 'loading'; progress: MediaProgress | null} | {status: 'done' | Failure}
);
const mime = {png: 'image/png', webp: 'image/webp', gif: 'image/gif'} as const;

// Keep a whole-image Blob bounded. Larger originals can be opened directly and
// transferred by the browser itself (without holding the file in browser JS).
export const MAX_BUFFERED_MEDIA_BYTES = 64 * 1024 * 1024;

export class MediaRequestError extends Error {
  constructor(readonly reason: Failure) { super(reason); }
}

function knownLength(response: Response): number | null {
  const encoded = response.headers.get('content-encoding')?.trim().toLowerCase();
  if ((encoded && encoded !== 'identity') || response.headers.has('transfer-encoding')) return null;
  const value = response.headers.get('content-length');
  if (!value || !/^\d+$/.test(value)) return null;
  const size = Number(value);
  return Number.isSafeInteger(size) && size > 0 ? size : null;
}

export async function requestMediaBlob(src: string, format: MediaFormat, signal: AbortSignal, onProgress?: (progress: MediaProgress) => void): Promise<Blob> {
  const response = await fetch(src, { credentials: 'omit', referrerPolicy: 'no-referrer', signal });
  const reject = (reason: Failure): never => {
    // Avoid downloading the rest of an unsuitable response.
    void response.body?.cancel().catch(() => {});
    throw new MediaRequestError(reason);
  };
  if (!response.ok) reject(response.status === 404 || response.status === 410 ? 'missing' : response.status >= 500 || response.status === 429 ? 'temporary' : 'invalid');
  if (response.status === 206) reject('invalid');
  const contentType = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (contentType && contentType !== mime[format] && contentType !== 'application/octet-stream') reject('invalid');
  const total = knownLength(response);
  if (total !== null && total > MAX_BUFFERED_MEDIA_BYTES) reject('large');
  let blob: Blob;
  if (!response.body) {
    // Without stream access it is unsafe to buffer a response of unknown size,
    // and there are no received byte counts to report.
    if (total === null) reject('unsupported');
    onProgress?.({received: 0, total: null});
    blob = await response.blob();
    if (blob.size > MAX_BUFFERED_MEDIA_BYTES) throw new MediaRequestError('large');
  } else {
    const reader = response.body.getReader();
    const chunks: Uint8Array<ArrayBuffer>[] = [];
    let received = 0;
    const cancel = () => void reader.cancel().catch(() => {});
    signal.addEventListener('abort', cancel, {once: true});
    try {
      onProgress?.({received, total});
      while (true) {
        if (signal.aborted) throw new MediaRequestError('temporary');
        const {value, done} = await reader.read();
        if (signal.aborted) throw new MediaRequestError('temporary');
        if (done) break;
        if (!value?.byteLength) continue;
        received += value.byteLength;
        if (received > MAX_BUFFERED_MEDIA_BYTES) throw new MediaRequestError('large');
        if (total !== null && received > total) throw new MediaRequestError('temporary');
        chunks.push(new Uint8Array(value));
        onProgress?.({received, total});
      }
      blob = new Blob(chunks, {type: contentType || mime[format]});
    } catch (error) {
      cancel();
      throw error;
    } finally {
      signal.removeEventListener('abort', cancel);
      reader.releaseLock();
    }
  }
  if (signal.aborted) throw new MediaRequestError('temporary');
  if (total !== null && blob.size !== total) throw new MediaRequestError('temporary');
  const type = (contentType || blob.type).split(';')[0].trim().toLowerCase();
  if (!blob.size || (type && type !== mime[format] && type !== 'application/octet-stream')) throw new MediaRequestError('invalid');
  // Do not save a proxy error document or a WebP disguised as a PNG.
  const header = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
  const ascii = (start: number, end: number) => String.fromCharCode(...header.slice(start, end));
  const valid = format === 'png' ? [137,80,78,71,13,10,26,10].every((value, index) => header[index] === value)
    : format === 'webp' ? ascii(0,4) === 'RIFF' && ascii(8,12) === 'WEBP'
      : ['GIF87a','GIF89a'].includes(ascii(0,6));
  if (!valid) throw new MediaRequestError('invalid');
  return blob;
}

export function mediaFailure(error: unknown): Failure {
  return error instanceof MediaRequestError ? error.reason : 'temporary';
}

export function mediaFailureText(format: MediaFormat, failure: Failure, locale: Locale, hasWebp = false): string {
  const label = (en: string, ru: string) => locale === 'ru' ? ru : translateUiText(en, locale);
  const fallback = hasWebp ? ' ' + label('WebP preview is still available.', 'Превью WebP остаётся доступным.') : '';
  if (failure === 'large') return label('This file is too large to prepare here. Open it directly to save it.', 'Файл слишком большой для загрузки здесь. Откройте его напрямую, чтобы сохранить.') + fallback;
  if (failure === 'unsupported') return label('Open the file directly to save it.', 'Откройте файл напрямую, чтобы сохранить.') + fallback;
  if (format === 'png') {
    const message = failure === 'missing'
      ? label('Original PNG is unavailable.', 'Оригинал PNG недоступен.')
      : failure === 'temporary'
        ? label('Original PNG is temporarily unavailable. Try again later.', 'Оригинал PNG временно недоступен. Попробуйте позже.')
        : label('Could not retrieve the original PNG. Try again.', 'Не удалось получить оригинал PNG. Попробуйте снова.');
    return message + fallback;
  }
  return failure === 'missing'
    ? label('This file is unavailable.', 'Этот файл недоступен.')
    : label('Download failed. Try again later.', 'Не удалось скачать файл. Попробуйте позже.');
}

/** Only a same-origin HTTP(S) image URL is suitable for opening directly. */
export function safeMediaHref(src: string, format: MediaFormat, base?: string): string | null {
  try {
    const origin = new URL(base ?? window.location.href);
    const url = new URL(src, origin);
    if (url.origin !== origin.origin || !['http:', 'https:'].includes(url.protocol) || url.username || url.password
      || !url.pathname.toLowerCase().endsWith('.' + format)) return null;
    return url.href;
  } catch { return null; }
}

export function saveMediaBlob(blob: Blob, filename: string) {
  const blobUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = blobUrl;
  anchor.download = filename;
  let handedOff = false;
  try {
    document.body.appendChild(anchor);
    anchor.click();
    handedOff = true;
  } finally {
    anchor.remove();
    // Give the browser time to claim the URL; it is not proof the user saved the file.
    if (handedOff) window.setTimeout(() => URL.revokeObjectURL(blobUrl), 30_000);
    else URL.revokeObjectURL(blobUrl);
  }
}

/** Each explicit action owns its request. A late response cannot update a different gallery item. */
export function useMediaDownload(scope: string) {
  const [state, setState] = useState<DownloadState | null>(null);
  const active = useRef<{scope: string; controller: AbortController} | null>(null);
  const current = state?.scope === scope ? state : null;

  useEffect(() => () => {
    if (active.current?.scope === scope) {
      active.current.controller.abort();
      active.current = null;
    }
  }, [scope]);
  useEffect(() => {
    if (current?.status !== 'done') return;
    const timer = window.setTimeout(() => setState(previous => previous === current ? null : previous), 7000);
    return () => window.clearTimeout(timer);
  }, [current]);

  const start = useCallback(async (src: string, filename: string, format: MediaFormat) => {
    if (!src || active.current?.scope === scope) return;
    active.current?.controller.abort();
    const controller = new AbortController();
    const request = {src, filename, format};
    active.current = {scope, controller};
    setState({scope, request, status: 'loading', progress: null});
    let idleTimer = 0;
    const refreshTimeout = () => {
      window.clearTimeout(idleTimer);
      idleTimer = window.setTimeout(() => controller.abort(), 30_000);
    };
    refreshTimeout();
    const maxTime = window.setTimeout(() => controller.abort(), 300_000);
    let last: MediaProgress | null = null;
    try {
      const blob = await requestMediaBlob(src, format, controller.signal, progress => {
        if (active.current?.controller !== controller) return;
        refreshTimeout();
        const changed = !last || progress.total !== last.total ||
          (progress.total ? Math.floor(progress.received / progress.total * 100) !== Math.floor(last.received / progress.total * 100) : progress.received - last.received >= 524288);
        if (changed) {
          last = progress;
          setState({scope, request, status: 'loading', progress});
        }
      });
      if (active.current?.controller !== controller) return;
      if (controller.signal.aborted) throw new MediaRequestError('temporary');
      saveMediaBlob(blob, filename);
      setState({scope, request, status: 'done'});
    } catch (error) {
      if (active.current?.controller !== controller) return;
      setState({scope, request, status: mediaFailure(error)});
    } finally {
      window.clearTimeout(idleTimer);
      window.clearTimeout(maxTime);
      if (active.current?.controller === controller) active.current = null;
    }
  }, [scope]);

  const reset = useCallback(() => {
    active.current?.controller.abort(); active.current = null; setState(null);
  }, []);

  return useMemo(() => {
    const busy = current?.status === 'loading';
    const done = current?.status === 'done' ? current.request.format : null;
    const failure = current && current.status !== 'loading' && current.status !== 'done'
      ? {format: current.request.format, reason: current.status} : null;
    return {start, reset, busy, done, failure, state: current};
  }, [current, start, reset]);
}

type FeedbackProps = {
  download: ReturnType<typeof useMediaDownload>;
  locale: Locale;
  alternative?: MediaRequest;
  returnFocus?: () => void;
};

function FeedbackBody({download, locale, alternative, returnFocus, announce = true}: FeedbackProps & {announce?: boolean}) {
  const state = download.state;
  if (!state) return null;
  const t = (en: string, ru: string) => locale === 'ru' ? ru : translateUiText(en, locale);
  const request = state.request;
  const webp = request.format === 'png' ? alternative : undefined;
  const progress = state.status === 'loading' ? state.progress : null;
  const text = state.status === 'loading'
    ? progress ? t('Downloading file…', 'Загрузка файла…') : t('Preparing download…', 'Подготовка скачивания…')
    : state.status === 'done'
      ? t('File handed to your browser. Check Downloads.', 'Файл передан браузеру. Проверьте загрузки.')
      : mediaFailureText(request.format, state.status, locale, Boolean(webp));
  const href = state.status !== 'loading' ? safeMediaHref(request.src, request.format) : null;
  const retry = download.failure && download.failure.reason !== 'large' && download.failure.reason !== 'unsupported';
  return <>
    <div role={announce ? 'status' : undefined} aria-live={announce ? 'polite' : undefined} aria-atomic={announce || undefined} className="tof-media-transfer-message">
      <strong>{request.format.toUpperCase()}</strong><span>{text}</span>
    </div>
    {state.status === 'loading' && <div className="tof-media-transfer-progress">
      <progress aria-label={t('Downloading file…', 'Загрузка файла…')}
        max={progress?.total ?? undefined} value={progress?.total ? progress.received : undefined} />
      {progress?.total && <span aria-hidden="true">{Math.min(100, Math.floor(progress.received / progress.total * 100))}%</span>}
    </div>}
    {state.status !== 'loading' && (retry || href || webp) && <div className="tof-media-transfer-actions">
      {retry && <button type="button" onClick={() => { returnFocus?.(); void download.start(request.src, request.filename, request.format); }}>{t('Retry', 'Повторить')}</button>}
      {href && <a href={href} target="_blank" rel="noopener noreferrer">{t('Open file in browser', 'Открыть файл в браузере')}</a>}
      {webp && <button type="button" onClick={() => { returnFocus?.(); void download.start(webp.src, webp.filename, webp.format); }}>{t('Download WebP', 'Скачать WebP')}</button>}
    </div>}
  </>;
}

export function MediaDownloadFeedback({download, locale, alternative, returnFocus, className = ''}: FeedbackProps & {className?: string}) {
  if (!download.state) return null;
  const close = locale === 'ru' ? 'Закрыть' : translateUiText('Close', locale);
  return <aside className={'tof-media-transfer-notice ' + className} onClick={event => event.stopPropagation()}>
    <FeedbackBody download={download} locale={locale} alternative={alternative} returnFocus={returnFocus} />
    {!download.busy && <button className="tof-media-transfer-close" type="button" aria-label={close}
      onClick={() => {download.reset(); returnFocus?.();}}>×</button>}
  </aside>;
}

export function MediaDownloadButton({src, filename, format, webpSrc, locale = 'en', children, className, title}: {
  src: string;
  filename: string;
  format: MediaFormat;
  webpSrc?: string;
  locale?: Locale;
  children: ReactNode;
  className?: string;
  title?: string;
}) {
  const download = useMediaDownload(src);
  const toast = useOptionalToast();
  const id = useId();
  const notify = toast?.notify, dismiss = toast?.dismiss;
  const [modal, setModal] = useState<HTMLElement | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const returnFocus = useCallback(() => trigger.current?.focus({preventScroll: true}), []);
  const alternative = useMemo<MediaRequest | undefined>(() => format === 'png' && webpSrc
    ? {src: webpSrc, filename: filename.replace(/\.[^.]+$/, '') + '.webp', format: 'webp'} : undefined,
  [filename, format, webpSrc]);

  useEffect(() => {
    if (!notify || modal || !download.state) { dismiss?.(id); return; }
    notify(<FeedbackBody download={download} locale={locale} alternative={alternative} returnFocus={returnFocus} announce={false} />,
      {id, duration: null, tone: download.failure ? 'error' : 'info'});
  }, [notify, dismiss, id, modal, download, locale, alternative, returnFocus]);
  useEffect(() => () => dismiss?.(id), [dismiss, id]);

  if (!src) return null;
  return <>
    <button ref={trigger} type="button" data-media-download className={className} title={title}
      aria-busy={download.busy || undefined} aria-disabled={download.busy || undefined}
      onClick={event => {
        event.stopPropagation();
        if (download.busy) return;
        setModal(event.currentTarget.closest<HTMLElement>('[role="dialog"]'));
        void download.start(src, filename, format);
      }}>
      {children}
    </button>
    {download.state && (modal || !notify) && createPortal(
      <MediaDownloadFeedback download={download} locale={locale} alternative={alternative} returnFocus={returnFocus}
        className={modal ? 'tof-media-transfer-in-modal' : 'tof-media-transfer-viewport'} />,
      modal ?? document.body,
    )}
  </>;
}
