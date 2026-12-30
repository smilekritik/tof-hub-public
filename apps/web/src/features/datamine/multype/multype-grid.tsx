import { CHART_WATERMARK_TEXT } from '../components/chart-branding';
import React from 'react';
import { usePinchSurface } from '../components/use-pinch-surface';
import type { MultypeMainGroup, MultypeSubColumn } from './multype-types';
import styles from './multype.module.css';

// At 100% a 14.5rem column occupies about 188px at the standard root size.
export const BASE_ZOOM = 0.81;

// Let long identifiers wrap at a word boundary without changing copied text.
export function wrapIdentifier(label: string) {
  return label.split(/(?<=[a-z0-9])(?=[A-Z])|(?<=_)/).map((part, index) => (
    <React.Fragment key={index}>{index > 0 && <wbr/>}{part}</React.Fragment>
  ));
}

export type MultypeGridGroup<T> = Pick<MultypeMainGroup, 'mainKey' | 'displayLabel' | 'accentLine' | 'accentWash'> & {
  subColumns: (Pick<MultypeSubColumn, 'subKey' | 'displayLabel' | 'surface'> & {values: T[]})[];
};

type Props<T> = {
  groups: MultypeGridGroup<T>[];
  columnLabel: string;
  renderSummary?: (values: T[]) => React.ReactNode;
  renderCell: (item: T, main: string, sub: string) => React.ReactNode;
  scale: number;
  onScaleChange: (scale: number) => void;
  handleMainHeaderPointerEnter?: (label: string, event: React.PointerEvent<HTMLDivElement>) => void;
  handleMainHeaderPointerMove?: React.PointerEventHandler<HTMLDivElement>;
  handleSubHeaderPointerEnter?: (label: string, event: React.PointerEvent<HTMLSpanElement>) => void;
  handleCellPointerLeave?: () => void;
};

export function MultypeGrid<T>({
  groups, columnLabel, renderCell, renderSummary, scale, onScaleChange,
  handleMainHeaderPointerEnter, handleMainHeaderPointerMove, handleSubHeaderPointerEnter, handleCellPointerLeave,
}: Props<T>) {
  const pinchRef = usePinchSurface(scale, onScaleChange, BASE_ZOOM);
  return (
    <>
      <div
        className={styles.tableInner}
        ref={pinchRef}
        style={{ zoom: BASE_ZOOM * scale }}
      >
        {groups.map((group) => (
          <div
            key={group.mainKey}
            className={styles.mainColumn}
            style={{ borderColor: group.accentLine }}
          >
            <div className={styles.stickyHeaders}>
              {/* Main Header */}
              <div
                className={styles.mainHeader}
                title={handleMainHeaderPointerEnter ? undefined : group.mainKey}
                style={{
                  backgroundColor: group.accentWash,
                  borderColor: group.accentLine,
                }}
                onPointerEnter={(e) =>
                  handleMainHeaderPointerEnter?.(
                    group.mainKey,
                    e
                  )
                }
                onPointerMove={handleMainHeaderPointerMove}
                onPointerLeave={handleCellPointerLeave}
              >
                <div
                  className={styles.mainHeaderTitle}
                  style={{ color: '#f5f0f8' }}
                >
                  {group.displayLabel}
                </div>
                <div className={styles.mainHeaderMeta}>
                  {group.subColumns.length} {columnLabel}
                </div>
              </div>

              {renderSummary && (
                <div className={styles.subGrid}>
                  {group.subColumns.map(sub => (
                    <div key={sub.subKey} className={styles.subSummary}>
                      {renderSummary(sub.values)}
                    </div>
                  ))}
                </div>
              )}
              <div className={styles.subGrid}>
                {group.subColumns.map(sub => (
                  <div
                    key={sub.subKey}
                    className={styles.subHeader}
                    style={{
                      backgroundColor: sub.surface.accentPanel,
                      borderColor: sub.surface.accentLine,
                      color: sub.surface.accentInk,
                    }}
                  >
                    <span
                      title={handleSubHeaderPointerEnter ? undefined : sub.subKey}
                      onPointerEnter={(e) => handleSubHeaderPointerEnter?.(sub.subKey, e)}
                      onPointerLeave={handleCellPointerLeave}
                    >
                      {wrapIdentifier(sub.displayLabel)}
                    </span>
                    <span className={styles.subHeaderCount}>
                      ({sub.values.length})
                    </span>
                  </div>

                ))}
              </div>
            </div>
            {/* Sub Columns Grid */}
            <div className={styles.subGrid}>
              {group.subColumns.map((sub) => (
                <div
                  key={sub.subKey}
                  className={styles.subColumn}
                  style={{
                    backgroundColor: sub.surface.accentSoft,
                    borderColor: sub.surface.accentLine,
                  }}
                >
                  {/* Values List */}
                  <div className={styles.valueList}>
                    {sub.values.map(val => renderCell(val, group.mainKey, sub.subKey))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className={styles.signature}>{CHART_WATERMARK_TEXT}</div>
    </>
  );
}
