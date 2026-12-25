import type { Metadata } from 'next';
import { resolveServerLocale } from '@/lib/i18n/server';
import { DatamineHubView } from '@/features/datamine/datamine-hub-view';
import { DATAMINE_HUB_COPY } from '@/features/datamine/hub-copy';
import { loadHubSummary } from '@/lib/hub-summary/server';
import { loadEncounterPreview } from '@/features/datamine/cards/encounter-preview-server';
import { readCachedReferencePreviewSeed } from '@/features/datamine/cards/reference-preview-server';
import { loadFloorPreviewSeed } from '@/features/datamine/cards/floor-preview-server';
import { buildMetadata } from '@/lib/seo';

export async function generateMetadata(): Promise<Metadata> {
  const { locale } = await resolveServerLocale();
  return buildMetadata({
    title: 'Datamine',
    description: DATAMINE_HUB_COPY[locale].subtitle,
    path: '/datamine/',
  });
}

export default async function DatamineHubPage() {
  const { locale } = await resolveServerLocale();
  // The first card and its immediate successor use small seed projections. Later tabs are warmed by intent, not by parsing their full source on each page load.
  const [summary, fce, floorPreviews, referencePreviews] = await Promise.all([loadHubSummary(), loadEncounterPreview('fce', locale).catch(()=>null), loadFloorPreviewSeed(locale), readCachedReferencePreviewSeed(locale)]);
  const encounterPreviews = {locale, fce, raids:null, items:null};
  return <DatamineHubView summary={summary} referencePreviews={referencePreviews} encounterPreviews={encounterPreviews} floorPreviews={floorPreviews} today={new Date().toISOString().slice(0, 10)} />;
}
