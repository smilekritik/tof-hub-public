'use client';

import { useMemo, useState, type ReactNode } from 'react';
import { localized } from '@tof-hub/i18n';
import { Button, LoadingState } from '@tof-hub/ui';
import { useI18n } from '@/lib/i18n';
import { intlLocale } from '@/lib/i18n/format';
import { fillText, localeText } from '@/lib/i18n/text';
import { useGameData } from '@/lib/game-data-client';
import { elementLabel } from '@/features/build/presentation';
import { Stars } from '@/features/build/stars';
import { rollValueContext } from '@/features/build/model';
import type { BuildCatalog, GearDraft } from '@/features/build/types';
import { DEFAULT_TITAN_TARGET } from '@/features/build/browser-storage';
import { rankInventory, slotComparison, type OptimizerDemo, type OutputComparison } from '@/features/optimizer/model';
import native from '@/features/optimizer/optimizer.module.css';
import { ToolPanel, ToolFooter } from './panel';
import styles from './optimizer-preview.module.css';

const stage = (gear: GearDraft) => gear.titan ? 'titan' : gear.augmented ? 'augmented' : 'normal';

function factors(comparison: OutputComparison | null, side: 'value' | 'reference', critBonus?: number) {
  const value = (id: string) => comparison?.factors.find(factor => factor.id === id)?.[side];
  const attack = value('attack'), atkPct = value('attackPercent'), crit = value('crit'), bonus = value('damagePercent');
  return [
    attack != null && atkPct != null ? attack * atkPct : null,
    crit != null && critBonus ? (crit - 1) / critBonus * 100 : null,
    bonus == null ? null : (bonus - 1) * 100,
  ];
}

