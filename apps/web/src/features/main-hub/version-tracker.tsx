'use client';

import { localizedUi } from '@tof-hub/i18n';
import { type Locale } from '@tof-hub/i18n';
import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import { versionTrackerSchema, type VersionTracker as TrackerData } from '@tof-hub/contracts';
import roster from './branch-roster.json';
import { VersionHistoryModal } from './version-history-modal';
import { MAIN_COPY } from './copy';
import type { VersionTrackerSeed } from './version-tracker.server';
import styles from './main-hub.module.css';

export function versionAge(changedAt: string | null, now: number) {
  if (!changedAt) return null;
  return Math.max(0, Math.floor((now - Date.parse(changedAt)) / 86_400_000));
}

// The monitor polls every ten minutes; a check more than two cycles old is not current.
const maxCheckAge = 20 * 60_000;
function confirmed(branch: TrackerData['branches'][number]) {
  return !!branch.checkedAt && !!branch.changedAt && !!branch.version?.trim();
}

export function VersionTracker({locale, initial}: {locale: Locale; initial?: VersionTrackerSeed | null}) {
  const seed = initial?.data.mode === 'live' ? initial : null;
  const copy = localizedUi(MAIN_COPY, locale);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const closeHistory = useCallback(() => setSelectedId(null), []);
  const [data, setData] = useState<TrackerData | null>(seed?.data ?? null);
  const [offline, setOffline] = useState(false);
  const [loading, setLoading] = useState(initial === undefined);
  const [now, setNow] = useState<number | null>(seed?.capturedAt ?? null);
  useEffect(() => {
    const controller = new AbortController();
    let running = false;
    const refresh = async () => {
      setNow(Date.now());
      if (running) return;
      running = true;
      try {
        const response = await fetch('/api/v1/version-status/tracker', {signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]), cache: 'no-store'});
        if (!response.ok) throw new Error('Tracker unavailable');
        const parsed = versionTrackerSchema.parse(await response.json());
        if (!controller.signal.aborted) {
          if (parsed.mode !== 'live') throw new Error('No live observations');
          const current = parsed;
          setOffline(false);
          setData(current);
          setSelectedId(id => current.branches.some(branch => branch.id === id && confirmed(branch)) ? id : null);
        }
      } catch {
        if (!controller.signal.aborted) setOffline(true);
      }
      finally { running = false; if (!controller.signal.aborted) setLoading(false); }
    };
    if (initial === undefined) void refresh();
    else {
      // Render the same timestamp on SSR and hydration. A missing server seed is
      // an unavailable observation, never a reason to substitute archive values.
      setOffline(false);
      setData(seed?.data ?? null);
      setNow(seed?.capturedAt ?? null);
      setSelectedId(id => seed?.data.branches.some(branch => branch.id === id && confirmed(branch)) ? id : null);
      setLoading(false);
    }
    const timer = setInterval(() => void refresh(), 60_000);
    return () => { controller.abort(); clearInterval(timer); };
  }, [initial, seed]);

  const date = (value: string, time = false) => new Intl.DateTimeFormat(locale, {day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC', ...(time ? {hour: '2-digit', minute: '2-digit'} as const : {})}).format(new Date(value));
  const relative = (changedAt: string | null, precision?: 'day' | 'instant') => {
    if (!changedAt || now === null) return '—';
    const minutes = Math.max(0, Math.floor((now - Date.parse(changedAt)) / 60_000));
    if (minutes < 1440 && precision === 'day') return copy.today;
    const unit = minutes >= 1440 ? 'day' : minutes >= 60 ? 'hour' : 'minute';
    const value = unit === 'day' ? Math.floor(minutes / 1440) : unit === 'hour' ? Math.floor(minutes / 60) : minutes;
    return new Intl.RelativeTimeFormat(locale, {numeric: 'always'}).format(-value, unit);
  };
  const branches = new Map(data?.branches.map(branch => [branch.id, branch]));
  const groups = Object.entries(roster).map(([group, labels]) => ({
    group: group as keyof typeof roster,
    rows: Object.entries(labels).map(([id, label]) => {
      const source = branches.get(id);
      const branch = source && confirmed(source) ? source : null;
      const stale = !!branch && (offline || branch.error || now === null || now - Date.parse(branch.checkedAt!) > maxCheckAge);
      return {id, label, branch, stale};
    }),
  }));
  const rows = groups.flatMap(group => group.rows);
  const count = rows.filter(row => row.branch).length;
  const selected = rows.find(row => row.id === selectedId && row.branch?.history.length)?.branch;

  return <section className={styles.tracker} aria-labelledby="version-tracker-title">
    <div className={styles.trackerHeader}><h2 id="version-tracker-title">{copy.tracker}</h2><p role="status" className={styles.monitorStatus}>{loading ? copy.loading : !count ? copy.empty : count < rows.length ? copy.failed : rows.some(row => row.stale) ? copy.stale : copy.live}</p></div>
    <div className={styles.branches}>
      {groups.map(({group, rows}) => (
        <div key={group} className={styles.branchGroup} role="group" aria-label={copy.versionGroups[group]} data-version-group={group}>
          <p className={styles.groupTitle}>{copy.versionGroups[group]}</p>
          {rows.map(({id, label, branch, stale}) => {
            const hasHistory = !!branch?.history.length;
            const days = branch && now !== null ? versionAge(branch.changedAt, now) : null;
            const fresh = !stale && days === 0 && now !== null && branch?.changedAt != null && Date.parse(branch.changedAt) <= now;
            const age = Math.min(days ?? 0, 30) / 30;
            const last = branch?.history.find(event => event.observedAt === branch.changedAt);
            return <div key={id} className={styles.branch}>
              <button type="button" className={styles.branchButton} disabled={!hasHistory} onClick={() => setSelectedId(id)} aria-haspopup={hasHistory ? 'dialog' : undefined} data-hint={stale && branch?.checkedAt ? copy.checked + ' · ' + date(branch.checkedAt, true) + ' UTC' : fresh ? copy.freshUpdate : undefined} aria-label={branch ? `${label} · ${branch.version}${stale ? ' · ' + copy.stale : ''}${hasHistory ? ` · ${copy.history}` : ''}${fresh ? ` · ${copy.freshUpdate}` : ''}` : `${label} · ${loading ? copy.loading : copy.failed}`}>
                <span className={styles.branchTop}><span>{label}</span><span className={styles.versionValue}><strong>{branch?.version ?? '—'}</strong>{hasHistory ? <span aria-hidden="true">›</span> : null}</span></span>
                <span className={styles.branchMeta}><span className={styles.branchDate}>{branch?.changedAt ? <time dateTime={branch.changedAt}>{date(branch.changedAt)}</time> : '—'}{fresh ? <span className={styles.branchFresh} data-hint-anchor aria-hidden="true">✦</span> : null}</span><span>{stale ? copy.stale : relative(branch?.changedAt ?? null, last?.precision)}</span></span>
                <span className={styles.bar} aria-hidden="true">{days !== null ? <span style={{'--age-width': `${Math.max(2, age * 100)}%`, '--age-color': `hsl(${155 - age * 125} 48% 62%)`} as CSSProperties} /> : null}</span>
              </button>
              {last?.precision === 'day' ? <span className="sr-only">{copy.dayOnly}</span> : null}
            </div>;
          })}
        </div>
      ))}
    </div>
    <div className={styles.scale}><span>0</span><span>15</span><span>30+</span></div>
    <p className={styles.scaleNote}>{copy.scale}</p>
    <VersionHistoryModal branch={selected} locale={locale} onClose={closeHistory}/>
  </section>;
}
