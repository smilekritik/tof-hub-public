import 'server-only';
import {stat} from 'node:fs/promises';
import {adaptCompCatalog} from '@tof-hub/game-domain';
import type {Locale} from '@tof-hub/i18n';
import type {HandbookTitanData} from '@/features/datamine/contracts/handbook';
import type {RankingCatalogSource} from '@/features/ranking/catalog';
import {loadToolsHubSummary} from '@/lib/hub-summary/server';
import {getServerGameDataRoot, loadServerGameData, resolveServerDatasetPath, resolveServerManifestPath} from '@/lib/game-data-server';
import {wishOrders, type BannerRecord} from './wish-orders';
import {buildTitanPreview} from './titan-preview';
import {projectCompPreviewCatalog} from './comp-preview-catalog';

export type ToolsStaticPreview = {
  summary: Awaited<ReturnType<typeof loadToolsHubSummary>>;
  orders: ReturnType<typeof wishOrders>;
  titanPreview: ReturnType<typeof buildTitanPreview>;
  compPreview: ReturnType<typeof projectCompPreviewCatalog>;
  rankingData: RankingCatalogSource | null;
};
async function makeStaticPreview(locale: Locale): Promise<{data: ToolsStaticPreview; complete: boolean}> {
  const [summary, compData, localizedCompData, titanData, banners, rankingData] = await Promise.all([
    loadToolsHubSummary(),
    loadServerGameData<unknown>('en', 'runtime/comp', {throwOnNotFound:false}),
    locale === 'en' ? Promise.resolve(null) : loadServerGameData<unknown>(locale, 'runtime/comp', {throwOnNotFound:false}),
    loadServerGameData<HandbookTitanData | null>('handbook', 'titan', {throwOnNotFound:false}),
    loadServerGameData<BannerRecord[]>('', 'wish-banners', {throwOnNotFound:false}),
    loadServerGameData<RankingCatalogSource | null>('', 'runtime/ranking-page', {throwOnNotFound:false}),
  ]);
  const catalog = compData ? adaptCompCatalog(compData) : null;
  const localizedCatalog = locale === 'en' ? catalog : localizedCompData ? adaptCompCatalog(localizedCompData) : null;
  const data = {summary, orders:wishOrders(banners ?? [], summary?.tools.wish?.id, catalog),
    titanPreview:buildTitanPreview(titanData, catalog), compPreview:projectCompPreviewCatalog(localizedCatalog, locale), rankingData};
  return {data, complete:Boolean(summary && banners && data.titanPreview && data.compPreview && rankingData)};
}

const FULL_TTL_MS = 120_000, RETRY_MS = 10_000, MAX_LOCALES = 4;
type Entry = {expiresAt:number; promise:Promise<ToolsStaticPreview>};
const entries = new Map<string,Entry>();
async function stamp(file:string) {
  try {const info=await stat(file);return info.mtimeMs+':'+info.size;} catch{return 'missing';}
}

/** Cache the CPU-heavy legal Titan enumeration and static catalog projections, never live player ranking rows. */
export async function loadToolsStaticPreview(locale: Locale): Promise<ToolsStaticPreview> {
  const root=getServerGameDataRoot();
  const files=[resolveServerManifestPath(root),...[
    ['', 'hub-summary'], ['en','hub-summary'], ['en','runtime/comp'], [locale,'runtime/comp'],
    ['handbook','titan'], ['en','titan'], ['','wish-banners'], ['en','wish-banners'],
    ['','runtime/ranking-page'], ['en','runtime/ranking-page'],
  ].map(([culture,dataset])=>resolveServerDatasetPath(culture!,dataset!,root))];
  const revision=(await Promise.all([...new Set(files)].map(stamp))).join('|');
  const key=root+'|'+locale+'|'+revision;
  const current=entries.get(key);
  if(current && current.expiresAt>Date.now()) {
    entries.delete(key);entries.set(key,current);
    return current.promise;
  }
  entries.delete(key);
  while(entries.size>=MAX_LOCALES) entries.delete(entries.keys().next().value!);
  const pending=makeStaticPreview(locale);
  const entry:Entry={expiresAt:Infinity,promise:pending.then(result=>{
    entry.expiresAt=Date.now()+(result.complete?FULL_TTL_MS:RETRY_MS);
    return result.data;
  },error=>{
    if(entries.get(key)===entry) entries.delete(key);
    throw error;
  })};
  entries.set(key,entry);
  return entry.promise;
}
