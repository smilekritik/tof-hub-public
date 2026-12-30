import {generatePageMetadata, type SeoPageProps} from '@/lib/seo/server';
import { loadServerGameData } from '@/lib/game-data-server';
import type { FceViewProps } from '@/features/datamine/fce/fce-types';
import { resolveServerLocale } from '@/lib/i18n/server';
import { loadServerOowSummary } from '@/features/datamine/data';
import { OowView } from '@/features/datamine/oow';
import { readOowSelection, selectOowSeason, initialOowFloorSlice } from '@/features/datamine/oow/oow-selection';
import { loadServerOowFloors } from '@/features/datamine/oow/oow-server';
import type { OowViewProps } from '@/features/datamine/oow/oow-types';
import { getSeasonsList, getBuffsDictionary, forecastRows } from '@/features/datamine/oow/oow-data';
import { OowForecastSchema } from '@tof-hub/contracts';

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
  const [initialSummary, effectCatalog, initialBossCards, rawForecast] = await Promise.all([
    loadServerOowSummary(locale, { throwOnNotFound: false }),
    loadServerGameData<OowViewProps['initialEffectCatalog']>(locale, 'oow/effects', { throwOnNotFound: false }),
    loadServerGameData<FceViewProps['initialCards']>('', 'fce-cards', { throwOnNotFound: false }),
    loadServerGameData('', 'oow-forecast', { throwOnNotFound: false }),
  ]);
  const latest = getSeasonsList(initialSummary, 'standard').at(-1);
  const parsed = OowForecastSchema.safeParse(rawForecast);
  const forecast = parsed.success && latest && parsed.data.baseSeason === latest.season &&
    parsed.data.baseEndDate === latest.endDate.slice(0, 10) && parsed.data.season === latest.season + 1
    ? parsed.data : null;
  const initialForecast = Boolean(forecast && mode === 'standard' && selection.tab !== 'difficulty' && selection.s === forecast.season);
  // Provenance stays in the generated dataset; the interactive view receives presentation fields only.
  const present = (effects: NonNullable<OowViewProps['initialEffectCatalog']>['modes']['standard']) =>
    effects.map(({ id, name, description, icon }) => ({ id, name, description, icon }));
  const initialEffectCatalog = effectCatalog ? { modes: { standard: present(effectCatalog.modes.standard), mmo: present(effectCatalog.modes.mmo) } } : null;
  const season = selectOowSeason(initialSummary, mode, selection.s);
  // Only the selected shard is read on the server; unexpanded rows exclude deep intel.
  const data = initialForecast && forecast
    ? forecastRows(forecast, getBuffsDictionary(initialSummary?.buffs))
    : await loadServerOowFloors(locale, mode, season);
  // Seed the selected chart series on the server. No future season shard exists.
  const chartIds = getSeasonsList(initialSummary, mode).map(s => s.season);
  if (mode === 'standard' && forecast) chartIds.push(forecast.season);
  const selected = initialForecast && forecast ? forecast.season : season;
  const chartSelection = [...new Set([selected, ...chartIds.slice().reverse()])].slice(0, 4);
  const initialChartFloors = selection.tab === 'charts' ? Object.fromEntries(await Promise.all(
    chartSelection.filter(id => id !== forecast?.season || mode === 'mmo').map(async id => {
      const rows = id === selected ? data : await loadServerOowFloors(locale, mode, id);
      return [id, rows.map(({floor, totalHp, effectiveHp, maxHp, maxMobEffectiveHp}) =>
        ({floor, totalHp, effectiveHp, maxHp, maxMobEffectiveHp}))] as const;
    })
  )) : undefined;
  const validSelection = !initialForecast && selection.s != null && selection.s !== season ? {} : selection;
  const slice = initialOowFloorSlice(data, validSelection);
  const langQuery = Array.isArray(params.lang) ? params.lang[0] : params.lang;
  return (
    <OowView
      forecast={forecast}
      initialForecast={initialForecast}
      initialChartFloors={initialChartFloors}
      initialSummary={initialSummary}
      initialEffectCatalog={initialEffectCatalog}
      initialBossCards={initialBossCards}
      initialLocale={locale}
      initialMode={mode}
      initialTab={selection.tab}
      initialSeason={season}
      initialFloor={slice.floor}
      initialMob={slice.mob}
      initialFloors={initialForecast ? [] : slice.floors}
      initialLangQuery={langQuery}
    />
  );
}
