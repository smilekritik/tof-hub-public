import {generatePageMetadata, type SeoPageProps} from '@/lib/seo/server';
import { loadServerGameData } from '@/lib/game-data-server';
import type { FceViewProps } from '@/features/datamine/fce/fce-types';
import { resolveServerLocale } from '@/lib/i18n/server';
import { loadServerOowSummary } from '@/features/datamine/data';
import { OowView } from '@/features/datamine/oow';
import { readOowSelection, selectOowSeason, initialOowFloorSlice } from '@/features/datamine/oow/oow-selection';
import { loadServerOowFloors } from '@/features/datamine/oow/oow-server';
import type { OowViewProps } from '@/features/datamine/oow/oow-types';

export async function generateMetadata(props: SeoPageProps) {
  return generatePageMetadata('/datamine/oow/', props);
}


export default async function OowPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await resolveServerLocale();
  const params = (searchParams ? await searchParams : undefined) || {};
  const selection = readOowSelection(params);
  const mode = selection.mode ?? 'standard';
  const [initialSummary, effectCatalog, initialBossCards] = await Promise.all([
    loadServerOowSummary(locale, { throwOnNotFound: false }),
    loadServerGameData<OowViewProps['initialEffectCatalog']>(locale, 'oow/effects', { throwOnNotFound: false }),
    loadServerGameData<FceViewProps['initialCards']>('', 'fce-cards', { throwOnNotFound: false }),
  ]);
  // Provenance stays in the generated dataset; the interactive view receives presentation fields only.
  const present = (effects: NonNullable<OowViewProps['initialEffectCatalog']>['modes']['standard']) =>
    effects.map(({ id, name, description, icon }) => ({ id, name, description, icon }));
  const initialEffectCatalog = effectCatalog ? { modes: { standard: present(effectCatalog.modes.standard), mmo: present(effectCatalog.modes.mmo) } } : null;
  const season = selectOowSeason(initialSummary, mode, selection.s);
  // Only the selected shard is read on the server; unexpanded rows exclude deep intel.
  const data = await loadServerOowFloors(locale, mode, season);
  const validSelection = selection.s != null && selection.s !== season ? {} : selection;
  const slice = initialOowFloorSlice(data, validSelection);
  const langQuery = Array.isArray(params.lang) ? params.lang[0] : params.lang;
  return (
    <OowView
      initialSummary={initialSummary}
      initialEffectCatalog={initialEffectCatalog}
      initialBossCards={initialBossCards}
      initialLocale={locale}
      initialMode={mode}
      initialTab={selection.tab}
      initialSeason={season}
      initialFloor={slice.floor}
      initialMob={slice.mob}
      initialFloors={slice.floors}
      initialLangQuery={langQuery}
    />
  );
}
