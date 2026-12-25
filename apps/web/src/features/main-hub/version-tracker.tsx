'use client';

import { localeText } from '@/lib/i18n/text';
import { localizedUi } from '@tof-hub/i18n';
import { type Locale } from '@tof-hub/i18n';
import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import { versionTrackerSchema, type VersionTracker as TrackerData } from '@tof-hub/contracts';
import roster from './branch-roster.json';
import { ToolInfoModal } from '@/components/tool-rail/tool-info-modal';
import { MAIN_COPY } from './copy';
import styles from './main-hub.module.css';

export function versionAge(changedAt: string | null, now: number) {
  if (!changedAt) return null;
  return Math.max(0, Math.floor((now - Date.parse(changedAt)) / 86_400_000));
}

// The monitor polls every ten minutes; a check more than two cycles old is not current.
const maxCheckAge = 20 * 60_000;
function verified(branch: TrackerData['branches'][number], now: number) {
  return !!branch.checkedAt && !!branch.changedAt && !!branch.version?.trim() && !branch.error
    && now - Date.parse(branch.checkedAt) <= maxCheckAge;
}

export function VersionTracker({locale}: {locale: Locale}) {
  const copy = localizedUi(MAIN_COPY, locale);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const closeHistory = useCallback(() => setSelectedId(null), []);
  const [data, setData] = useState<TrackerData | null>(null);
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState<number | null>(null);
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
          const current = parsed.mode === 'live' ? parsed : null;
          setData(current);
          setSelectedId(id => current?.branches.some(branch => branch.id === id && verified(branch, Date.now())) ? id : null);
        }
      } catch {
        if (!controller.signal.aborted) { setData(null); setSelectedId(null); }
      }
      finally { running = false; if (!controller.signal.aborted) setLoading(false); }
    };
    void refresh();
    const timer = setInterval(() => void refresh(), 60_000);
    return () => { controller.abort(); clearInterval(timer); };
  }, []);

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
      return {id, label, branch: source && now !== null && verified(source, now) ? source : null};
    }),
  }));
  const rows = groups.flatMap(group => group.rows);
  const count = rows.filter(row => row.branch).length;
  const selected = rows.find(row => row.id === selectedId && row.branch?.history.length)?.branch;

  return <section className={styles.tracker} aria-labelledby="version-tracker-title">
    <div className={styles.trackerHeader}><h2 id="version-tracker-title">{copy.tracker}</h2><p role="status" className={styles.monitorStatus}>{loading ? copy.loading : !count ? copy.empty : count < rows.length ? copy.failed : copy.live}</p></div>
    <div className={styles.branches}>
      {groups.map(({group, rows}) => (
        <div key={group} className={styles.branchGroup} role="group" aria-label={copy.versionGroups[group]} data-version-group={group}>
          <p className={styles.groupTitle}>{copy.versionGroups[group]}</p>
          {rows.map(({id, label, branch}) => {
            const hasHistory = !!branch?.history.length;
            const days = branch && now !== null ? versionAge(branch.changedAt, now) : null;
            const fresh = days === 0 && now !== null && branch?.changedAt != null && Date.parse(branch.changedAt) <= now;
            const age = Math.min(days ?? 0, 30) / 30;
            const last = branch?.history.find(event => event.observedAt === branch.changedAt);
            return <div key={id} className={styles.branch}>
              <button type="button" className={styles.branchButton} disabled={!hasHistory} onClick={() => setSelectedId(id)} aria-haspopup={hasHistory ? 'dialog' : undefined} data-hint={fresh ? copy.freshUpdate : undefined} aria-label={branch ? `${label} · ${branch.version}${hasHistory ? ` · ${copy.history}` : ''}${fresh ? ` · ${copy.freshUpdate}` : ''}` : `${label} · ${loading ? copy.loading : copy.failed}`}>
                <span className={styles.branchTop}><span>{label}</span><span className={styles.versionValue}><strong>{branch?.version ?? '—'}</strong>{hasHistory ? <span aria-hidden="true">›</span> : null}</span></span>
                <span className={styles.branchMeta}><span className={styles.branchDate}>{branch?.changedAt ? <time dateTime={branch.changedAt}>{date(branch.changedAt)}</time> : '—'}{fresh ? <span className={styles.branchFresh} data-hint-anchor aria-hidden="true">✦</span> : null}</span><span>{relative(branch?.changedAt ?? null, last?.precision)}</span></span>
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
    <ToolInfoModal isOpen={Boolean(selected)} onClose={closeHistory} eyebrow={copy.history} title={selected ? `${selected.label} · ${selected.version ?? '—'}` : copy.history} intro={copy.observed} closeLabel={localeText(locale)('Close')}>
      {selected ? <div className={styles.history}>
        <dl className={styles.historyMetadata}>
          <div><dt>{localeText(locale)('Client branch', 'Ветка клиента')}</dt><dd><code>{selected.branch}</code></dd></div>
          {selected.launcherVersion ? <div><dt>{localeText(locale)('Launcher', 'Лаунчер')}</dt><dd>{selected.launcherVersion}</dd></div> : null}
          <div><dt>{copy.checked}</dt><dd>{selected.checkedAt ? `${date(selected.checkedAt, true)} UTC` : copy.pending}</dd></div>
        </dl>
        {selected.history.length ? <ol>{selected.history.map(event => <li key={event.id}><span><strong>{event.version}</strong>{event.resourceBranch ? <small>{event.resourceBranch}</small> : null}{event.launcherVersion ? <small>{localeText(locale)('Launcher', 'Лаунчер')} {event.launcherVersion}</small> : null}</span><span><time dateTime={event.observedAt}>{date(event.observedAt, event.precision === 'instant')}</time><small>{event.precision === 'day' ? copy.dayOnly : 'UTC'}</small></span></li>)}</ol> : <p>{copy.noHistory}</p>}
      </div> : null}
    </ToolInfoModal>
  </section>;
}
