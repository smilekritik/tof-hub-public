'use client';

import { type Locale } from '@tof-hub/i18n';
import React from 'react';
import { CompPopover } from './CompPopover';
import { getCompStrings } from '../copy';
import { parseSlotNumber } from '../format';
import styles from '../comp.module.css';

interface CompRankPopoverProps {
  currentRank: number | string;
  anchorRect: DOMRect;
  locale: Locale;
  onSelectRank: (rank: number | string) => void;
  onClose: () => void;
}

const RANK_ACTIVE_CLASS = [
  '',
  '',
  '',
  styles.popBtnR3Active,
  styles.popBtnR4Active,
  styles.popBtnR5Active,
];

export const CompRankPopover: React.FC<CompRankPopoverProps> = ({
  currentRank,
  anchorRect,
  locale,
  onSelectRank,
  onClose,
}) => {
  const strings = getCompStrings(locale);
  const num = parseSlotNumber(currentRank);
  const canDecrease = num === null || num > 0;
  const canIncrease = num === null || num < 5;

  const ranks = [0, 1, 2, 3, 4, 5];
  const rankSub =
    num !== null ? `${strings.rankLabel} ${num}` : String(currentRank);

  return (
    <CompPopover anchorRect={anchorRect} width={310} ariaLabel={strings.rankSelectorAria} onClose={onClose}
      title={strings.relicAdvancement} subtitle={rankSub}>

      <div className={styles.popSection}>
        <span className={styles.popLabel}>{strings.rankRange}</span>
        <div className={styles.popRow}>
          <button
            type="button"
            className={styles.popStepper}
            disabled={!canDecrease}
            aria-label={strings.decreaseTitle}
            onClick={() => onSelectRank(num !== null ? Math.min(5, Math.max(0, num - 1)) : 0)}
          >
            &minus;
          </button>
          {ranks.map((rk) => {
            const isActive =
              num !== null
                ? rk === num
                : String(rk) === String(currentRank).trim() ||
                  `R${rk}`.toLowerCase() === String(currentRank).trim().toLowerCase();
            return (
              <button
                key={rk}
                aria-pressed={isActive}
                type="button"
                className={`${styles.popBtn} ${isActive ? `${styles.popBtnActive} ${RANK_ACTIVE_CLASS[rk] ?? ''}` : ''}`}
                onClick={() => onSelectRank(rk)}
              >
                R{rk}
              </button>
            );
          })}
          <button
            type="button"
            className={styles.popStepper}
            disabled={!canIncrease}
            aria-label={strings.increaseTitle}
            onClick={() => onSelectRank(num !== null ? Math.min(5, num + 1) : 5)}
          >
            +
          </button>
        </div>
      </div>
    </CompPopover>
  );
};
