'use client';

import { localizedUi } from '@tof-hub/i18n';
import { adaptCompCatalog } from '@tof-hub/game-domain';
import { gameAsset } from '@tof-hub/game-assets';
import { Button, LoadingState } from '@tof-hub/ui';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { HubShowcase } from '@/components/section-hub/showcase';
import { useI18n } from '@/lib/i18n';
import { intlLocale } from '@/lib/i18n/format';
import { localeText } from '@/lib/i18n/text';
import { fetchGameData } from '@/lib/game-data-client';
import type { ToolsHubSummary } from '@/lib/hub-summary/server';
import type { BuildCatalog } from '@/features/build/types';
import type { OptimizerDemo } from '@/features/optimizer/model';
import type { RankingCatalogSource } from '@/features/ranking/catalog';
import type { HubRankingPreview } from '@tof-hub/contracts';
import { useHubRankingPreview } from './use-ranking-preview';
import type { CompPreviewCatalog } from './comp-preview-catalog';
import { TOOLS_HUB_COPY } from './copy';
import { RankingCard } from './ranking-card';
import { TitanShowcase } from './titan-showcase';
import type { TitanPreviewData } from './titan-preview';
import { WishPreview, type WishOrder } from './wish-preview';
import { ToolPanel, ToolFooter } from './panel';
import { warmPreviewImages } from './preview-assets';

function lazyModule<M>(load: () => Promise<M>) {
  let value: M | undefined, pending: Promise<M> | undefined;
  return {
    peek: () => value,
    load: () => {
      if (value) return Promise.resolve(value);
      if (!pending) pending = load().then(module => { value = module; return module; }).catch(error => {
        pending = undefined;
        throw error;
      });
      return pending;
    },
  };
}

const buildModule = lazyModule(() => import('./live-build-preview'));
const optimizerModule = lazyModule(() => import('./live-optimizer-preview'));
const multiplierModule = lazyModule(() => import('./live-multiplier-preview'));
const compModule = lazyModule(() => import('./live-comp-preview'));

