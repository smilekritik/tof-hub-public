'use client';

import { createContext, useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useI18n } from '@/lib/i18n';
import { localeText } from '@/lib/i18n/text';
import styles from './showcase.module.css';

export const ShowcaseContext = createContext(false);

const MOTION_OPT_IN_KEY = 'tof-hub:section-showcase:motion-opt-in:v1';

function clearLegacyMotionOptIn() {
  try { sessionStorage.removeItem(MOTION_OPT_IN_KEY); } catch { /* Storage may be blocked. */ }
}

function saveMotionOptIn(optedIn: boolean) {
  try {
    // A revoked choice prevents an old tab's legacy session opt-in from
    // being migrated back into localStorage after the user presses Pause.
    localStorage.setItem(MOTION_OPT_IN_KEY, optedIn ? '1' : '0');
    clearLegacyMotionOptIn();
    return;
  } catch {
    if (!optedIn) {
      try { localStorage.removeItem(MOTION_OPT_IN_KEY); } catch { /* Storage may be blocked. */ }
    }
  }
  // Retain the old tab-local behavior when persistent storage is unavailable.
  try {
    if (optedIn) sessionStorage.setItem(MOTION_OPT_IN_KEY, '1');
    else sessionStorage.removeItem(MOTION_OPT_IN_KEY);
  } catch { /* The explicit choice still works on this mounted hub. */ }
}

function readMotionOptIn() {
  try {
    const stored = localStorage.getItem(MOTION_OPT_IN_KEY);
    if (stored === '1' || stored === '0') {
      clearLegacyMotionOptIn();
      return stored === '1';
    }
  } catch { /* Try a previous explicit choice in the current tab. */ }
  try {
    if (sessionStorage.getItem(MOTION_OPT_IN_KEY) !== '1') return false;
    saveMotionOptIn(true);
    return true;
  } catch { return false; }
}

export interface HubShowcasePanel {
  id: string;
  title: string;
  shortTitle?: string;
  description?: string;
  content: ReactNode;
  /** Warm the panel's native module and locale-specific data cache without mounting it. */
  prepare?: () => Promise<unknown>;
}

