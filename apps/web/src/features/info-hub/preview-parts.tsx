"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { Button, LoadingState } from "@tof-hub/ui";
import { gameAsset } from "@tof-hub/game-assets";
import { useI18n } from "@/lib/i18n";
import { localeText } from "@/lib/i18n/text";
import styles from "./showcase-previews.module.css";
import { usePreparedChoice, type ChoiceEpoch } from "./prepare-preview";

export type Mode = "gacha" | "mmo";
export type Identity = { id: string; name?: string; name_en?: string; name_ru?: string };
export const itemName = (item: Identity) => item.name || item.name_en || item.id;
export function href(id: string, params: Record<string, string> = {}) {
  const query = new URLSearchParams(params).toString();
  return `/info/${id}/${query ? `?${query}` : ""}`;
}
export function Arrow() {
  return (
    <svg
      width="17"
      height="17"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 12h16m-6-6 6 6-6 6" />
    </svg>
  );
}
export function Pic({
  src,
  alt = "",
  className,
  ...props
}: {
  src?: string | null;
  alt?: string;
  className?: string;
  title?: string;
}) {
  return src ? (
    <img
      src={src.startsWith("/datamine/shared/assets/") ? src : gameAsset(src)}
      alt={alt}
      className={className}
      decoding="async"
      {...props}
    />
  ) : null;
}
export function Choice<Value extends string | number>({
  value,
  options,
  onChange,
  onIntent,
  label,
  className = "",
}: {
  value: Value;
  options: readonly (readonly [Value, ReactNode])[];
  onChange: (value: Value) => void;
  onIntent?: (value: Value) => void;
  label: string;
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={`${styles.choices} ${className}`}>
      {options.map(([id, text]) => (
        <button type="button" key={id} aria-pressed={id === value} onClick={() => onChange(id)} onPointerEnter={onIntent ? () => onIntent(id) : undefined} onFocus={onIntent ? () => onIntent(id) : undefined}>
          {text}
        </button>
      ))}
    </div>
  );
}
export function ModeChoice({ value, onChange, prepare, choiceEpoch }: { value: Mode; onChange: (value: Mode) => void; prepare?: (mode: Mode) => Promise<void>; choiceEpoch?: ChoiceEpoch }) {
  const { locale } = useI18n();
  const t = localeText(locale);
  const selection = usePreparedChoice<Mode>(onChange, prepare, locale, choiceEpoch);
  return (
    <Choice<Mode>
      value={value}
      onChange={selection.choose}
      onIntent={prepare ? selection.preload : undefined}
      label={t("Game mode", "Режим игры")}
      options={[
        ["gacha", "Gacha"],
        ["mmo", "MMO"],
      ]}
    />
  );
}
export function Picker<T extends { id: string }>({
  records,
  selected,
  onChange,
  label,
  name,
  image,
  prepare,
  choiceEpoch,
}: {
  records: readonly T[];
  selected?: string;
  onChange: (id: string) => void;
  label: string;
  name: (item: T) => string;
  image: (item: T) => string | null | undefined;
  prepare?: (item: T) => Promise<void>;
  choiceEpoch?: ChoiceEpoch;
}) {
  const { locale } = useI18n();
  const selection = usePreparedChoice<T>(row => onChange(row.id), prepare, locale + "|" + records.map(row => row.id).join(","), choiceEpoch);
  return (
    <div role="group" aria-label={label} className={styles.picker}>
      {records.map((row) => (
        <button
          type="button"
          key={row.id}
          aria-pressed={row.id === selected}
          onClick={() => selection.choose(row)}
          onPointerEnter={prepare ? () => selection.preload(row) : undefined}
          onFocus={prepare ? () => selection.preload(row) : undefined}
          title={name(row)}
        >
          <span className={styles.thumb}>
            <Pic src={image(row)} />
          </span>
          <span>{name(row)}</span>
        </button>
      ))}
    </div>
  );
}
export function InfoPanel({
  id,
  title,
  description,
  controls,
  href: open,
  catalog,
  action,
  count,
  note,
  children,
}: {
  id: string;
  title: string;
  description: string;
  controls?: ReactNode;
  href: string;
  catalog?: string;
  action: string;
  count?: number;
  note?: ReactNode;
  children: ReactNode;
}) {
  const { locale } = useI18n();
  const t = localeText(locale);
  return (
    <article className={styles.panel} data-hub-card={id}>
      <header className={styles.intro}>
        <div>
          <h2>{title}</h2>
          <p>{description}</p>
        </div>
        {controls}
      </header>
      <div className={styles.previewBody}>{children}</div>
      <footer className={styles.foot}>
        {note ?? (
          <Link prefetch={false} href={catalog ?? href(id)} className={styles.catalog}>
            {t("Full catalog", "Весь каталог")}
            {typeof count === "number" ? ` · ${count.toLocaleString(locale)}` : ""}
            <Arrow />
          </Link>
        )}
        <Link className={styles.gold} prefetch={false} href={open}>
          {action}
          <Arrow />
        </Link>
      </footer>
    </article>
  );
}
export function Pending({ loading, retry }: { loading: boolean; retry: () => void }) {
  const { locale } = useI18n();
  const t = localeText(locale);
  return (
    <div className={styles.pending}>
      {loading ? (
        <LoadingState message={t("Loading details…", "Загрузка данных…")} />
      ) : (
        <div role="status">
          <p>{t("Data unavailable.", "Данные недоступны.")}</p>
          <Button onClick={retry}>{t("Retry", "Повторить")}</Button>
        </div>
      )}
    </div>
  );
}
export function SmallBadge({
  value,
  icon,
  label,
}: {
  value?: string | null;
  icon?: string | null;
  label?: string;
}) {
  return value ? (
    <span className={styles.badge} data-tone={value.toLowerCase()}>
      <Pic src={icon} />
      {label ?? value}
    </span>
  ) : null;
}
