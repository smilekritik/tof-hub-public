'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { type Locale } from '@tof-hub/i18n';
import { getServerById } from '@tof-hub/contracts';
import { gameAsset } from '@tof-hub/game-assets';
import { useGameData } from '@/lib/game-data-client';
import { formatFixed } from '@/lib/i18n/format';
import { localeText } from '@/lib/i18n/text';
import type { HubSummaryStripItem } from '@/lib/hub-summary';
import { getDualElementIconPath } from '@/features/info-sections/common/element-icons';
import { ELEMENT_FILTER_OPTIONS } from '@/features/simulacra/constants';
import { NicknameLabel, RegionCode } from '@/features/players/player-label';
import { elementLabel, rollValueQuality } from '@/features/build/presentation';
import { buildRankingCatalog, type RankingCatalogSource } from '@/features/ranking/catalog';
import { buildTrackScore, topGearDraft } from '@/features/ranking/scoring';
import { isVerifiedPlayer } from '@/features/ranking/verification';
import type { PlayerTopEntry, RankingCatalog, RankingResponse } from '@/features/ranking/types';
import rank from '@/features/ranking/ranking.module.css';
import build from '@/features/build/build.module.css';
import type { ToolsHubCopy } from './copy';
import { ToolPanel, ToolFooter } from './panel';
import hub from './tools-hub.module.css';
import styles from './ranking-card.module.css';

export interface RankingCardProps {
  elements: readonly HubSummaryStripItem[];
  copy: ToolsHubCopy;
  locale: Locale;
  formatNumber: (value: number) => string;
  initialRankingData?: RankingCatalogSource | null;
}

type PreviewBoard = { rows: PlayerTopEntry[]; total?: number; snapshotAt?: string };
type BoardState = { track: string; displayedTrack: string; status: 'loading' | 'error' | 'ready'; board?: PreviewBoard };
const BOARD_TTL = 110_000;
const FAILURE_RETRY_DELAY = 15_000;
const BOARD_CACHE_LIMIT = 16;
const boards = new Map<string, { at: number; board: PreviewBoard }>();
const failedAt = new Map<string, number>();
const inFlight = new Map<string, Promise<PreviewBoard>>();

function rememberBoard(track: string, board: PreviewBoard) {
  boards.delete(track);
  boards.set(track, { at: Date.now(), board });
  failedAt.delete(track);
  while (boards.size > BOARD_CACHE_LIMIT) boards.delete(boards.keys().next().value!);
}
function getBoard(track: string, active: () => boolean): Promise<PreviewBoard> {
  const running = inFlight.get(track);
  if (running) return running;
  // Limit requests for rapidly selected filters. A queued obsolete selection never starts its request.
  if (inFlight.size >= 2) {
    return Promise.race([...inFlight.values()].map(promise => promise.catch(() => undefined))).then(() => {
      if (!active()) throw new Error('Ranking selection changed');
      return getBoard(track, active);
    });
  }
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 12_000);
  const query = new URLSearchParams({ track, role: 'dps', limit: '100' });
  const promise = fetch('/api/v1/ranking/players?' + query, { signal: controller.signal, cache: 'no-store' }).then(async response => {
    if (!response.ok) throw new Error('Ranking unavailable');
    const result: RankingResponse<PlayerTopEntry> = await response.json();
    if (!result.available || !Array.isArray(result.entries)) throw new Error('Ranking unavailable');
    const board = { rows: result.entries.slice(0, 5), total: result.total, snapshotAt: result.snapshotAt };
    rememberBoard(track, board);
    return board;
  }).catch((error: unknown) => {
    failedAt.delete(track);
    failedAt.set(track, Date.now());
    while (failedAt.size > BOARD_CACHE_LIMIT) failedAt.delete(failedAt.keys().next().value!);
    throw error;
  }).finally(() => {
    window.clearTimeout(timeout);
    inFlight.delete(track);
  });
  inFlight.set(track, promise);
  return promise;
}

