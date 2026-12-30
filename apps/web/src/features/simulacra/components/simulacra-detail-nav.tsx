'use client';

import React from 'react';
import { gameAsset } from '@tof-hub/game-assets';
import styles from '../simulacra.module.css';
import type { SimulacraDatasetItemRaw } from '@tof-hub/contracts';
import type { Locale } from '@tof-hub/i18n';
import type { SimulacraStrings } from '../types';
import { DetailNavigation } from '../../info-sections/common/detail-navigation';

interface SimulacraDetailNavProps {
  character: SimulacraDatasetItemRaw;
  roster: SimulacraDatasetItemRaw[];
  locale: Locale;
  strings: SimulacraStrings;
  onBack: () => void;
  onSelectCharacter: (id: string) => void;
}

export const SimulacraDetailNav: React.FC<SimulacraDetailNavProps> = ({
  character,
  roster,
  locale,
  strings,
  onBack,
  onSelectCharacter,
}) => {
  const name = (item: SimulacraDatasetItemRaw) =>
    locale === 'ru' ? item.name_ru || item.name || item.name_en || item.id : item.name_en || item.name || item.id;
  return (
    <DetailNavigation
      currentId={character.id}
      items={roster}
      getItemName={name}
      renderPreview={(item) => {
        const weapon = locale === 'ru' ? item.weapon_name_ru || item.weapon_name_en : item.weapon_name_en;
        return (
          <span className={styles.navPreview}>
            {item.icon && <img alt="" src={gameAsset(item.icon)} />}
            <span><strong>{name(item)}</strong>{weapon && <small>{weapon}</small>}</span>
          </span>
        );
      }}
      labels={{
        navigation: 'Character navigation header',
        pager: 'Character roster pager',
        back: strings.backToGrid,
        previous: strings.prevCharacter,
        next: strings.nextCharacter,
      }}
      onBack={onBack}
      onSelect={onSelectCharacter}
      ids={{ back: 'sim-back-btn', previous: 'sim-prev-char-btn', next: 'sim-next-char-btn' }}
    />
  );
};

SimulacraDetailNav.displayName = 'SimulacraDetailNav';
