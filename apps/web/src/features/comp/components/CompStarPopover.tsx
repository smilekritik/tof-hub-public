'use client';

import { translateUiText, type Locale } from '@tof-hub/i18n';
import React from 'react';
import { CompPopover } from './CompPopover';
import { getCompStrings } from '../copy';
import { formatStars, formatWeaponStars, isSynthesisLabel, parseSlotNumber } from '../format';
import styles from '../comp.module.css';

interface CompStarPopoverProps {
  children?: React.ReactNode;
  type: 'weapon' | 'matrix';
  currentStars: number | string;
  currentCount?: 2 | 4;
  /** The last supported advancement, including synthesis stages. */
  starLimit?: number;
  secondStarLimit?: number;
  /** Second chip state: when defined, both chips are edited (2+2). */
  secondStars?: number | string;
  chipNames?: [string, string];
  /** Matrix 2+2 mode active. */
  isSplit?: boolean;
  /** Chip this popover edits in single-chip mode. */
  chipIndex?: 0 | 1;
  anchorRect: DOMRect;
  locale: Locale;
  server?: 'standard' | 'mmo';
  onSelectStars: (stars: number | string, chipIdx: 0 | 1) => void;
  onSelectCount?: (count: 2 | 4) => void;
  onSelectSplit?: () => void;
  onPickChip?: (chipIdx: 0 | 1) => void;
  onRemoveSecondary?: () => void;
  onClose: () => void;
}