function boardState(track: string, status: BoardState['status'], previous?: BoardState): BoardState {
  const saved = typeof window !== 'undefined' ? boards.get(track)?.board : undefined;
  return { track, displayedTrack: saved ? track : previous?.board ? previous.displayedTrack : track,
    status, board: saved ?? previous?.board };
}

function useBoard(track: string): BoardState & { retry: () => void } {
  const [state, set] = useState<BoardState>(() => {
    const cached = typeof window !== 'undefined' ? boards.get(track) : undefined;
    return boardState(track, cached && Date.now() - cached.at < BOARD_TTL ? 'ready' : 'loading');
  });
  const [retryRevision, retry] = useState(0);
  const handledRetry = useRef(0);
  useEffect(() => {
    let active = true;
    let running = false;
    let force = retryRevision !== handledRetry.current;
    handledRetry.current = retryRevision;
    function refresh() {
      if (document.hidden || running) return;
      const cached = boards.get(track), now = Date.now();
      if (!force && cached && now - cached.at < BOARD_TTL) {
        set({ track, displayedTrack: track, status: 'ready', board: cached.board });
        return;
      }
      if (!force && now - (failedAt.get(track) ?? 0) < FAILURE_RETRY_DELAY) {
        set(previous => boardState(track, 'error', previous));
        return;
      }
      force = false;
      running = true;
      set(previous => boardState(track, 'loading', previous));
      // Share the live request across remounts; only the active view receives its result.
      void getBoard(track, () => active).then(board => {
        if (active) set({ track, displayedTrack: track, status: 'ready', board });
      }).catch(() => {
        if (active) set(previous => boardState(track, 'error', previous));
      }).finally(() => { running = false; });
    }
    refresh();
    const timer = window.setInterval(refresh, 125_000);
    document.addEventListener('visibilitychange', refresh);
    return () => { active = false; window.clearInterval(timer); document.removeEventListener('visibilitychange', refresh); };
  }, [track, retryRevision]);
  const current = state.track === track ? state : boardState(track, 'loading', state);
  return { ...current, retry: () => retry(value => value + 1) };
}

function trackOptions(catalog: RankingCatalog | null, elements: readonly HubSummaryStripItem[]) {
  const order = (element: string) => {
    const index = ELEMENT_FILTER_OPTIONS.findIndex(option => option.id === element.toLowerCase());
    return index < 0 ? Number.MAX_SAFE_INTEGER : index;
  };
  const singles = catalog ? Object.keys(catalog.elementIcons) : elements.map(element => element.id);
  const pairs = new Set((catalog?.pairs ?? []).map(pair => [...pair].sort((a,b) => order(a) - order(b)).join('-')));
  return [...[...pairs].sort((a,b) => order(a.split('-')[0]!) - order(b.split('-')[0]!)), ...singles.sort((a,b) => order(a)-order(b))];
}

function gearLabels(entry: PlayerTopEntry, track: string, catalog: RankingCatalog) {
  if (!Array.isArray(entry.gear)) return null;
  const order = new Map(catalog.gear.map((slot, index) => [slot.id, index]));
  const pieces = entry.gear.filter(piece => order.has(piece.slot)).sort((a,b) => order.get(a.slot)! - order.get(b.slot)!);
  if (new Set(pieces.map(piece => piece.slot)).size !== pieces.length) return null;
  const elements = (entry.track ?? track).split('-');
  let scores: ReturnType<typeof buildTrackScore>['slots'] = [];
  if (pieces.length && elements.every(element => catalog.elementIcons[element])) {
    try { scores = buildTrackScore(pieces.map(topGearDraft), elements, catalog, 'dps').slots; }
    catch { /* Missing or outdated scoring reference: show known gear, not invented scores. */ }
  }
  return new Map(pieces.map(piece => {
    const percent = scores.find(slot => slot.gear.id === piece.slot)?.percent;
    return [piece.slot, { stage: piece.titan ? 'titan' : piece.augmented ? 'augmented' : 'normal',
      percent: typeof percent === 'number' && Number.isFinite(percent) ? percent : null }] as const;
  }));
}

