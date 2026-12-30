'use client';

import { useMemo, useState, type ReactNode } from 'react';
import { gameAsset } from '@tof-hub/game-assets';
import { getPlayerRoleLabel, type BuffCatalog } from '@tof-hub/game-domain';
import { localized } from '@tof-hub/i18n';
import { elementLabel } from '@/features/build/presentation';
import type { BuildCatalog } from '@/features/build/types';
import { activeRoleResonance } from '@/features/build/weapon-resonances';
import { calculate, collect, partyResistance, presetLineup } from '@/features/multiplier/model';
import { useGameData } from '@/lib/game-data-client';
import { useI18n } from '@/lib/i18n';
import { localeText } from '@/lib/i18n/text';
import { previewCompPresets } from './comp-preview-catalog';
import panel from './panel.module.css';
import styles from './multiplier-preview.module.css';

const samples = previewCompPresets.filter(p => p.mode === 4);

function example(cat: BuildCatalog, db: BuffCatalog, preset: typeof samples[number]) {
  const { players, target } = presetLineup(preset, cat);
  const encounter = db.critPresets?.oow;
  const sources = players.flatMap(p => collect(p, cat, db, !!encounter && p.id === target));
  const result = calculate(sources, target, preset.name_en, {}, db, partyResistance, false, true,
    'general', { resistance: encounter?.resistance ?? 0 });
  return { players, result };
}

export function LiveMultiplierPreview({ fallback }: { fallback: (failed: boolean, retry: () => void) => ReactNode }) {
  const { locale } = useI18n();
  const t = localeText(locale);
  const catalog = useGameData<BuildCatalog>('build-page', { namespace: '' });
  const rules = useGameData<BuffCatalog>('multiplier', { namespace: '' });
  const [preset, select] = useState(samples[0]);
  const cat = catalog.data;
  const db = rules.data;
  const sample = useMemo(() => cat && db && example(cat, db, preset), [cat, db, preset]);
  if (!cat || !sample) return fallback(!!(catalog.error || rules.error), () => {
    if (!cat) void catalog.reload().catch(() => undefined);
    if (!db) void rules.reload().catch(() => undefined);
  });
  const { players, result } = sample;
  return <div className={styles.preview}>
    <div className={panel.switch + ' ' + styles.elements} role="group" aria-label={t('Example squads by element','Примеры состава по стихиям')}>
      {samples.map(p => <button key={p.id} type="button" aria-pressed={preset.id === p.id} onClick={() => select(p)}>
        <img src={gameAsset(cat.elementIcons[p.name_en].icon)} alt="" />
        {elementLabel(p.name_en, locale)}
      </button>)}
    </div>
    <ul className={styles.roster} aria-label={t('Example squad','Пример состава')}>
      {players.map(p => {
        const role = activeRoleResonance(p, cat);
        return <li key={p.id}>
          <strong>{role && <><img src={gameAsset(role.icon)} alt="" />{getPlayerRoleLabel(role.id, locale)}</>}</strong>
          {p.weapons.map((slot, i) => {
            const w = cat.weapons.find(item => item.id === slot.id);
            return <span key={i}>{w ? <>
              <img src={gameAsset(w.traitIcon || w.avatar || w.icon)} alt="" />
              {localized(w.name, locale)}
            </> : '—'}</span>;
          })}
        </li>;
      })}
    </ul>
    <dl className={styles.totals} aria-live="polite" aria-atomic="true">
      <div><dt>{t('Solo','Соло')}</dt><dd>×{result.solo.multiplier.toFixed(3)}</dd></div>
      <div><dt>{t('Team over solo','Вклад команды')}</dt><dd>×{result.team.toFixed(3)}</dd></div>
      <div><dt>{t('Result','Результат')}</dt><dd>×{result.multiplier.toFixed(3)}</dd></div>
    </dl>
  </div>;
}
