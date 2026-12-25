"use client";
import type { ReactNode } from "react";
import { IconLabel, HandbookTable, useHandbookText } from "../handbook/sections/handbook-ui";
import styles from "./reference-preview.module.css";

export function Tabs<T extends string>({
  value,
  choices,
  onChange,
  label,
  onIntent,
  pending,
}: {
  value: T;
  choices: readonly (readonly [T, string])[];
  onChange: (v: T) => void;
  label: string;
  onIntent?: (value: T) => void;
  pending?: T;
}) {
  return (
    <div className={styles.tabs} role="group" aria-label={label}>
      {choices.map(([id, text]) => (
        <button
          type="button"
          key={id}
          aria-pressed={id === value}
          aria-busy={pending === id || undefined}
          data-pending={pending === id || undefined}
          onPointerEnter={() => onIntent?.(id)}
          onFocus={() => onIntent?.(id)}
          onClick={() => onChange(id)}
        >
          {text}
        </button>
      ))}
    </div>
  );
}
export function Table({
  title,
  columns,
  rows,
}: {
  title?: string;
  columns: string[];
  rows: { key: string; cells: ReactNode[] }[];
}) {
  return (
    <div className={styles.table}>
      <HandbookTable
        stickyHeader={false}
        compact="dense"
        caption={title || columns[0]}
        heading={title ? <h4>{title}</h4> : undefined}
        columns={columns.map((label, index) => ({ label, align: index === 0 ? "start" : "end" }))}
        rows={rows}
      />
    </div>
  );
}
export function Status({ failed, reload }: { failed?: boolean; reload: () => void }) {
  const { t } = useHandbookText();
  return (
    <p role="status">
      {failed ? (
        <>
          {t("Data unavailable.", "Данные недоступны.")}{" "}
          <button type="button" onClick={reload}>
            {t("Retry", "Повторить")}
          </button>
        </>
      ) : (
        t("Loading…", "Загрузка…")
      )}
    </p>
  );
}
export function Named({
  name,
  icon,
  statType,
}: {
  name: string;
  icon?: string | null;
  statType?: string | null;
}) {
  return (
    <IconLabel
      label={name}
      icon={icon}
      statType={statType}
      tone={statType ? "stat" : "color"}
      size="sm"
    />
  );
}
export function Metric({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className={styles.metric}>
      <small>{name}</small>
      <strong>{children}</strong>
    </div>
  );
}
