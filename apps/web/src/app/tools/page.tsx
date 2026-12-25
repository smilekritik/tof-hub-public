import type { Metadata } from 'next';
import { ToolsHubView, TOOLS_HUB_COPY } from '@/features/tools-hub';
import { loadHubRankingPreview } from '@/features/tools-hub/ranking-preview.server';
import { resolveServerLocale } from '@/lib/i18n/server';
import { buildMetadata } from '@/lib/seo';
import { loadToolsStaticPreview } from '@/features/tools-hub/tools-preview.server';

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
  const [preview, rankingPreview] = await Promise.all([loadToolsStaticPreview(locale), loadHubRankingPreview()]);
  return <ToolsHubView {...preview} rankingPreview={rankingPreview} />;
}
