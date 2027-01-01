import { damageColumn, type BuffCatalog, type BuffRule } from "@tof-hub/game-domain";
import { categoryLabel } from "../datamine/multype/multype-labels";
import type { BuildCatalog } from "../build/types";
import { multiplierStatLabels } from "./stat-labels";
import { localeText } from "@/lib/i18n/text";

export type CustomIndex = number;
export function visibleCustomSlots(custom?: Partial<Record<CustomIndex, CustomBuff>>) {
  const filled = Object.keys(custom ?? {}).map(Number).filter(n => Number.isSafeInteger(n) && n > 0 && custom?.[n]);
  const slots = new Set(filled);
  // Keep the first row compact. Once filled, another slot is always available.
  const goal = Math.max(2, filled.length + 1);
  for (let index = 1; slots.size < goal; index++) slots.add(index);
  return [...slots].sort((a, b) => a - b);
}

export const customCategories = {
  damage: ["final", "elemental", "taken", "elementTaken"],
  attack: ["atk", "common", "flatAtk", "postAtk"],
  crit: ["critRate", "critDamage", "critShred", "critIgnore"],
  resistance: ["ignore", "shred"],
} as const;
export type CustomStat = (typeof customCategories)[keyof typeof customCategories][number];
export type CustomBuff = { stat: CustomStat; value: number; module?: string };
export const customKey = (index: CustomIndex) => "encounter/custom/" + index;
export const isFlat = (stat: CustomStat) => stat === "flatAtk" || stat === "postAtk";

export function customStatName(stat: CustomStat, locale: string) {
  return stat === "elementTaken"
    ? localeText(locale)("Elemental damage taken by enemy", "Стихийный урон по цели")
    : multiplierStatLabels(locale)[stat];
}

export function customGroupName(module: string, locale: "en" | "ru") {
  return module === "ModuleExtraType_Wormhole" ? "Wormhole" : categoryLabel(module, locale);
}

// Only offer stacking groups the calculator actually resolves in this catalog.
// The module follows the hit element, including when switching teams or weapons.
const cache = new WeakMap<BuffCatalog, Map<CustomStat, Set<string>>>();
export function customGroups(db: BuffCatalog, cat: BuildCatalog) {
  const cached = cache.get(db);
  if (cached) return cached;
  const groups = new Map<CustomStat, Set<string>>();
  const elements = Object.keys(cat.elementIcons);
  for (const rule of [
    ...Object.values(db.rules).flat(),
    ...(db.content?.drops.map((d) => d.rule) ?? []),
    ...(db.content?.weaknesses ? [db.content.weaknesses.fce, db.content.weaknesses.bygone] : []),
  ]) {
    if (rule.stat !== "final" && rule.stat !== "elemental" && rule.stat !== "taken") continue;
    const stat = rule.stat === "taken" && rule.elements?.length ? "elementTaken" : rule.stat;
    const modules = groups.get(stat) ?? new Set<string>();
    for (const element of elements) {
      const module = damageColumn(rule, element)?.split("::")[0];
      if (module) modules.add(module);
    }
    groups.set(stat, modules);
  }
  cache.set(db, groups);
  return groups;
}

export function customRule(
  index: CustomIndex,
  buff: CustomBuff | undefined,
  cat: BuildCatalog,
  db: BuffCatalog,
): BuffRule | undefined {
  if (!buff || !Object.values(customCategories).flat().includes(buff.stat)) return;
  const { stat, value, module } = buff;
  if (!Number.isFinite(value) || value === 0 || Math.abs(value) > 1e9 || (isFlat(stat) && !Number.isInteger(value)))
    return;
  if (module !== undefined && !customGroups(db, cat).get(stat)?.has(module)) return;
  const key = customKey(index);
  function describe(locale: "en" | "ru") {
    const group = module ? customGroupName(module, locale) : undefined;
    return [customStatName(stat, locale), group].filter(Boolean).join(" · ");
  }
  return {
    key,
    group: key,
    skillName: { en: "Custom " + index, ru: "Кастом " + index },
    en: describe("en"),
    ru: describe("ru"),
    stat: stat === "elementTaken" ? "taken" : stat,
    elements: stat === "elementTaken" ? Object.keys(cat.elementIcons) : undefined,
    damageModule: module,
    pct: isFlat(stat) ? 0 : value,
    flatAmount: isFlat(stat) ? value : undefined,
  };
}
