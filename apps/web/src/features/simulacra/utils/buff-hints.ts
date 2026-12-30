import { createContext, useMemo } from "react";
import type { BuffStat } from "@tof-hub/game-domain";
import type { Locale } from "@tof-hub/i18n";
import { gameAsset } from "@tof-hub/game-assets";
import { ELEMENT_FILTER_OPTIONS } from "../constants";
import buffIndex from "../../../../public/game-data/runtime/simulacra-buffs.json";
import { attributeLabel, buffAttributeRows, buffElementScope, categoryLabel } from "../../datamine/multype/multype-labels";
import { multiplierStatLabels } from "../../multiplier/stat-labels";
import { escapeHtml } from "./format-rich-text";

// Keep the attribute as well as the module: two "taken" rules can stack independently.
type HintStat = BuffStat | "incomingDamage" | "defense";
type Columns = Partial<Record<HintStat, string[]>>;
type Effect = Record<string, Columns>;
type Positions = Partial<Record<"en" | "ru" | "shared", ({module: string; columns: Columns} | null)[]>>;
type SourceHints = Record<number, Effect> & { repeats?: Record<number, number>; positions?: Record<number, Positions> };
type BuffIndex = Record<string, SourceHints>;
type Annotate = (html: string, key: string) => string;
const unchanged: Annotate = html => html;
export const BuffHintsContext = createContext<Annotate>(unchanged);

export function buffColumnLabels(locale: Locale) {
  const labels = multiplierStatLabels(locale);
  return (module: string, columns: Columns, icons?: Map<string, string>) => {
    const names: string[] = [];
    for (const [stat, attributes] of Object.entries(columns) as [HintStat, string[]][]) {
      for (const row of buffAttributeRows([[module, attributes]])) {
        const key = row.attributes[0];
        if (stat === "incomingDamage" || stat === "defense") {
          names.push(...row.attributes.map(attribute => attributeLabel(module, attribute, locale)));
          continue;
        }
        if (row.family.startsWith("element:")) {
          const scope = buffElementScope(row.attributes, locale);
          const singleDebuff = stat === "taken" && row.attributes.length === 1
            ? attributeLabel(module, key, locale) : undefined;
          for (const element of scope) {
            const path = ELEMENT_FILTER_OPTIONS.find(option => option.id === element.id)?.iconPath;
            if (path) icons?.set(singleDebuff?.split(" · ")[0] ?? element.label, gameAsset(path));
          }
          names.push(singleDebuff ?? [labels[stat], scope.map(el => el.label).join(", ")].filter(Boolean).join(" · "));
          continue;
        }
        const label = attributeLabel(module, key, locale);
        if (stat === "common" || stat === "critRate" || stat === "critIgnore" || stat === "critShred") {
          names.push(labels[stat]);
        } else if (label === key || stat === "enemyAtk") {
          names.push(labels[stat] + " (" + key + ")");
        } else {
          names.push(label);
        }
      }
    }
    return names.join(" · ");
  };
}

export function makeBuffHints(index: BuffIndex, locale: Locale): Annotate {
  const columnLabels = buffColumnLabels(locale);
  // Only process numeric tokens emitted by the rich-text formatters. Dimmed
  // matrix ranks, skill coefficients without a percent and links stay intact.
  const token = /<span class="sim-num-hl(?: sim-matrix-num sim-matrix-num--lit)?">[+−-]?(\d+(?:[.,]\d+)?)\s*%<\/span>/g;
  const value = (text: string) => Number(text.replace(",", "."));
  return (html, key) => {
    const source = index[key.toLowerCase()];
    if (!source) return html;
    const counts = new Map<number, number>();
    for (const match of html.matchAll(token)) {
      const pct = value(match[1]);
      counts.set(pct, (counts.get(pct) ?? 0) + 1);
    }
    const seen = new Map<number, number>();
    return html.replace(token, (span, text) => {
      const pct = value(text);
      if (!source[pct]) return span;
      const count = counts.get(pct);
      const plan = source.positions?.[pct];
      let effects = source[pct];
      if (plan) {
        const order = plan.shared ?? (locale === "en" || locale === "ru" ? plan[locale] : undefined);
        if (!order || order.length !== count) return span;
        const position = seen.get(pct) ?? 0;
        seen.set(pct, position + 1);
        const match = order[position];
        if (!match) return span;
        effects = { [match.module]: match.columns };
      } else if (count !== 1 && count !== source.repeats?.[pct]) return span;
      const icons = new Map<string, string>();
      const hint = Object.entries(effects).map(([module, columns]) =>
        categoryLabel(module, locale) + " → " + columnLabels(module, columns, icons)
      ).join("\n");
      const iconData = icons.size ? `data-hint-icons="${escapeHtml(JSON.stringify(Object.fromEntries(icons)))}" ` : "";
      return span.replace("<span ", () => `<span tabindex="0" data-hint-layout="pairs" data-hint="${escapeHtml(hint)}" ${iconData}`);
    });
  };
}

export function useBuffHints(locale: Locale, enabled: boolean) {
  return useMemo(() => enabled ? makeBuffHints(buffIndex.hints, locale) : unchanged, [enabled, locale]);
}
