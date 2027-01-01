import React from 'react';
import {act, fireEvent, render, screen, within} from '@testing-library/react';
import {renderToString} from 'react-dom/server';
import {afterEach, describe, expect, it, vi} from 'vitest';
import type {HubRankingPreview} from '@tof-hub/contracts';
import {hubRankingTracks} from '@tof-hub/contracts';
import {RankingCard} from './ranking-card';
import {TOOLS_HUB_COPY} from './copy';
import {HUB_RANKING_REFRESH_MS, useHubRankingPreview} from './use-ranking-preview';

vi.mock('@/lib/game-data-client', () => ({useGameData: () => ({data:{}})}));
vi.mock('@/features/ranking/catalog', () => ({buildRankingCatalog: () => ({elementIcons:Object.fromEntries(['Physical','Flame','Frost','Volt','Altered'].map(id=>[id,{}])),pairs:[['Physical','Flame'],['Frost','Volt']],gear:[]})}));
vi.mock('next/link', () => ({default: ({href, children, ...props}: any) => <a href={href} {...props}>{children}</a>}));
const tracks = hubRankingTracks();
const seed: HubRankingPreview = {tracks,boards:Object.fromEntries(tracks.map(track => [track,{total:123,rows:[{rank:1,score:90,maxScore:1000,track:track==='all'?'Flame':track,gear:[],player:{nickname:'Player '+track,uid:null,region:'EU',serverId:null}}]}]))};
const success = (data: HubRankingPreview) => ({ok:true,status:200,json:async()=>data});
function View({initial}:{initial:HubRankingPreview|null}) { const preview=useHubRankingPreview(initial);return <RankingCard elements={[]} copy={TOOLS_HUB_COPY.en} locale="en" formatNumber={String} preview={preview}/>; }
const list = () => screen.getByRole('list');
const flush = async () => { await act(async () => {}); };
afterEach(() => {vi.useRealTimers();vi.unstubAllGlobals();});

describe('ranking preview delivery', () => {
  it('loads the default board immediately when SSR supplied only track names', async () => {
    vi.useFakeTimers();
    const fetch = vi.fn().mockResolvedValue(success(seed));
    vi.stubGlobal('fetch',fetch);
    const initial = {tracks,boards:{}};
    expect(renderToString(<View initial={initial}/>)).toContain('Loading players');
    render(<View initial={initial}/>);
    expect(screen.queryByRole('button',{name:'Retry'})).toBeNull();
    await act(async()=>{await vi.advanceTimersByTimeAsync(0);});
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(within(list()).getByText('Player all')).toBeTruthy();
  });
  it('renders the initial ranking rows into HTML and switches all element filters immediately without a hydration fetch', async () => {
    vi.useFakeTimers(); const fetch=vi.fn(); vi.stubGlobal('fetch',fetch);
    const html=renderToString(<View initial={seed}/>);
    expect(html).toContain('Player all'); expect(html).not.toContain('Loading players');
    render(<View initial={seed}/>);
    expect(within(list()).getByText('Player all')).toBeTruthy();
    const filters=within(screen.getByRole('group',{name:TOOLS_HUB_COPY.en.ranking.elementsLabel})).getAllByRole('button');
    expect(filters).toHaveLength(8);
    for (const [index, key] of ['all','Physical-Flame','Frost-Volt','Physical','Flame','Frost','Volt','Altered'].entries()) {
      fireEvent.click(filters[index]); expect(within(list()).getByText('Player '+key)).toBeTruthy();
      expect(list().className).toContain('rows');
    }
    await act(async () => {await vi.advanceTimersByTimeAsync(HUB_RANKING_REFRESH_MS-1);});
    expect(fetch).not.toHaveBeenCalled();
    fetch.mockResolvedValue(success(seed));await act(async()=>{await vi.advanceTimersByTimeAsync(1);});
    expect(fetch).toHaveBeenCalledTimes(1);expect(fetch.mock.calls[0][0]).toBe('/api/v1/ranking/hub-preview');
    expect(within(list()).getByText('Player Altered')).toBeTruthy();
  });
  it('only requests the compact endpoint on cold hydration, and never shows another filter’s old rows', async () => {
    vi.useFakeTimers(); const fetch=vi.fn().mockResolvedValue(success({tracks,boards:{all:seed.boards.all}}));vi.stubGlobal('fetch',fetch);
    render(<View initial={null}/>);
    await act(async()=>{await vi.advanceTimersByTimeAsync(0);}); await flush();
    expect(fetch).toHaveBeenCalledTimes(1);expect(within(list()).getByText('Player all')).toBeTruthy();
    fireEvent.click(screen.getByRole('button',{name:'Volt'}));
    expect(screen.queryByText('Player all')).toBeNull(); expect(screen.getByText(/Ranking unavailable/)).toBeTruthy();
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it('keeps saved same-filter rows on transport failure but clears unconfirmed visibility on 503', async () => {
    vi.useFakeTimers();const fetch=vi.fn().mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce({ok:false,status:503});vi.stubGlobal('fetch',fetch);
    render(<View initial={seed}/>);
    await act(async()=>{await vi.advanceTimersByTimeAsync(HUB_RANKING_REFRESH_MS);});
    expect(screen.getByText(/Saved results/)).toBeTruthy();expect(within(list()).getByText('Player all')).toBeTruthy();
    fireEvent.click(screen.getByRole('button',{name:'Retry'}));await flush();
    expect(screen.queryByText('Player all')).toBeNull();expect(screen.getByText(/Ranking unavailable/)).toBeTruthy();expect(fetch).toHaveBeenCalledTimes(2);
  });
});
