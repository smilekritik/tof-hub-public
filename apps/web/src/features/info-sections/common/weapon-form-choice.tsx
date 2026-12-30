"use client";

import type { CSSProperties } from "react";
import type { Locale } from "@tof-hub/i18n";
import { getElementShortLabel } from "@tof-hub/game-domain";
import { gameAsset } from "@tof-hub/game-assets";
import { localeText } from "@/lib/i18n/text";
import { getDualElementIconPath } from "./element-icons";
import type { WeaponOptions } from "./weapon-options";
import styles from "./weapon-form-choice.module.css";

export function WeaponFormChoice({
  forms,
  value,
  title,
  locale,
  disabled,
  iconFor,
  onChange,
}: {
  forms: NonNullable<WeaponOptions["selectableElements"]>;
  value?: string;
  title: string;
  locale: Locale;
  disabled?: boolean;
  iconFor: (element: string) => string | undefined;
  onChange: (value: string) => void;
}) {
  const t = localeText(locale);
  const label = (elements: string[]) =>
    elements.map((el) => getElementShortLabel(el, locale)).join(" / ");
  const selected = forms.find((form) => form.id === value);
  const hint = t("Choose form", "Выбрать форму");
  return (
    <select
      className={styles.form}
      disabled={disabled}
      value={selected?.id ?? ""}
      aria-label={t("Weapon form", "Форма оружия") + " · " + title}
      data-hint={selected ? hint + " · " + label(selected.elements) : hint}
      onChange={(event) => onChange(event.target.value)}
    >
      <option value="" disabled hidden>
        {hint}
      </option>
      {forms.map(({ id, elements }) => {
        const dual = getDualElementIconPath(elements[0], elements[1]);
        const icon = dual ? gameAsset(dual) : iconFor(elements[0]);
        return (
          <option
            key={id}
            value={id}
            style={
              icon
                ? ({ "--form-icon": "url(" + JSON.stringify(icon) + ")" } as CSSProperties)
                : undefined
            }
          >
            {label(elements)}
          </option>
        );
      })}
    </select>
  );
}
