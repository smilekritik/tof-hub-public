'use client';
import { useState } from 'react';
import { localized } from '@tof-hub/i18n';
import Link from 'next/link';
import { useI18n } from '@/lib/i18n';
import { fillText, localeText } from '@/lib/i18n/text';
import { TitanDamageShareTable } from '@/features/titan-calculator/titan-damage-share-table';
import { TitanStatLabel } from '@/features/titan-calculator/titan-stat-label';
import { EXAMPLE_TITAN } from '@/features/titan-calculator/titan-example';
import { TITAN_STAT_KEYS, type TitanStat } from '@/features/titan-calculator/model';
import type { TitanPreviewData } from './titan-preview';
import { ToolPanel } from './panel';
import styles from './titan-showcase.module.css';

const referenceOrder: TitanStat[] = ['normal', 'discharge', 'dmgBoost', 'skill', 'weakPoint', 'dodge'];

export function TitanShowcase({ data }: { data: TitanPreviewData | null }) {
  const { locale } = useI18n(), t = localeText(locale);
  const [weak, setWeak] = useState(true);
  const scenario = data?.scenarios.find(s => s.weakPoint === weak);
  const keys = referenceOrder.filter(k => EXAMPLE_TITAN[k] || data?.scenarios.some(s => s.best[k]));
  const label = (k: TitanStat) => localized(data?.stats[k].name, locale) ?? k;
  const gain = scenario ? new Intl.NumberFormat(locale, { style: 'percent', signDisplay: 'exceptZero', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(scenario.gain) : '';
  function explain(result: TitanPreviewData['scenarios'][number]) {
    const change = (k: TitanStat) => result.best[k] - EXAMPLE_TITAN[k];
    const lost = -change('skill'), added = change('discharge');
    const changes = TITAN_STAT_KEYS.filter(k => change(k) !== 0);
    if (EXAMPLE_TITAN.weakPoint > 0 && change('weakPoint') === 0 && lost > 0 && lost === added && changes.length === 2) {
      return fillText(t(
        'Keep Weak Point at +{0}. Move {1} levels from Skill into Discharge.',
        'Сохраняем +{0} к уязвимым местам. Переносим {1} уровня навыка в разряд.',
      ), [EXAMPLE_TITAN.weakPoint, lost]);
    }
    if (EXAMPLE_TITAN.weakPoint > 0 && result.best.weakPoint === 0 && lost > 0) {
      return fillText(t(
        'Remove +{0} from Weak Point and reduce Skill by {1}. See the proposed levels in the table.',
        'Убираем +{0} уязвимых мест, снижаем навык на {1}. Новые уровни в таблице.',
      ), [EXAMPLE_TITAN.weakPoint, lost]);
    }
    return changes.length
      ? t('Level changes: ', 'Изменения уровней: ') + changes.map(k => label(k) + ' ' + (change(k) > 0 ? '+' : '') + change(k)).join(' · ')
      : t('The current combination is optimal for this example.', 'Текущая комбинация уже оптимальна для примера.');
  }
  return <ToolPanel className={styles.hero} id="titan" title={t('Titan Calculator', 'Калькулятор титанки')}
    description={t('Find the optimal Titan stats for your build from an in-game damage parse.', 'Подбери оптимальные редкие статы под свой билд по записи урона из игры.')}
    footer={<div className={styles.footer}><Link href="/tools/titan/" prefetch={false} className={styles.action}>{t('Optimize Titan', 'Подобрать титанку')}<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 12h16m-6-6 6 6-6 6"/></svg></Link></div>}>
    {scenario && data ? <div className={styles.lab}>
      <div className={styles.source}>
        <TitanDamageShareTable variant="preview" locale={locale} clean={data.clean} weapons={data.weapons.map(w => ({ ...w, name: localized(w.name, locale) }))}/>
        <div className={styles.advice} role="status">
          <h3>{t('What changes in this example', 'Что меняется в примере')}</h3>
          <div className={styles.adviceCopy}>{data.scenarios.map(result => <p key={String(result.weakPoint)} data-inactive={result !== scenario || undefined} aria-hidden={result !== scenario}>{explain(result)}</p>)}</div>
        </div>
      </div>
      <div className={styles.result}>
        <div className={styles.choices} role="group" aria-label={t('Combat settings', 'Условия боя')}>{[false, true].map(value => <button type="button" key={String(value)} aria-pressed={weak === value} onClick={() => setWeak(value)}>{value ? t('With Weak Point', 'С уязвимыми местами') : t('No Weak Point', 'Без уязвимых мест')}</button>)}</div>
        <div className={styles.gain} aria-live="polite"><strong>{gain}</strong><span>{t('damage vs. worn Titan', 'к урону с текущей титанкой')}</span></div>
        <div className={styles.compare}><table className={styles.table}>
          <colgroup><col/><col className={styles.wornColumn}/><col className={styles.bestColumn}/></colgroup>
          <thead><tr><th scope="col">{t('Rare stat', 'Редкий стат')}</th><th scope="col">{t('Worn', 'Сейчас')}</th><th scope="col">{t('Best', 'Подбор')}</th></tr></thead>
          <tbody>{keys.map(k => <tr key={k}>
            <th scope="row"><TitanStatLabel info={{ name: label(k), icon: data.stats[k].icon ?? undefined }}/></th>
            <td>{EXAMPLE_TITAN[k] ? '+' + EXAMPLE_TITAN[k] : '—'}</td>
            <td data-change={Math.sign(scenario.best[k] - EXAMPLE_TITAN[k])}>{scenario.best[k] ? '+' + scenario.best[k] : '—'}</td>
          </tr>)}</tbody>
        </table></div>
      </div>
    </div> : <p role="status">{t('Example unavailable.', 'Пример недоступен.')}</p>}
  </ToolPanel>;
}
