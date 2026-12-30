import {useEffect, useMemo, useState} from 'react';
import {RaidNameHistoryResponseSchema} from '@tof-hub/contracts';
import {raidNameHistory, type RaidRankingDataset} from '@tof-hub/game-domain';
import {Nickname, type NicknameCopy} from '@/features/players/player-identity';
import type {HandbookTeamRaidData} from '../contracts/handbook';
import {useHandbookText} from '../handbook/sections/handbook-ui';
import {challengeRaidVariant} from './boss-stats';
import {parseRaidTime} from './raid-selection';
import css from './raid-player-showcase.module.css';

type History = ReturnType<typeof RaidNameHistoryResponseSchema.parse>;

export function RaidNameHistory({identifier, boards, seasons, raids, copy}: {
  identifier: string; boards: RaidRankingDataset['boards']; seasons: RaidRankingDataset['seasons'];
  raids: HandbookTeamRaidData['raids']; copy: NicknameCopy;
}) {
  const {t, locale} = useHandbookText();
  const [open, setOpen] = useState(false);
  const [site, setSite] = useState<History | null>(null);
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 10000);
    let active = true;
    void fetch('/api/v1/ranking/player-names', {
      method: 'POST', headers: {'Content-Type': 'application/json'}, signal: controller.signal,
      body: JSON.stringify({historyFor: identifier}),
    }).then(async response => {
      if (!response.ok) throw new Error('History unavailable');
      const result = RaidNameHistoryResponseSchema.parse(await response.json());
      if (active) setSite(result);
    }).catch(() => {
      if (active) setSite({available:false, entries:[]});
    }).finally(() => window.clearTimeout(timer));
    return () => {active = false; window.clearTimeout(timer); controller.abort();};
  }, [open, identifier]);

  const rows = useMemo(() => {
    if (!open) return [];
    const dates = new Map(seasons.map(season => {
      const raid = raids.find(item => item.id === season.raidId);
      const windows = challengeRaidVariant(raid)?.availability?.timeWindowsRaw ?? [];
      const window = windows.find(item => item.begin && item.end);
      const start = parseRaidTime(window?.begin), end = parseRaidTime(window?.end);
      const midpoint = start !== null && end !== null && end > start
        ? new Date((start + end) / 2).toISOString().slice(0, 10) : null;
      return [season.id, {label: season.label, midpoint}];
    }));
    return raidNameHistory(boards, identifier, dates, site?.entries ?? []);
  }, [open, boards, identifier, raids, seasons, site]);
  const date = new Intl.DateTimeFormat(locale, {day:'numeric', month:'short', year:'numeric', timeZone:'UTC'});
  const label = t('Nickname history', 'История никнеймов');
  return <details className={css.details} onToggle={event => {
    setOpen(event.currentTarget.open);
    if (!event.currentTarget.open) setSite(null);
  }}>
    <summary>{label}<span>{t('Raid seasons and public profiles', 'Сезоны рейдов и открытые профили')}</span></summary>
    {open && <>
      <p className={css.empty}>{t('Dates show when a name was seen. Estimated dates use the middle of the raid season.',
        'Дата показывает, когда ник встретился в записях. Примерная дата соответствует середине сезона рейда.')}</p>
      <ol className={css.history} aria-label={label}>
        {rows.map((row, i) => <li key={i}>
          <div className={css.historyName}><Nickname nickname={row.nickname} copy={copy}/></div>
          <div className={css.sources}>
            {row.site && <span>{t('Public profile', 'Открытый профиль')}</span>}
            {row.seasons.map(season => <span key={season}>{season}</span>)}
          </div>
          {row.date ? <time dateTime={row.date}>{row.estimated && t('Around', 'Примерно') + ' '}{date.format(new Date(row.date))}</time> : <span>—</span>}
        </li>)}
      </ol>
      <div role="status" className={css.empty}>{!site ? t('Loading…', 'Загрузка…')
        : !site.available ? t('Profile history is unavailable. Showing raid records only.', 'История профиля недоступна. Показаны только записи рейдов.')
        : !rows.length ? t('No results', 'Нет результатов') : null}</div>
    </>}
  </details>;
}
