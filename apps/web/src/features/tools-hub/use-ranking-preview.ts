'use client';
import {useCallback, useEffect, useRef, useState} from 'react';
import {hubRankingPreviewSchema, type HubRankingPreview} from '@tof-hub/contracts';

export const HUB_RANKING_REFRESH_MS = 125_000;
const RETRY_MS = 15_000;
const LAST_VALID_MS = 2 * HUB_RANKING_REFRESH_MS;
export type RankingPreviewState = {boards: HubRankingPreview['boards']; status: 'loading' | 'ready' | 'error'; retry: () => void};
const complete = (preview: HubRankingPreview) => preview.tracks.every(track => !!preview.boards[track]);
const initialState = (preview: HubRankingPreview | null): Omit<RankingPreviewState, 'retry'> => ({
  boards: preview?.boards ?? {},
  status: preview?.boards.all ? 'ready' : 'loading',
});

/** One shared preview across the six hub panels. The server seed renders on the first paint;
 * filters select their own rows locally and do not launch full-ranking requests. */
export function useHubRankingPreview(initial: HubRankingPreview | null): RankingPreviewState {
  const [state, setState] = useState(() => initialState(initial));
  const refreshRef = useRef<() => void>(() => {});
  const retry = useCallback(() => refreshRef.current(), []);
  useEffect(() => {
    let active = true;
    let controller: AbortController | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let lastValidAt = initial ? Date.now() : 0;
    let nextAt = Date.now();
    const schedule = (delay: number) => {
      clearTimeout(timer);
      nextAt = Date.now() + delay;
      timer = setTimeout(() => void refresh(), delay);
    };
    const refresh = async () => {
      if (!active || controller || document.hidden) return;
      clearTimeout(timer);
      controller = new AbortController();
      const request = controller;
      const timeout = setTimeout(() => request.abort(), 8000);
      setState(previous => ({...previous, status: 'loading'}));
      let delay = RETRY_MS;
      try {
        const response = await fetch('/api/v1/ranking/hub-preview', {cache: 'no-store', signal: request.signal});
        if (!response.ok) {
          // The API is unable to confirm current visibility. Do not show a previously moderated row.
          if (response.status === 503 && active) { lastValidAt = 0; setState({boards: {}, status: 'error'}); return; }
          throw new Error('Ranking unavailable');
        }
        const result = hubRankingPreviewSchema.parse(await response.json());
        if (!active) return;
        lastValidAt = Date.now();
        // Successful response is authoritative: do not retain boards omitted by the API.
        setState({boards: result.boards, status: 'ready'});
        if (complete(result)) delay = HUB_RANKING_REFRESH_MS;
      } catch {
        if (active) setState(previous => ({boards: Date.now() - lastValidAt <= LAST_VALID_MS ? previous.boards : {}, status: 'error'}));
      } finally {
        clearTimeout(timeout);
        controller = null;
        if (active) schedule(delay);
      }
    };
    const visible = () => { if (!document.hidden && Date.now() >= nextAt) void refresh(); };
    refreshRef.current = () => void refresh();
    document.addEventListener('visibilitychange', visible);
    if (initial) setState(initialState(initial));
    if (initial?.boards.all) {
      schedule(complete(initial) ? HUB_RANKING_REFRESH_MS : RETRY_MS);
    } else schedule(0);
    return () => { active = false; controller?.abort(); clearTimeout(timer); document.removeEventListener('visibilitychange', visible); refreshRef.current = () => {}; };
  }, [initial]);
  return {...state, retry};
}