export const CompStarPopover: React.FC<CompStarPopoverProps> = ({
  type,
  currentStars,
  currentCount = 4,
  starLimit,
  secondStarLimit,
  secondStars,
  chipNames,
  isSplit = false,
  chipIndex = 0,
  anchorRect,
  locale,
  server = 'standard',
  children,
  onSelectStars,
  onSelectCount,
  onSelectSplit,
  onPickChip,
  onRemoveSecondary,
  onClose,
}) => {
  const strings = getCompStrings(locale);
  const isMmoWeapon = type === 'weapon' && server === 'mmo';
  const maxStars = starLimit ?? (type === 'weapon' ? (isMmoWeapon ? 15 : 6) : 3);
  const popoverWidth = isMmoWeapon
    ? (typeof window === 'undefined' ? 440 : Math.min(440, Math.max(0, window.innerWidth - 20)))
    : 380;
  const hasTwoChips = secondStars !== undefined;

  const renderChipSection = (
    chipIdx: 0 | 1,
    label: string,
    pickLabel: string,
    stars: number | string
  ) => {
    const maximum = chipIdx === 1 && hasTwoChips ? secondStarLimit ?? maxStars : maxStars;
    const synthesis = type === 'weapon' && !isMmoWeapon ? Math.max(0, maximum - 6) : 0;
    const num = parseSlotNumber(stars);
    const advancementLimit = maximum - synthesis;
    const advancement = num === null ? null : Math.min(num, advancementLimit);
    const stage = Math.max(0, (num ?? 0) - advancementLimit);
    const synthesisLabel = translateUiText('Synthesis', locale);
    const row = (name: string, current: number | null, limit: number, isSynthesis = false) => {
      const select = (level: number) => {
        // S0 clears synthesis without promoting a lower-rank weapon to A6.
        if (isSynthesis) onSelectStars(level === 0 ? advancement ?? 0 : advancementLimit + level, chipIdx);
        else if (level !== current) onSelectStars(level, chipIdx);
      };
      return (
        <div role="group" aria-label={name} className={`${styles.popRow} ${isMmoWeapon ? styles.popRowMmo : ''}`}>
          <button type="button" className={styles.popStepper} disabled={current === 0}
            aria-label={strings.decreaseTitle}
            onClick={() => select(current === null ? 0 : Math.min(limit, current - 1))}>
            &minus;
          </button>
          {Array.from({ length: limit + 1 }, (_, level) => (
            <button key={level} type="button" aria-pressed={current === level} data-synthesis={isSynthesis && level > 0 || undefined}
              className={`${styles.popBtn} ${styles.popBtnStar} ${current === level ? styles.popBtnStarActive : ''}`}
              onClick={() => select(level)}>
              {isSynthesis ? 'S' : '\u2605'}{level}
            </button>
          ))}
          <button type="button" className={styles.popStepper} disabled={current !== null && current >= limit}
            aria-label={strings.increaseTitle}
            onClick={() => select(current === null ? limit : current + 1)}>
            +
          </button>
        </div>
      );
    };

    return (
      <div className={styles.popSection}>
        <div className={styles.popHeaderRow}>
          <span className={styles.popLabel}>
            {label}
          </span>
          {hasTwoChips && onPickChip && (
            <button type="button" className={styles.popChipPick} onClick={() => onPickChip(chipIdx)}>
              {pickLabel}
            </button>
          )}
        </div>
        {row(label, advancement, advancementLimit)}
        {synthesis > 0 && (
          <>
            <span className={styles.popLabel}>{synthesisLabel}</span>
            {row(synthesisLabel, stage, synthesis, true)}
          </>
        )}
      </div>
    );
  };

  const isMatrix = type === 'matrix';
  const title = isMatrix
    ? isSplit
      ? translateUiText('2+2 Overlapping Matrix Sets', locale)
      : strings.matrixChipset
    : strings.starsWeapon;
  const describe = (value: number | string, limit?: number) => isMatrix
    ? formatStars(value, 3)
    : formatWeaponStars(value, isMmoWeapon ? 0 : (limit ?? 6) - 6);
  const rankLabel = (value: number | string, limit?: number) => {
    const label = describe(value, limit);
    return isSynthesisLabel(label) ? <span className={styles.synthesisText}>{label}</span> : label;
  };
  const subtitle = hasTwoChips
    ? <>{rankLabel(currentStars, starLimit)} / {rankLabel(secondStars, secondStarLimit)}</>
    : isMatrix
      ? `${isSplit ? 2 : currentCount}pc • ${formatStars(currentStars, maxStars)}`
      : rankLabel(currentStars, starLimit);

  const singleNum = parseSlotNumber(currentStars);
  const singleCanDecrease = singleNum === null || singleNum > 0;
  const singleCanIncrease = singleNum === null || singleNum < maxStars;

  return (
    <CompPopover anchorRect={anchorRect} width={popoverWidth} className={isMmoWeapon ? styles.popMmo : ''} onClose={onClose}
      ariaLabel={isMatrix ? strings.matrixSelectorAria : strings.starSelectorAria} title={title} subtitle={subtitle}>

      {isMatrix && onSelectCount && onSelectSplit && (
        <div className={styles.popSection}>
          <span className={styles.popLabel}>
            {isSplit ? strings.configurationLabel : strings.setPiecesLabel}
          </span>
          <div className={`${styles.popRow} ${isMmoWeapon ? styles.popRowMmo : ''}`}>
            <button
              type="button"
              aria-pressed={!isSplit && currentCount === 4}
              className={`${styles.popBtn} ${styles.popBtnMatrix} ${!isSplit && currentCount === 4 ? styles.popBtnMatrixActive : ''}`}
              onClick={() => onSelectCount(4)}
            >
              {strings.count4Label}
            </button>
            <button
              type="button"
              aria-pressed={!isSplit && currentCount === 2}
              className={`${styles.popBtn} ${styles.popBtnMatrix} ${!isSplit && currentCount === 2 ? styles.popBtnMatrixActive : ''}`}
              onClick={() => onSelectCount(2)}
            >
              {strings.count2Label}
            </button>
            <button
              type="button"
              aria-pressed={isSplit}
              className={`${styles.popBtn} ${styles.popBtnMatrix} ${isSplit ? styles.popBtnMatrixActive : ''}`}
              onClick={onSelectSplit}
            >
              {strings.splitLabel}
            </button>
          </div>
        </div>
      )}

      {hasTwoChips && chipNames ? (
        <>
          {renderChipSection(
            0,
            (isMatrix ? strings.chipFallback1 : strings.weaponFallback1) + " · " + chipNames[0],
            isMatrix ? strings.changeChip1 : strings.changeWeapon1,
            currentStars
          )}
          {renderChipSection(
            1,
            (isMatrix ? strings.chipFallback2 : strings.weaponFallback2) + " · " + chipNames[1],
            isMatrix ? strings.changeChip2 : strings.changeWeapon2,
            secondStars
          )}
          {!isMatrix && onRemoveSecondary && (
            <div className={styles.popSection}>
              <button type="button" className={`${styles.popBtn} ${styles.popRemove}`} onClick={onRemoveSecondary}>
                {strings.removeSecondary}
              </button>
            </div>
          )}
        </>
      ) : !isMmoWeapon ? (
        renderChipSection(chipIndex, strings.advancementLevel, '', currentStars)
      ) : (
        <div className={styles.popSection}>
          <div className={styles.popMmoAdvancementHeader}>
            <span className={styles.popLabel}>{strings.advancementLevel}</span>
            <div className={styles.popMmoStepControls}>
                <button
                  type="button"
                  className={styles.popStepper}
                  disabled={!singleCanDecrease}
                  aria-label={strings.decreaseTitle}
                  onClick={() => onSelectStars(singleNum !== null ? Math.max(0, singleNum - 1) : 0, chipIndex)}
                >
                  &minus;
                </button>
                <button
                  type="button"
                  className={styles.popStepper}
                  disabled={!singleCanIncrease}
                  aria-label={strings.increaseTitle}
                  onClick={() => onSelectStars(singleNum !== null ? Math.min(maxStars, singleNum + 1) : maxStars, chipIndex)}
                >
                  +
                </button>
            </div>
          </div>
          <div className={styles.popMmoStarGrid}>
            {Array.from({ length: maxStars + 1 }, (_, i) => i).map((st) => {
              const isActive = singleNum !== null ? singleNum === st : String(st) === String(currentStars).trim();
              return (
                <button
                  key={st}
                  type="button"
                  aria-pressed={isActive}
                  className={`${styles.popBtn} ${styles.popBtnStar} ${isActive ? styles.popBtnStarActive : ''}`}
                  onClick={() => onSelectStars(st, chipIndex)}
                >
                  ★{st}
                </button>
              );
            })}
          </div>
        </div>
      )}
      {children}
    </CompPopover>
  );
};