/** Shared A2 navigation. Only the displayed panel mounts; prepare functions own their data caches. */
export function HubShowcase({ title, panels, kind = 'info' }: {
  title: string;
  panels: readonly HubShowcasePanel[];
  kind?: 'info' | 'tools' | 'datamine';
}) {
  const { locale } = useI18n();
  const t = localeText(locale);
  const uid = useId();
  const [selected, setSelected] = useState(panels[0]?.id ?? '');
  const [pending, setPending] = useState<string | null>(null);
  const [playing, setPlaying] = useState(true);
  const [waiting, setWaiting] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const progress = useRef<HTMLElement>(null);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const pause = useRef<HTMLButtonElement>(null);
  const last = useRef(0);
  const holding = useRef(false);
  const manuallyPaused = useRef(false);
  const reducedMotion = useRef(false);
  const motionOptIn = useRef(false);
  const current = useRef(selected);
  const pendingId = useRef<string | null>(null);
  const request = useRef(0);
  const latestPanels = useRef(panels);
  const preparedLocale = useRef(locale);
  const warmTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const warming = useRef(false);
  const selectionTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const panelIds = panels.map(panel => panel.id).join(',');

  useEffect(() => { latestPanels.current = panels; }, [panels]);

  const touched = useCallback(() => {
    last.current = performance.now();
    holding.current = true;
    setWaiting(true);
  }, []);

  const select = useCallback((id: string) => {
    if (pendingId.current === id) return;
    const panel = latestPanels.current.find(panel => panel.id === id);
    if (!panel) return;
    const token = ++request.current;
    if (selectionTimer.current !== null) clearTimeout(selectionTimer.current);
    selectionTimer.current = null;
    let settled = false;
    const commit = () => {
      if (settled || token !== request.current) return;
      settled = true;
      if (selectionTimer.current !== null) clearTimeout(selectionTimer.current);
      selectionTimer.current = null;
      pendingId.current = null;
      setPending(null);
      current.current = id;
      setSelected(id);
      last.current = performance.now();
      if (progress.current) progress.current.style.transform = 'scaleX(0)';
    };
    if (current.current === id || !panel.prepare) { commit(); return; }
    pendingId.current = id;
    setPending(id);
    // Leave the previous panel fully visible while the destination is prepared.
    // A failed or slow request must not lock navigation; its native error/retry UI takes over.
    selectionTimer.current = setTimeout(commit, 18000);
    void Promise.resolve().then(panel.prepare).then(commit, commit);
  }, []);

  useEffect(() => {
    if (preparedLocale.current === locale) return;
    preparedLocale.current = locale;
    const destination = pendingId.current;
    ++request.current;
    if (selectionTimer.current !== null) clearTimeout(selectionTimer.current);
    selectionTimer.current = null;
    pendingId.current = null;
    setPending(null);
    if (destination) select(destination);
  }, [locale, select]);

  const warm = useCallback((id: string, delay = 160) => {
    if (warmTimer.current !== null) clearTimeout(warmTimer.current);
    warmTimer.current = setTimeout(() => {
      warmTimer.current = null;
      if (document.hidden || warming.current || pendingId.current || current.current === id) return;
      if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return;
      const prepare = latestPanels.current.find(panel => panel.id === id)?.prepare;
      if (!prepare) return;
      // Restrict speculative work to one destination at a time. The data source deduplicates intent and click.
      warming.current = true;
      void Promise.resolve().then(prepare).catch(() => undefined).finally(() => { warming.current = false; });
    }, delay);
  }, []);

  useEffect(() => {
    const ids = panelIds.split(',').filter(Boolean);
    const next = ids[(ids.indexOf(selected) + 1) % ids.length];
    if (next && next !== selected) warm(next, 400);
    return () => { if (warmTimer.current !== null) clearTimeout(warmTimer.current); warmTimer.current = null; };
  }, [selected, panelIds, locale, warm]);

  useEffect(() => {
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    motionOptIn.current = readMotionOptIn();
    const syncMotion = () => {
      reducedMotion.current = motion.matches;
      last.current = performance.now();
      setPlaying((!motion.matches || motionOptIn.current) && !manuallyPaused.current);
    };
    const syncStorage = (event: StorageEvent) => {
      if (event.key !== MOTION_OPT_IN_KEY && event.key !== null) return;
      try { if (event.storageArea !== localStorage) return; } catch { return; }
      const optedIn = event.key === MOTION_OPT_IN_KEY && event.newValue === '1';
      clearLegacyMotionOptIn();
      if (optedIn === motionOptIn.current) return;
      motionOptIn.current = optedIn;
      // A storage update only changes playback when reduced motion requires
      // the explicit opt-in. Preserve this hub's deliberate Pause and manual hold.
      if (reducedMotion.current) syncMotion();
    };
    syncMotion();
    motion.addEventListener('change', syncMotion);
    window.addEventListener('storage', syncStorage);
    return () => {
      motion.removeEventListener('change', syncMotion);
      window.removeEventListener('storage', syncStorage);
    };
  }, []);

  useEffect(() => {
    const selectHash = () => {
      let id = location.hash.slice(1);
      try { id = decodeURIComponent(id); } catch { return; }
      if (panelIds.split(',').includes(id)) { touched(); select(id); }
    };
    selectHash();
    window.addEventListener('hashchange', selectHash);
    return () => window.removeEventListener('hashchange', selectHash);
  }, [panelIds, select, touched]);

  useEffect(() => () => {
    ++request.current;
    pendingId.current = null;
    if (selectionTimer.current !== null) clearTimeout(selectionTimer.current);
    selectionTimer.current = null;
    if (warmTimer.current !== null) clearTimeout(warmTimer.current);
    warmTimer.current = null;
  }, []);

  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    let hiddenAt: number | null = document.hidden ? performance.now() : null;
    const ids = panelIds.split(',').filter(Boolean);
    const tick = (now: number) => {
      if (document.hidden) return;
      const focused = document.activeElement;
      const dialogOpen = document.querySelector('[aria-modal="true"],dialog[open]');
      if (dialogOpen || (focused instanceof HTMLElement && root.current?.contains(focused) && focused !== pause.current && focused.matches(':focus-visible'))) {
        holding.current = true;
        last.current = now;
        setWaiting(true);
      }
      if (pendingId.current) { frame = requestAnimationFrame(tick); return; }
      const elapsed = now - last.current;
      if (holding.current && elapsed < 30000) {
        frame = requestAnimationFrame(tick);
        return;
      }
      if (holding.current || elapsed >= 3000) {
        holding.current = false;
        setWaiting(false);
        const next = ids[(ids.indexOf(current.current) + 1) % ids.length];
        if (next) select(next);
        last.current = now;
      }
      if (progress.current) progress.current.style.transform = `scaleX(${Math.min(1, (now - last.current) / 3000)})`;
      frame = requestAnimationFrame(tick);
    };
    const visibility = () => {
      cancelAnimationFrame(frame);
      if (document.hidden) { hiddenAt = performance.now(); return; }
      if (hiddenAt !== null) last.current += performance.now() - hiddenAt;
      hiddenAt = null;
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    document.addEventListener('visibilitychange', visibility);
    return () => { cancelAnimationFrame(frame); document.removeEventListener('visibilitychange', visibility); };
  }, [playing, panelIds, select]);

  function togglePlayback() {
    const next = !playing;
    manuallyPaused.current = !next;
    if (!next || reducedMotion.current) {
      // An explicit Resume opts into autoplay across hubs and tabs on this site,
      // without changing the OS preference. An explicit pause clears that opt-in.
      motionOptIn.current = next;
      saveMotionOptIn(next);
    }
    holding.current = false;
    setWaiting(false);
    last.current = performance.now();
    if (progress.current) progress.current.style.transform = 'scaleX(0)';
    setPlaying(next);
  }

  function keyboard(event: KeyboardEvent, index: number) {
    const target = ({ ArrowDown: index + 1, ArrowRight: index + 1, ArrowUp: index - 1, ArrowLeft: index - 1, Home: 0, End: panels.length - 1 } as Record<string, number>)[event.key];
    if (target === undefined) return;
    event.preventDefault();
    const next = (target + panels.length) % panels.length;
    tabs.current[next]?.focus();
    touched();
    select(panels[next]!.id);
  }

  const active = panels.find(panel => panel.id === selected) ?? panels[0];
  if (!active) return null;
  return <div ref={root} className={styles.deck} data-section-hub="" data-hub-kind={kind}
    onPointerDownCapture={touched} onKeyDownCapture={touched} onWheel={touched}
    onPointerMove={() => { if (holding.current) last.current = performance.now(); }}
    onFocusCapture={event => { const target = event.target as HTMLElement; if (target !== pause.current && target.matches(':focus-visible')) touched(); }}>
    <h1 className="sr-only">{title}</h1>
    <span className="sr-only" role="status">{pending ? t('Loading details…', 'Загрузка данных…') : ''}</span>
    <div className={styles.hub}>
      <div className={styles.menu}>
        <div className={styles.tablist} role="tablist" aria-label={title} aria-orientation="vertical">
          {panels.map((panel, index) => <button key={panel.id} type="button" className={styles.tool}
            ref={node => { tabs.current[index] = node; }} role="tab" id={`${uid}-${panel.id}`}
            aria-selected={active.id === panel.id} aria-busy={pending === panel.id || undefined} aria-controls={`${uid}-showcase`} tabIndex={(pending ?? active.id) === panel.id ? 0 : -1}
            onPointerEnter={() => warm(panel.id)} onFocus={() => warm(panel.id)}
            onClick={() => { touched(); select(panel.id); }} onKeyDown={event => keyboard(event, index)}>
            <span><b>{panel.title}</b><span>{panel.shortTitle ?? panel.title}</span><small>{panel.description}</small></span>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
          </button>)}
        </div>
        <div className={styles.playbar} data-autoplay={playing ? waiting ? 'waiting' : 'running' : 'off'}>
          <button type="button" ref={pause} aria-label={playing ? t('Turn autoplay off', 'Отключить автопоказ') : t('Play slideshow', 'Включить автопоказ')}
            onClick={togglePlayback}>
            <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d={playing ? 'M3 2h3v12H3zm7 0h3v12h-3z' : 'M4 2v12l10-6Z'} /></svg>
            <span>{playing ? waiting ? t('Paused · 30s', 'Пауза · 30 с') : t('Autoplay', 'Автопоказ') : t('Resume', 'Продолжить')}</span>
          </button>
          <div className={styles.rail} aria-hidden="true"><i ref={progress} /></div>
          <span>{panels.indexOf(active) + 1} / {panels.length}</span>
        </div>
      </div>
      <div className={styles.stage} id={`${uid}-showcase`} role="tabpanel" aria-labelledby={`${uid}-${active.id}`} tabIndex={0} onChangeCapture={touched} onClickCapture={touched}>
        <ShowcaseContext.Provider value={true}><div key={active.id} className={styles.content}>{active.content}</div></ShowcaseContext.Provider>
      </div>
    </div>
  </div>;
}
