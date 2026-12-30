import {FceForecastSchema} from '@tof-hub/contracts';
import {generatePageMetadata, type SeoPageProps} from '@/lib/seo/server';
import { loadServerGameData } from '@/lib/game-data-server';
import type { FceViewProps } from '@/features/datamine/fce/fce-types';
import { resolveServerLocale } from '@/lib/i18n/server';
import { loadServerFceIndex, loadServerOowSummary } from '@/features/datamine/data';
import { FceView } from '@/features/datamine/fce';
import { FCE_COPY } from '@/features/datamine/fce';

export async function generateMetadata(props: SeoPageProps) {
  return generatePageMetadata('/datamine/fce/', props);
}


export default async function FcePage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await resolveServerLocale();
  const params = (searchParams ? await searchParams : undefined) || {};
  const modeRaw = Array.isArray(params.mode) ? params.mode[0] : params.mode;
  const initialData = await loadServerFceIndex(locale, { throwOnNotFound: false });

  const [cards, oowPresentation, preview] = await Promise.all([
    loadServerGameData<FceViewProps['initialCards']>('', 'fce-cards', {throwOnNotFound: false}),
    loadServerOowSummary(locale, { throwOnNotFound: false }),
    loadServerGameData('', 'fce-forecast', {throwOnNotFound: false}),
  ]);
  const parsed = FceForecastSchema.safeParse(preview);
  const last = cards?.standard.at(-1);
  const forecast = parsed.success && last && parsed.data.baseOrder === last.order &&
    parsed.data.baseBoss === last.boss_id ? parsed.data : null;
  const initialCards = cards && forecast ? {...cards, standard: [...cards.standard, ...forecast.bosses]} : cards;
  return (
    <FceView
      initialData={initialData}
      initialCards={initialCards}
      initialLocale={locale}
      initialMode={modeRaw === 'mmo' ? 'mmo' : null}
      initialBoss={typeof params.boss === 'string' ? params.boss : null}
      statIcons={oowPresentation?.statIcons}
    />
  );
}