function PreparedModule<M>({ resource, render, fallback }: {
  resource: ReturnType<typeof lazyModule<M>>;
  render: (module: M) => ReactNode;
  fallback: (failed: boolean, retry: () => void) => ReactNode;
}) {
  const [module, setModule] = useState<M | undefined>(() => resource.peek());
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    if (module) return;
    let active = true;
    resource.load().then(value => { if (active) setModule(() => value); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [resource, module, attempt]);
  return module ? render(module) : fallback(failed, () => { setFailed(false); retry(value => value + 1); });
}

// Both native Build and Optimizer use the same release catalog and the same promise-aware cache.
// No full editor catalog is mounted or downloaded merely to show the other panels.
const preparationOptions = () => ({ signal: typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(15_000) : undefined });
const prepareBuildData = () => fetchGameData<BuildCatalog>('', 'build-page', preparationOptions());

async function prepareBuild() {
  const [, catalog] = await Promise.all([buildModule.load(), prepareBuildData()]);
  const draft = catalog.demoDraft;
  const art = catalog.artworks.find(row => row.id === draft.art.id);
  const icons = draft.weapons.map(weapon => catalog.weapons.find(row => row.id === weapon.id)?.icon);
  const avatar = catalog.avatars.find(row => row.id === draft.profile.avatarId)?.icon;
  const frame = catalog.avatarFrames.find(row => row.id === draft.profile.avatarFrameId)?.icon;
  await warmPreviewImages([art?.url, avatar, frame, ...icons]);
}

async function prepareOptimizer() {
  const [module, catalog, demo] = await Promise.all([optimizerModule.load(), prepareBuildData(), fetchGameData<OptimizerDemo>('', 'optimizer-demo', preparationOptions())]);
  const entries = module.prepareOptimizerEntries(catalog, demo);
  await warmPreviewImages(entries.flatMap(entry => {
    const meta = catalog.gear.find(row => row.id === entry.current.id);
    return meta ? Object.values(meta.icons) : [];
  }));
}

export interface ToolsHubViewProps {
  summary: ToolsHubSummary | null;
  titanPreview: TitanPreviewData | null;
  orders?: WishOrder[];
  compPreview?: CompPreviewCatalog | null;
  rankingData?: RankingCatalogSource | null;
  rankingPreview?: HubRankingPreview | null;
}
export function ToolsHubView({ summary, titanPreview, orders = [], compPreview, rankingData, rankingPreview = null }: ToolsHubViewProps) {
  const ranking = useHubRankingPreview(rankingPreview);
  const { locale } = useI18n(), t = localeText(locale), copy = localizedUi(TOOLS_HUB_COPY, locale);
  const nf = useMemo(() => new Intl.NumberFormat(intlLocale(locale)), [locale]);
  const elements = summary?.tools.ranking.strip ?? [];
  const banner = summary?.tools.wish ?? null;
  const loadingFallback = (failed: boolean, retry: () => void) => <div style={{ display: 'grid', placeItems: 'center', flex: 1, minHeight: 0 }}>
    {failed ? <div role="status"><p>{t('Data unavailable.', 'Данные недоступны.')}</p><Button onClick={retry}>{t('Retry', 'Повторить')}</Button></div> : <LoadingState message={t('Loading details…', 'Загрузка данных…')}/>}
  </div>;
  async function prepareComp() {
    const current = compPreview?.locale === locale ? compPreview.catalog : null;
    const [module, catalog] = await Promise.all([
      compModule.load(),
      current ? Promise.resolve(current) : fetchGameData<unknown>(locale, 'comp', preparationOptions()).then(adaptCompCatalog),
    ]);
    await module.prepareCompAssets(catalog);
  }
  const buildFooter = <ToolFooter href="/tools/build/" label={t('Create build card','Создать карточку')}>{t('PNG export','Экспорт в PNG')}</ToolFooter>;
  const optimizerFooter = <ToolFooter href="/tools/optimizer/" label={t('Check my gear','Проверить рюкзак')}/>;
  const multiplierTitle = t('Damage multiplier', 'Множитель урона');
  const multiplierHint = t('Compare solo damage with team damage.', 'Сравни урон в одиночку и с отрядом.');
  const compTitle = t('Comp showcase','Конструктор отряда');
  return <HubShowcase title={copy.title} kind="tools" panels={[
    {id:'ranking',title:copy.ranking.title,shortTitle:copy.ranking.title,description:t('Find the top players and gear for your element.','Найди лучших игроков и вещи для своей стихии.'),
      prepare: rankingData ? undefined : () => fetchGameData('', 'runtime/ranking-page', preparationOptions()),
      content:<RankingCard copy={copy} locale={locale} elements={elements} formatNumber={n=>nf.format(n)} initialRankingData={rankingData} preview={ranking}/>},
    {id:'build',title:copy.build.title,shortTitle:t('Build','Билд'),description:t('Create a character build and save it as a PNG.','Сохрани сборку персонажа в PNG.'),
      prepare: prepareBuild,
      content:<ToolPanel id="build" title={copy.build.title} description={t('Your complete build on one card: weapons, matrices, gear and combat stats. Import game data or build manually, then export to PNG.','Полный билд на одной карточке: оружие, матрицы, экипировка и боевые статы. Импорт из игры или ручная сборка, экспорт в PNG.')} footer={buildFooter}>
        <PreparedModule resource={buildModule} render={module => <module.LiveBuildPreview/>} fallback={loadingFallback}/>
      </ToolPanel>},
    {id:'optimizer',title:copy.optimizer.title,shortTitle:t('Optimizer','Оптимайзер'),description:t('Find upgrades in your backpack.','Найди в рюкзаке вещи для усиления билда.'),
      prepare: prepareOptimizer,
      content:<PreparedModule resource={optimizerModule} render={module => <module.LiveOptimizerPreview title={copy.optimizer.title}/>}
        fallback={(failed, retry) => <ToolPanel id="optimizer" title={copy.optimizer.title} footer={optimizerFooter}>{loadingFallback(failed, retry)}</ToolPanel>}/>},
    {id:'multiplier',title:multiplierTitle,shortTitle:t('Multiplier','Множитель'),description:multiplierHint,
      prepare: () => Promise.all([multiplierModule.load(), prepareBuildData(), fetchGameData('', 'multiplier', preparationOptions())]).then(() => undefined),
      content:<ToolPanel id="multiplier" title={multiplierTitle}
        description={t('Choose a sample team to see how allies change the damage dealer’s multiplier in Origin of War.', 'Выбери пример отряда и посмотри, как союзники меняют множитель урона основного бойца в «Истоках войны».')}
        footer={<ToolFooter href="/tools/multiplier/" label={t('Open calculator','Открыть калькулятор')}/>}>
        <PreparedModule resource={multiplierModule} render={module => <module.LiveMultiplierPreview fallback={loadingFallback}/>} fallback={loadingFallback}/>
      </ToolPanel>},
    {id:'comp',title:compTitle,shortTitle:t('Team','Отряд'),description:t('Plan team builds for parties and raids.','Планируй составы для группы и рейда.'),
      prepare: prepareComp,
      content:<PreparedModule resource={compModule} render={module => <module.LiveCompPreview copy={copy} elements={elements} initial={compPreview}/>}
        fallback={(failed, retry) => <ToolPanel id="comp" title={compTitle} footer={<ToolFooter href="/tools/comp/" label={t('Create your own squad','Собрать свой отряд')}/>}>{loadingFallback(failed, retry)}</ToolPanel>}/>},
    {id:'wish',title:copy.wish.title,shortTitle:t('Wishes','Крутки'),description:t('Check pity and plan your special orders.','Проверь гарант и спланируй спецзаказы.'),
      prepare: () => warmPreviewImages([banner?.background, banner?.image, ...orders.map(order => order.icon ? gameAsset(order.icon) : null)]),
      content:<WishPreview banner={banner} orders={orders} copy={copy}/>},
    {id:'titan',title:t('Titan Calculator','Калькулятор титанки'),shortTitle:t('Titan','Титанка'),description:t('Find the best Titan stats for your build.','Подбери редкие статы под свой билд.'),
      prepare: () => warmPreviewImages([...(titanPreview?.weapons.map(w => w.icon) ?? []), ...Object.values(titanPreview?.stats ?? {}).map(s => s.icon)]),
      content:<TitanShowcase data={titanPreview}/>},
  ]}/>;
}
