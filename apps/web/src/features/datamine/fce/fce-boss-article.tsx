'use client';
import React, { useLayoutEffect, useRef } from 'react';
import { translateUiText } from '@tof-hub/i18n';
import { fillText, localeText } from '@/lib/i18n/text';
import { BossBaseStats, BossDefenses } from '../components/boss-defenses';
import type { FceBossItem, FceMechanicItem, FceMode, FceViewProps } from './fce-types';
import { renderFceMechanicText } from './fce-rich-text';
import styles from './fce.module.css';

export const FCE_CARD_WIDTH = 1920;
export const FCE_CARD_HEIGHT = 1080;

/** The native export article, shared with the hub without mounting its page controller. */
export function FceBossArticle({ activeBoss, currentLocale, mode, displayName, mechanicsList, bossArtSrc, statsVisible, statIcons, onOpenArt }: {
 activeBoss: FceBossItem; currentLocale: string; mode: FceMode; displayName: string;
 mechanicsList: FceMechanicItem[]; bossArtSrc: string; statsVisible: boolean;
 statIcons?: FceViewProps['statIcons']; onOpenArt: () => void;
}) {
 const copyRef = useRef<HTMLDivElement>(null);
 const visualRef = useRef<HTMLDivElement>(null);
  // Match the legacy card's content fitting: center shorter mechanics blocks
  // within the available copy area and shrink overflowing blocks/names.
  useLayoutEffect(() => {
    const copyElement = copyRef.current;
    const visualElement = visualRef.current;
    if (!activeBoss || !copyElement || !visualElement) return;

    const baseTop = activeBoss.copy_y ?? 220;
    const copyScale = activeBoss.copy_scale ?? 1;
    copyElement.style.setProperty('--fce-copy-scale', String(copyScale));
    const naturalHeight = copyElement.scrollHeight;
    const availableHeight = FCE_CARD_HEIGHT - baseTop;
    const centeredOffset = Math.max(0, (availableHeight - naturalHeight * copyScale) / 2);
    const centeredTop = baseTop + Math.min(42, centeredOffset);
    const overflowTop = Math.max(18, 916 - naturalHeight);
    const copyTop = naturalHeight > 696 ? overflowTop : centeredTop;

    copyElement.style.setProperty('--fce-copy-y', `${copyTop}px`);
    const finalAvailableHeight = FCE_CARD_HEIGHT - copyTop;
    const scaledHeight = copyElement.scrollHeight * copyScale;
    if (scaledHeight > finalAvailableHeight) {
      const fittedScale = Math.max(0.84, finalAvailableHeight / copyElement.scrollHeight);
      copyElement.style.setProperty('--fce-copy-scale', fittedScale.toFixed(4));
    }

    visualElement.style.setProperty('--fce-name-scale', String(activeBoss.name_scale ?? 1));
    const nameElement = visualElement.querySelector<HTMLElement>(`.${styles.cardNameText}`);
    const nameWidth = activeBoss.name_width ?? 620;
    if (nameElement && nameElement.scrollWidth > nameWidth) {
      const baseScale = activeBoss.name_scale ?? 1;
      const fittedScale = baseScale * nameWidth / nameElement.scrollWidth;
      visualElement.style.setProperty('--fce-name-scale', fittedScale.toFixed(4));
    }
  }, [activeBoss, displayName, mechanicsList, currentLocale]);

 return (<article className={`${styles.card} ${mode === 'mmo' ? styles.cardMmo : ''}`} aria-label={fillText(localeText(currentLocale)('{0} Guide'), [displayName])}>
                <div className={styles.cardSky} />
                <div className={styles.cardFog} />
                <div className={styles.cardWash} />
                <div className={styles.cardSignature}>@kritik</div>
                {activeBoss.forecast && <div className={styles.forecastBadge}>
                  {translateUiText('Forecast', currentLocale)} · {activeBoss.forecast === 'translated' ? localeText(currentLocale)('English translation by DeepL', 'Перевод на английский от DeepL') : 'CN'}
                </div>}
                {statsVisible && activeBoss.last_phase && mode !== 'mmo' && <BossDefenses
                  className={styles.cardDefenses}
                  style={{'--fce-copy-width': `${activeBoss.copy_width ?? 1300}px`} as React.CSSProperties}
                  label={displayName}
                  phase={activeBoss.last_phase.phase}
                  hpIcon={statIcons?.hp}
                  critIcon={statIcons?.crit}
                  data={{resistPct: activeBoss.last_phase.derived.resistPct, finalCritDefPct: activeBoss.last_phase.derived.finalCritDefPct, maxHealth: activeBoss.last_phase.fields.MaxHealth ?? null}}
                />}

                {statsVisible && mode === 'mmo' && activeBoss.mmo_last_phase && <BossBaseStats
                  className={styles.cardDefenses}
                  style={{'--fce-copy-width': `${activeBoss.copy_width ?? 1300}px`} as React.CSSProperties}
                  label={displayName}
                  data={activeBoss.mmo_last_phase}
                  hpIcon={statIcons?.hp}
                  critIcon={statIcons?.crit}
                />}

                {/* Left Mechanics Copy */}
                <div
                  className={styles.cardCopy}
                  ref={copyRef}
                  style={
                    {
                      '--fce-copy-y': `${activeBoss.copy_y ?? 220}px`,
                      '--fce-copy-width': `${activeBoss.copy_width ?? 1300}px`,
                      '--fce-copy-scale': String(activeBoss.copy_scale ?? 1),
                    } as React.CSSProperties
                  }
                >
                  {mechanicsList.map((mech) => (
                    <div key={mech.index} className={styles.cardLine}>
                      <p className={styles.cardText}>
                        <span className={styles.cardIndex}>{mech.index}.</span>
                        <span>{renderFceMechanicText(mech.html || mech.text)}</span>
                      </p>
                    </div>
                  ))}
                </div>

                {/* Right Visual Art & Title */}
                <div
                  className={styles.cardVisual}
                  ref={visualRef}
                  style={
                    {
                      '--fce-art-scale': String(activeBoss.art_scale ?? 1.08),
                      '--fce-art-x': `${activeBoss.art_x ?? -96}px`,
                      '--fce-art-y': `${activeBoss.art_y ?? 0}px`,
                      '--fce-name-right': `${activeBoss.name_right ?? 0}px`,
                      '--fce-name-y': `${activeBoss.name_y ?? 38}px`,
                      '--fce-name-width': `${activeBoss.name_width ?? 620}px`,
                      '--fce-name-scale': String(activeBoss.name_scale ?? 1),
                      '--fce-name-color': activeBoss.name_color || '#72d4ca',
                    } as React.CSSProperties
                  }
                >
                  {bossArtSrc && (
                    <button
                      type="button"
                      className={styles.cardArtButton}
                      aria-label={localeText(currentLocale)('Open boss artwork', 'Открыть иллюстрацию босса')}
                      onClick={() => onOpenArt()}
                    >
                      <img
                        key={activeBoss.slug}
                        className={styles.cardArt}
                        src={bossArtSrc}
                        alt={displayName}
                        style={{
                          objectPosition: activeBoss.art_object_position || 'center center',
                        }}
                        onError={(e) => {
                          (e.currentTarget as HTMLElement).style.display = 'none';
                        }}
                      />
                    </button>
                  )}
                  <div className={styles.cardName}>
                    <span className={styles.cardNameWrapper}>
                      {mode === 'mmo' && activeBoss.ladder_level != null && (
                        <span className={styles.cardLevelBadge}>
                          <span className={styles.cardLevelBadgeText}>
                            {translateUiText('Lv.', currentLocale).toLocaleUpperCase()} {activeBoss.ladder_level}
                          </span>
                        </span>
                      )}
                      <span className={styles.cardNameText}>{displayName}</span>
                    </span>
                  </div>


                </div>
              </article>);
}
