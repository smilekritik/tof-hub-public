'use client';

import { useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent } from 'react';
import { Button, LoadingState } from '@tof-hub/ui';
import { useGameData } from '@/lib/game-data-client';
import { useI18n } from '@/lib/i18n';
import { localeText } from '@/lib/i18n/text';
import { BuildCard, CardPreview } from '@/features/build/build-card';
import { BUILD_CARD_WIDTH, BUILD_EXPORT_SCALE, buildCardHeight } from '@/features/build/layout';
import { summaryStats } from '@/features/build/model';
import type { BuildCatalog } from '@/features/build/types';
import styles from './build-preview.module.css';

function DemoCard({ catalog, height }: { catalog: BuildCatalog; height: number }) {
  const { locale } = useI18n();
  const t = localeText(locale);
  const root = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(.35);
  useLayoutEffect(() => {
    const node = root.current;
    if (!node) return;
    const update = () => { if (node.clientWidth) setScale(node.clientWidth / BUILD_CARD_WIDTH); };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  // The actual BuildCard renders the catalog demo. Only the public export-style demo
  // label and provenance treatment differ from the interactive editing surface.
  return <div ref={root} inert aria-hidden="true" className={styles.cardFrame}
    style={{ '--demo-label': JSON.stringify(t('DEMO PROFILE')) } as CSSProperties}>
    <CardPreview scale={scale} height={height}><BuildCard draft={catalog.demoDraft} catalog={catalog} locale={locale} /></CardPreview>
  </div>;
}

export function LiveBuildPreview() {
  const { locale } = useI18n();
  const t = localeText(locale);
  const source = useGameData<BuildCatalog>('build-page', { namespace: '' });
  const dialog = useRef<HTMLDialogElement>(null);
  const launcher = useRef<HTMLElement | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const anchor = useRef<{ x: number; y: number; clientX?: number; clientY?: number } | null>(null);
  const [open, setOpen] = useState(false);
  const [zoom, setZoom] = useState(false);
  const [zoomWidth, setZoomWidth] = useState(BUILD_CARD_WIDTH * BUILD_EXPORT_SCALE);

  useLayoutEffect(() => {
    const view = scroller.current;
    const p = anchor.current;
    if (!open || !view || !dialog.current?.open) return;
    if (!zoom || !p) { view.scrollTo(0, 0); return; }
    const bounds = view.getBoundingClientRect();
    const x = p.clientX === undefined ? view.clientWidth/2 : Math.max(0, Math.min(view.clientWidth, p.clientX - bounds.left));
    const y = p.clientY === undefined ? view.clientHeight/2 : Math.max(0, Math.min(view.clientHeight, p.clientY - bounds.top));
    view.scrollTo(p.x * view.scrollWidth - x, p.y * view.scrollHeight - y);
  }, [open, zoom, zoomWidth]);

  if (!source.data) return <div className={styles.pending}>{source.isLoading
    ? <LoadingState message={t('Loading details…', 'Загрузка данных…')} />
    : <div role="status"><p>{t('Data unavailable.', 'Данные недоступны.')}</p><Button onClick={() => void source.reload().catch(() => undefined)}>{t('Retry', 'Повторить')}</Button></div>}</div>;

  const catalog = source.data;
  const height = buildCardHeight(summaryStats(catalog.demoDraft, catalog).length);
  const ratio = BUILD_CARD_WIDTH / height;
  const inspect = t('Inspect build card', 'Рассмотреть карточку билда');
  const label = t('Finished build card from the demo profile', 'Готовая карточка сборки демонстрационного профиля');
  const openDialog = (e: MouseEvent<HTMLElement>) => {
    launcher.current = e.currentTarget;
    anchor.current = null;
    setZoom(false);
    setOpen(true);
    dialog.current?.showModal();
  };
  const toggleZoom = (e: MouseEvent<HTMLButtonElement>) => {
    if (zoom) { anchor.current = null; setZoom(false); return; }
    const rect = e.currentTarget.getBoundingClientRect();
    const pixelWidth = BUILD_CARD_WIDTH * BUILD_EXPORT_SCALE / (window.devicePixelRatio || 1);
    setZoomWidth(pixelWidth > rect.width * 1.05 ? pixelWidth : BUILD_CARD_WIDTH * BUILD_EXPORT_SCALE);
    const clamp = (x: number) => Math.min(1, Math.max(0, x));
    anchor.current = e.detail === 0 ? { x: .5, y: .5 } : {
      x: clamp((e.clientX - rect.left) / rect.width),
      y: clamp((e.clientY - rect.top) / rect.height),
      clientX: e.clientX,
      clientY: e.clientY,
    };
    setZoom(true);
  };

  return <figure className={styles.proof}
    style={{ '--card-ratio': ratio, '--native-full-width': BUILD_CARD_WIDTH * BUILD_EXPORT_SCALE + 'px' } as CSSProperties}>
    <div className={styles.previewWindow}>
      <div className={styles.surface}>
        <DemoCard catalog={catalog} height={height} />
        <button type="button" className={styles.hit} onClick={openDialog} aria-haspopup="dialog" aria-label={inspect} />
      </div>
    </div>
    <figcaption><span>{t('Example build card · PNG', 'Пример готовой карточки · PNG')}</span>
      <button type="button" onClick={openDialog} aria-haspopup="dialog">{t('View full size', 'Рассмотреть')} <span aria-hidden="true">↗</span></button>
    </figcaption>
    <dialog ref={dialog} className={styles.dialog} data-zoomed={zoom ? 'true' : undefined} aria-label={label}
      onClose={() => {
        anchor.current = null;
        setOpen(false);
        setZoom(false);
        launcher.current?.focus({ preventScroll: true });
      }}
      onClick={e => { if (e.target === dialog.current) dialog.current.close(); }}>
      <button type="button" autoFocus aria-label={t('Close', 'Закрыть')} className={styles.close} onClick={() => dialog.current?.close()}>
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M6 6 18 18M18 6 6 18"/></svg>
      </button>
      <div ref={scroller} className={styles.scroller} style={{ '--zoom-width': zoomWidth + 'px' } as CSSProperties}>
        {open && <div className={styles.surface}>
          <DemoCard catalog={catalog} height={height} />
          <button className={styles.hit} type="button" aria-pressed={zoom}
            aria-label={zoom ? t('Fit card to screen', 'Уместить карточку целиком') : t('Zoom in on build card', 'Увеличить карточку')}
            onClick={toggleZoom} onKeyDown={e => {
              if (!zoom) return;
              const delta = ({ ArrowLeft: [-80, 0], ArrowRight: [80, 0], ArrowUp: [0, -80], ArrowDown: [0, 80] } as Record<string, number[]>)[e.key];
              if (delta) { e.preventDefault(); scroller.current?.scrollBy(delta[0], delta[1]); }
            }} />
        </div>}
      </div>
    </dialog>
  </figure>;
}
