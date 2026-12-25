'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { translateUiText, type Locale } from '@tof-hub/i18n';

export type MediaFormat = 'png' | 'webp' | 'gif';
type Failure = 'missing' | 'temporary' | 'invalid';
type DownloadState = {scope: string; format: MediaFormat; status: 'loading' | 'done' | Failure};
const mime = {png: 'image/png', webp: 'image/webp', gif: 'image/gif'} as const;

export class MediaRequestError extends Error {
  constructor(readonly reason: Failure) { super(reason); }
}

export async function requestMediaBlob(src: string, format: MediaFormat, signal: AbortSignal): Promise<Blob> {
  const response = await fetch(src, { credentials: 'omit', referrerPolicy: 'no-referrer', signal });
  if (!response.ok) throw new MediaRequestError(response.status === 404 || response.status === 410 ? 'missing' : response.status >= 500 || response.status === 429 ? 'temporary' : 'invalid');
  const blob = await response.blob();
  // Do not save a proxy error document or a WebP disguised as a PNG.
  const type = (response.headers.get('content-type') || blob.type).split(';')[0].trim().toLowerCase();
  if (!blob.size || (type && type !== mime[format] && type !== 'application/octet-stream')) {
    throw new MediaRequestError('invalid');
  }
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
  if (format === 'png') {
    const message = failure === 'missing'
      ? label('Original PNG is unavailable.', 'Оригинал PNG недоступен.')
      : failure === 'temporary'
        ? label('Original PNG is temporarily unavailable. Try again later.', 'Оригинал PNG временно недоступен. Попробуйте позже.')
        : label('Could not retrieve the original PNG. Try again.', 'Не удалось получить оригинал PNG. Попробуйте снова.');
    return hasWebp ? message + ' ' + label('WebP preview is still available.', 'Превью WebP остаётся доступным.') : message;
  }
  return failure === 'missing'
    ? label('This file is unavailable.', 'Этот файл недоступен.')
    : label('Download failed. Try again later.', 'Не удалось скачать файл. Попробуйте позже.');
}

export function saveMediaBlob(blob: Blob, filename: string) {
  const blobUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = blobUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 2000);
}

/** Each explicit action owns its request. A late response cannot update a different gallery item. */
export function useMediaDownload(scope: string, locale: Locale) {
  const [state, setState] = useState<DownloadState | null>(null);
  const active = useRef<AbortController | null>(null);
  useEffect(() => {
    setState(null);
    return () => {
      active.current?.abort();
      active.current = null;
    };
  }, [scope]);
  const current = state?.scope === scope ? state : null;

  async function start(src: string, filename: string, format: MediaFormat) {
    if (!src) return;
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setState({scope, format, status: 'loading'});
    const timeout = window.setTimeout(() => controller.abort(), 30_000);
    try {
      const blob = await requestMediaBlob(src, format, controller.signal);
      if (active.current !== controller) return;
      saveMediaBlob(blob, filename);
      setState({scope, format, status: 'done'});
      window.setTimeout(() => { if (active.current === controller) setState(null); }, 2000);
    } catch (error) {
      if (active.current !== controller) return;
      setState({scope, format, status: mediaFailure(error)});
    } finally {
      window.clearTimeout(timeout);
    }
  }

  const busy = current?.status === 'loading';
  const done = current?.status === 'done' ? current.format : null;
  const failure = current && current.status !== 'loading' && current.status !== 'done'
    ? {format: current.format, reason: current.status} : null;
  const message = failure && mediaFailureText(failure.format, failure.reason, locale);
  const reset = () => { active.current?.abort(); active.current = null; setState(null); };
  return {start, reset, busy, done, failure, message};
}

export function MediaDownloadButton({src, filename, format, locale = 'en', children, className, title}: {
  src: string;
  filename: string;
  format: MediaFormat;
  locale?: Locale;
  children: ReactNode;
  className?: string;
  title?: string;
}) {
  const download = useMediaDownload(src, locale);
  if (!src) return null;
  return <>
    <button type="button" className={className} title={title}
      aria-busy={download.busy || undefined} disabled={download.busy || undefined}
      onClick={event => {event.stopPropagation(); void download.start(src, filename, format);}}>
      {children}
    </button>
    {download.message && <span role="status" className="tof-media-download-status">{download.message}</span>}
  </>;
}
