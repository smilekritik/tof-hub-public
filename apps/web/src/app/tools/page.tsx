import { wishOrders, type BannerRecord } from '@/features/tools-hub/wish-orders';
import type { Metadata } from 'next';
import { adaptCompCatalog } from '@tof-hub/game-domain';
import type { HandbookTitanData } from '@/features/datamine/contracts/handbook';
import { ToolsHubView, TOOLS_HUB_COPY } from '@/features/tools-hub';
import { buildTitanPreview } from '@/features/tools-hub/titan-preview';
import { projectCompPreviewCatalog } from '@/features/tools-hub/comp-preview-catalog';
import type { RankingCatalogSource } from '@/features/ranking/catalog';
import { loadHubSummary } from '@/lib/hub-summary/server';
import { loadServerGameData } from '@/lib/game-data-server';
import { resolveServerLocale } from '@/lib/i18n/server';
import { buildMetadata } from '@/lib/seo';

export async function generateMetadata(): Promise<Metadata> {
  const { locale } = await resolveServerLocale();
  return buildMetadata({
    title: 'Tools',
    description: TOOLS_HUB_COPY[locale].subtitle,
    path: '/tools/',
  });
}

export default async function ToolsHubPage() {
  const { locale } = await resolveServerLocale();
  const [summary, compData, localizedCompData, titanData, banners, rankingData] = await Promise.all([
    loadHubSummary(),
    // Icons are not localized: the English Comp catalog resolves the default squad for every locale. Read the runtime
    // projection the Comp page fetches (en/runtime/comp.json): the release does not ship the full en/comp.json.
    loadServerGameData<unknown>('en', 'runtime/comp', { throwOnNotFound: false }),
    locale === 'en' ? Promise.resolve(null) : loadServerGameData<unknown>(locale, 'runtime/comp', { throwOnNotFound: false }),
    loadServerGameData<HandbookTitanData | null>('handbook', 'titan', { throwOnNotFound: false }),
    loadServerGameData<BannerRecord[]>('', 'wish-banners', { throwOnNotFound: false }),
    loadServerGameData<RankingCatalogSource | null>('', 'runtime/ranking-page', { throwOnNotFound: false }),
  ]);
  const catalog = compData ? adaptCompCatalog(compData) : null;
  const localizedCatalog = locale === 'en' ? catalog : localizedCompData ? adaptCompCatalog(localizedCompData) : null;
  return <ToolsHubView orders={wishOrders(banners ?? [], summary?.tools.wish?.id, catalog)} summary={summary} titanPreview={buildTitanPreview(titanData, catalog)}
    compPreview={projectCompPreviewCatalog(localizedCatalog, locale)} rankingData={rankingData} />;
}