function GearStrip({ entry, track, catalog, locale }: { entry: PlayerTopEntry; track: string; catalog: RankingCatalog; locale: Locale }) {
  const t = localeText(locale);
  const pieces = useMemo(() => gearLabels(entry, track, catalog), [entry, track, catalog]);
  if (!pieces) return <span className={`${styles.equipment} ${styles.equipmentUnavailable}`}>{t('Gear not available', 'Нет данных об экипировке')}</span>;
  return <span className={rank.slotStrip + ' ' + styles.equipment} aria-label={t('Best known gear', 'Лучшая известная экипировка')}>
    {catalog.gear.map(slot => {
      const piece = pieces.get(slot.id);
      const name = slot.name[locale] ?? slot.name.en;
      if (!piece) return <span key={slot.id} data-slot={slot.id} className={styles.missing} title={t('No known item: ', 'Нет записи: ') + name} />;
      const title = name + ' · ' + (piece.percent === null ? t('Score unavailable', 'Оценка недоступна') : formatFixed(piece.percent, locale, 1) + '% GRV');
      return <span key={slot.id} data-slot={slot.id} data-stage={piece.stage} data-grade={rollValueQuality(piece.percent, 100).grade}
        className={[rank.slotChip, build.rollValueTheme, styles.gear].join(' ')} title={title} aria-label={title}>
        <img className={rank.gearIcon} src={slot.icons[piece.stage]} alt="" />
      </span>;
    })}
  </span>;
}

