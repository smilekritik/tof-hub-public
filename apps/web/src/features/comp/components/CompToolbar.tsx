'use client';

import { PNG_WIDTHS, estimatedPngBytes } from '../export-canvas';
import { SegmentedGroup, SortListbox } from '@tof-hub/ui';
import { translateUiText, type Locale } from '@tof-hub/i18n';
import React from 'react';
import type { CompServer, SquadMode, SquadState } from '../types';
import styles from '../comp.module.css';
import { getCompStrings } from '../copy';
import { SavedTeams } from './SavedTeams';
import { CompPresetSelect } from './CompPresetSelect';
import { PillSwitcher } from '@/components/pill-switcher/pill-switcher';

interface CompToolbarProps {
  state: SquadState;
  locale: Locale;
  activePreset: string;
  onModeChange: (mode: SquadMode) => void;
  onServerChange: (server: CompServer) => void;
  onPresetSelect: (presetId: string) => void;
  onShare: () => void;
  onExportPng: (width: number) => void;
  onClear: () => void;
  onLoad: (state: SquadState) => void;
  notify: (message: string) => void;
  isExporting?: boolean;
}

export const CompToolbar: React.FC<CompToolbarProps> = ({
  state,
  locale,
  activePreset,
  onModeChange,
  onServerChange,
  onPresetSelect,
  onShare,
  onExportPng,
  onClear,
  onLoad,
  notify,
  isExporting = false,
}) => {
  const strings = getCompStrings(locale);
  const [width, setWidth] = React.useState<number>(PNG_WIDTHS[0]);
  const size = new Intl.NumberFormat(locale, { style: 'unit', unit: 'megabyte', maximumSignificantDigits: 2 });
  const resolutions = PNG_WIDTHS.map(pixels => {
    const weight = size.format(estimatedPngBytes(state, pixels) / 1_000_000);
    return { value: String(pixels), label: pixels + ' px · ≈' + weight, weight };
  });

  return (
    <aside className={styles.sidebar} aria-label={strings.toolbarAria}>
      <div className={styles.toolbar}>
        <div className={styles.serverSwitchWrap}>
          <PillSwitcher
            mode={state.server === 'mmo' ? 'mmo' : 'standard'}
            onChange={(next) => onServerChange(next === 'mmo' ? 'mmo' : 'standard')}
            label={strings.serverLabel}
            originalLabel={strings.serverStandard}
            mmoLabel={strings.serverMmo}
            ariaLabel={strings.serverAria}
          />
        </div>

        <div className={styles.toolbarGroup}>
          {/* 4p / 8p Mode Toggle */}
          <SegmentedGroup className={styles.modeSwitch} role="group" aria-label={strings.modeAria}>
            <button
              type="button"
              className={`${styles.modeBtn} ${state.mode === 4 ? styles.modeBtnActive : ''}`}
              onClick={() => onModeChange(4)}
              aria-pressed={state.mode === 4}
            >
              {strings.mode4}
            </button>
            <button
              type="button"
              className={`${styles.modeBtn} ${state.mode === 8 ? styles.modeBtnActive : ''}`}
              onClick={() => onModeChange(8)}
              aria-pressed={state.mode === 8}
            >
              {strings.mode8}
            </button>
          </SegmentedGroup>

          <CompPresetSelect
            id="comp-preset-select"
            mode={state.mode}
            server={state.server ?? 'standard'}
            locale={locale}
            activePreset={activePreset}
            onPresetSelect={onPresetSelect}
          />
        </div>

        <div className={styles.actions}>
          {/* Share Button */}
          <button
            type="button"
            className={`${styles.sideBtn} ${styles.sideBtnAccent}`}
            onClick={onShare}
            aria-label={strings.shareAria}
          >
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
              <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
            </svg>
            <span>{strings.shareLabel}</span>
          </button>

          <div className={styles.pngPanel}>
            <SortListbox
              presentation="field"
              className={styles.pngQuality}
              name="png-width"
              label=""
              ariaLabel={translateUiText("Resolution", locale) + " · PNG"}
              value={String(width)}
              options={resolutions}
              disabled={isExporting}
              onChange={value => setWidth(Number(value))}
              renderOption={({value}) => (
                <span className={styles.pngOption}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <rect x="3" y="4" width="18" height="16" rx="3" />
                    <circle cx="8.5" cy="9" r="1.5" />
                    <path d="m4 18 5-5 3 3 5-6 4 5" />
                  </svg>
                  <b>{value} px</b>
                  {value === String(PNG_WIDTHS[0]) && <small>{translateUiText("Max", locale)}</small>}
                  <span>≈{resolutions.find(option => option.value === value)?.weight}</span>
                </span>
              )}
            />
            <button
              type="button"
              className={`${styles.sideBtn} ${styles.sideBtnPrimary}`}
              onClick={() => onExportPng(width)}
              disabled={isExporting}
              aria-busy={isExporting}
              aria-label={strings.exportAria}
            >
              <svg
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" />
              </svg>
              <span>{isExporting ? strings.exporting : strings.exportLabel}</span>
            </button>
          </div>

          {/* Clear Squad Button */}
          <button
            type="button"
            className={`${styles.sideBtn} ${styles.sideBtnDanger}`}
            onClick={onClear}
            aria-label={strings.clearAria}
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <polyline points="3 6 5 6 21 6" />
              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
            </svg>
            <span>{strings.clearLabel}</span>
          </button>
        </div>
      </div>
      <SavedTeams state={state} locale={locale} onLoad={onLoad} notify={notify} />
    </aside>
  );
};