const preparedEntries = new WeakMap<BuildCatalog, WeakMap<OptimizerDemo, ReturnType<typeof rankInventory>>>();
/** Compute the real comparison once for the current catalog and demo, not on every slideshow revisit. */
export function prepareOptimizerEntries(catalog: BuildCatalog, demo: OptimizerDemo) {
  let byDemo = preparedEntries.get(catalog);
  if (!byDemo) { byDemo = new WeakMap(); preparedEntries.set(catalog, byDemo); }
  const cached = byDemo.get(demo);
  if (cached) return cached;
  const seen = new Set<string>();
  const entries = rankInventory(demo.pieces, catalog.demoDraft, catalog, DEFAULT_TITAN_TARGET).filter(entry => {
    if (!entry.projection.gear || seen.has(entry.piece.gear.id)) return false;
    seen.add(entry.piece.gear.id);
    return true;
  }).slice(0, 3);
  byDemo.set(demo, entries);
  return entries;
}
export function LiveOptimizerPreview({ title }: { title: string }) {
  const { locale } = useI18n(), t = localeText(locale);
  const source = useGameData<BuildCatalog>('build-page', { namespace: '' });
  const demo = useGameData<OptimizerDemo>('optimizer-demo', { namespace: '' });
  const [index, setIndex] = useState(0);
  const entries = useMemo(() => source.data && demo.data ? prepareOptimizerEntries(source.data, demo.data) : [], [source.data, demo.data]);

  const catalog = source.data;
  const entry = entries[index] ?? entries[0];
  const bothLower = entry?.now && entry.forecast && entry.now.gain < 0 && entry.forecast.gain < 0;
  const description = t(
    'Compare gear by its impact on your build’s damage, accounting for ATK%, damage bonuses, element and the crit chance cap.',
    'Сравни экипировку по расчётному урону билда с учётом АТК%, бонусов урона, стихии и предела шанса крита.',
  );
  const footer = <ToolFooter href="/tools/optimizer/" label={t('Check my gear', 'Проверить рюкзак')}>
    {entry && <span className={styles.help}>{bothLower
      ? t('This build does better with the equipped item.', 'В этом билде лучше оставить надетое.')
      : t('Compared with the equipped piece.', 'Сравнение с надетой вещью.')}</span>}
  </ToolFooter>;
  const wrap = (content: ReactNode) => <ToolPanel className={styles.panel} id="optimizer" title={title} description={description} footer={footer}>{content}</ToolPanel>;

  if (!catalog || !entry || !demo.data) return wrap(
    source.isLoading || demo.isLoading
      ? <LoadingState message={t('Loading details…', 'Загрузка данных…')} />
      : <div role="status"><p>{t('Data unavailable.', 'Данные недоступны.')}</p><Button onClick={() => { if (!source.data) void source.reload().catch(() => undefined); if (!demo.data || source.data) void demo.reload().catch(() => undefined); }}>{t('Retry', 'Повторить')}</Button></div>,
  );

  const context = rollValueContext(catalog.demoDraft, catalog);
  const format = (value: number | null | undefined, digits = 0) => value != null && Number.isFinite(value)
    ? value.toLocaleString(intlLocale(locale), { minimumFractionDigits: digits, maximumFractionDigits: digits }) : '—';
  const equipped = slotComparison(catalog.demoDraft, catalog, entry.current.id)?.rate(entry.current).value;
  const crit = entry.profile?.critDamageBonus;
  const projection = {
    transfer: t('After transfer', 'После переноса'),
    augment: t('After augmenting', 'После усиления'),
    headroom: t('Current limit', 'Текущий предел'),
    reroll: t('After rerolling', 'После перераспределения'),
  }[entry.projection.kind];
  const cells = [
    { gear: entry.current, caption: t('Equipped', 'Надето'), prv: equipped, gain: null, stats: factors(entry.now, 'reference', crit), tone: 'reference' },
    { gear: entry.piece.gear, caption: t('From backpack', 'Из рюкзака'), prv: entry.nowPrv, gain: entry.now?.gain, stats: factors(entry.now, 'value', crit), tone: 'now' },
    { gear: entry.projection.gear, caption: projection, prv: entry.forecastPrv, gain: entry.forecast?.gain, stats: factors(entry.forecast, 'value', crit), tone: 'forecast' },
  ];
  const elementIcon = catalog.elementIcons[context.element]?.icon;
  const stageLabels = { titan: t('Titan', 'Титан'), augmented: t('Augmented', 'Усиленное'), normal: t('Normal', 'Обычное') };

  return wrap(<div className={styles.board}>
    <div className={styles.context}>
      <h3>{t('Demo backpack', 'Деморюкзак')} · {fillText(t('{0} of {1} items', '{0} из {1} вещей'), [entries.length, demo.data.pieces.length])}</h3>
      <span>{elementIcon && <img src={elementIcon} alt="" />}{t('Build element', 'Стихия билда')}: {elementLabel(context.element, locale)}</span>
    </div>
    <div role="group" aria-label={t('Gear slot', 'Слот экипировки')} className={styles.slots}>
      {entries.map((item, i) => {
        const gear = item.piece.gear;
        const meta = catalog.gear.find(candidate => candidate.id === gear.id);
        return <button key={gear.id} aria-pressed={i === index} type="button" onClick={() => setIndex(i)}>
          <span>{meta && <img src={meta.icons[stage(gear)] || meta.icon} alt="" />}{localized(meta?.name, locale) ?? gear.id}</span>
        </button>;
      })}
    </div>
    <div className={styles.cells}>
      {cells.map(({ gear, caption, prv, gain, stats, tone }) => {
        if (!gear) return null;
        const meta = catalog.gear.find(candidate => candidate.id === gear.id);
        const gearStage = stage(gear);
        const name = localized(meta?.name, locale) ?? gear.id;
        return <article className={native.gearCell + ' ' + styles.cell} key={tone} data-tone={tone}>
          <p className={native.gearCaption + ' ' + styles.caption} data-tone={tone}>{caption}</p>
          <div className={native.gearHead + ' ' + styles.gear} title={name + ' +' + gear.enhancement}>
            {meta && <img className={native.gearIcon} src={meta.icons[gearStage] || meta.icon} alt="" />}
            <div className={native.gearName + ' ' + styles.identity}><b>{name}</b><span>+{gear.enhancement}</span></div>
          </div>
          <div className={styles.stage}><span>{stageLabels[gearStage]}</span><Stars value={gear.stars} /></div>
          <p className={styles.points}><b>{format(prv, 1)}</b> <abbr title={t('Personal gear score for this build', 'Личная оценка экипировки для этого билда')}>PRV</abbr></p>
          <dl className={styles.stats}>
            {[t('Final ATK', 'Итоговая АТК'), t('Crit rate', 'Шанс крита'), t('DMG bonus', 'Бонус урона')].map((label, i) =>
              <div key={i}><dt>{label}</dt><dd>{format(stats[i], i ? 2 : 0)}{i > 0 && stats[i] != null ? '%' : ''}</dd></div>,
            )}
          </dl>
          <div className={styles.gain}><span>{t('Damage', 'Урон')}</span>
            <strong data-sign={Math.sign(gain ?? 0)}>{tone === 'reference' ? t('Base', 'База') : gain == null ? '—' : (gain > 0 ? '+' : '') + format(gain * 100, 2) + '%'}</strong>
          </div>
        </article>;
      })}
    </div>
    <p className={styles.note}>{entry.projection.kind === 'headroom'
      ? t('The forecast uses this mature item’s actual stats.', 'Прогноз показывает фактические параметры зрелой вещи.')
      : fillText(t('Forecast target: {0}% of the upgradable stats’ ceiling, not a damage increase.', 'Для прогноза взята цель: {0}% от предела усиливаемых статов, не прибавка к урону.'), [DEFAULT_TITAN_TARGET])}</p>
  </div>);
}