export function RankingCard({ elements, copy, locale, formatNumber, initialRankingData }: RankingCardProps) {
  const t = localeText(locale);
  const [track, setTrack] = useState('all');
  const source = useGameData<RankingCatalogSource>('runtime/ranking-page', { namespace: '', initialData: initialRankingData ?? undefined });
  const catalog = useMemo(() => source.data ? buildRankingCatalog(source.data) : null, [source.data]);
  const options = useMemo(() => trackOptions(catalog, elements), [catalog, elements]);
  const top = useBoard(track);
  const board = top.board;
  const shownTrack = top.displayedTrack;
  const all = t('All elements', 'Все стихии');
  function label(value: string, compact = false) {
    return value.split('-').map(element => compact && element === 'Physical' && locale === 'en' ? 'Phys' : elementLabel(element, locale)).join(' / ');
  }
  function icon(value: string) {
    const [first, second] = value.split('-');
    const pair = getDualElementIconPath(first, second);
    const path = pair ?? catalog?.elementIcons[first!]?.icon ?? elements.find(element => element.id === first)?.image;
    return path ? gameAsset(path) : undefined;
  }
  function href(q?: string | null, linkTrack = track) {
    const query = new URLSearchParams();
    if (linkTrack !== 'all') query.set('track', linkTrack);
    if (q) query.set('q', q);
    return '/tools/ranking/' + (query.size ? '?' + query : '');
  }
  const note = top.status === 'loading' ? board ? t('Saved results · updating', 'Сохранённые данные · обновляем') : t('Loading rankings…', 'Загружаем рейтинг…') :
    top.status === 'error' ? board && shownTrack === track ? t('Saved results', 'Сохранённые данные') : t('Ranking unavailable', 'Рейтинг недоступен') :
    board?.snapshotAt ? t('Saved results', 'Сохранённые данные') :
    board?.total != null ? t('Ranked players: ', 'Всего игроков: ') + formatNumber(board.total) : '';
  return <ToolPanel id="ranking" title={copy.ranking.title}
    description={t('Player and gear rankings by GRV, role and element. Import game data through Live Capture.', 'Рейтинг игроков и предметов по качеству экипировки (GRV) для каждой роли и стихии. Импорт данных из игры через Live Capture.')}
    footer={<ToolFooter href={href()} label={t('Full ranking', 'Весь рейтинг')}>{t('GRV: gear score and share of the maximum.', 'GRV: очки экипировки и доля от максимума.')}</ToolFooter>}>
    <div className={styles.body}>
      <div className={styles.filters} role="group" aria-label={copy.ranking.elementsLabel}>
        {['all', ...options].map(id => <button key={id} type="button" aria-pressed={track === id} onClick={() => setTrack(id)} title={id === 'all' ? all : label(id)}>
          {id !== 'all' && icon(id) && <img src={icon(id)} alt="" />}{id === 'all' ? t('All', 'Все') : label(id, true)}
        </button>)}
      </div>
      <div className={hub.leaderboard + ' ' + styles.board} aria-busy={top.status === 'loading'}>
        <div className={hub.leaderboardHead + ' ' + styles.head}><b>TOP 5 · DPS · {shownTrack === 'all' ? all : label(shownTrack)}</b>
          <span className={styles.columnTitle}>{t('Best known gear', 'Лучшая известная экипировка')}</span><small role="status">{note}{top.status === 'error' && <> · <button type="button" className={styles.retry} onClick={top.retry}>{t('Retry', 'Повторить')}</button></>}</small>
        </div>
        {board?.rows.length ? <ol className={hub.leaderboardRows + ' ' + styles.rows}>{board.rows.map(entry => {
          const server = entry.player.serverId ? getServerById(entry.player.serverId) : null;
          const rowIcon = icon(entry.track ?? shownTrack);
          return <li key={entry.rank}><Link href={href(entry.player.uid ?? entry.player.nickname, shownTrack)} prefetch={false}
            className={hub.leaderRow + ' ' + styles.row} data-place={entry.rank <= 3 ? entry.rank : undefined}>
            <span className={hub.leaderRank}>{entry.rank}</span>
            <span className={`${hub.leaderRegion} ${styles.region}`}><RegionCode region={entry.player.region ?? server?.regionCode} /><small>{server?.name ?? entry.player.serverId}</small></span>
            <span className={`${hub.leaderName} ${styles.name}`}><span className={`${hub.leaderVerified} ${styles.verified}`} {...(isVerifiedPlayer(entry) ? { title: copy.ranking.verified, 'aria-label': copy.ranking.verified } : { 'aria-hidden': true })}>{isVerifiedPlayer(entry) ? '✓' : ''}</span>
              {rowIcon && <img src={rowIcon} alt={label(entry.track ?? shownTrack)} />}<span className={`${hub.leaderNick} ${styles.nick}`} title={entry.player.nickname ?? undefined}><NicknameLabel nickname={entry.player.nickname} /></span>
            </span>
            {catalog ? <GearStrip entry={entry} track={shownTrack} catalog={catalog} locale={locale} /> : <span className={styles.equipment} />}
            <span className={`${hub.leaderScore} ${styles.score}`} data-grade={rollValueQuality(entry.score, 100).grade}><span className={hub.leaderScoreValues}>
              <span className={hub.leaderPoints + ' ' + styles.points}>{formatFixed(entry.score * entry.maxScore / 100, locale, 1)} <small>GRV</small></span>
              <b>{formatFixed(entry.score, locale, 1)}%</b>
            </span><span className={hub.leaderMeter} aria-hidden="true"><span style={{ width: Math.min(100, Math.max(0, entry.score)) + '%' }} /></span></span>
          </Link></li>;
        })}</ol> : <p className={styles.empty} role="status">{top.status === 'error' ? t('No results loaded. You can still open the full ranking.', 'Результаты не загружены. Можно открыть полный рейтинг.') : top.status === 'loading' ? t('Loading players…', 'Загружаем игроков…') : t('There are no players on this board yet.', 'В этой группе пока нет игроков.')}</p>}
      </div>
    </div>
  </ToolPanel>;
}
