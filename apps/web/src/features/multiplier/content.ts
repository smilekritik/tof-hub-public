import type { BuffCatalog, BuffRule } from "@tof-hub/game-domain";
import { attackPercentContributions } from "../build/matrix-attack";
import { consumableDescription } from "../build/presentation";
import { titanRareEffect } from "../build/titan-effects";
import { TITAN_STATS } from "../titan-calculator/model";
import type { BuildCatalog, CatalogItem } from "../build/types";
import type { Player } from "./model";
import type { CustomBuff, CustomIndex } from "./custom-buffs";

export type ContentSelection = {
  custom?: Partial<Record<CustomIndex, CustomBuff>>;
  oow?: Record<number, string>;
  support?: string[];
  mentor?: boolean;
  mentorGift?: boolean;
  otherSerum?: typeof otherSerums[number] | "void";
  consumables?: Record<string, string>;
  autoFood?: boolean;
};

export type OtherEncounter = {
  mode?: "bygone" | "fce";
  wave?: number;
  weak?: boolean;
  weakElement?: string;
  crew?: number;
};

export const otherSerums = ["world", "bygone", "sequential", "fce"] as const;

export function encounterSerum(
  db: BuffCatalog, selection: ContentSelection | undefined, mode: "oow" | "raid" | OtherEncounter["mode"],
) {
  const gifts = db.content?.mentorGifts;
  if (mode === "raid") {
    // The raid preset uses the requested flat bonus. No separate raid item was found in the export.
    const reference = gifts?.world;
    const key = "encounter/gift/raid";
    const rule: BuffRule | undefined = reference && {
      key, group: key, stat: reference.stat, flatAmount: reference.flatAmount, pct: 0,
      skillIcon: reference.skillIcon, skillName: reference.skillName,
      en: "Raid preset. Adds ATK after percentage bonuses.",
      ru: "Пресет рейда. Прибавляется к атаке после процентных бонусов.",
    };
    return { rule, enabled: !!selection?.mentorGift };
  }
  if (mode) return { rule: gifts?.[mode], enabled: !!selection?.mentorGift || selection?.otherSerum === mode };
  // Older saves and links may contain Void. The calculator now uses the standard serum.
  const selected = selection?.otherSerum === "void" ? "world" : selection?.otherSerum;
  return { rule: gifts?.[selected ?? "world"], enabled: !!selected };
}

export function titanRule(cat: BuildCatalog, kind: "weakPoint" | "dmgBoost", level: number): BuffRule | undefined {
  if (!Number.isInteger(level) || level <= 0) return;
  const id = TITAN_STATS[kind];
  const item = cat.reference.titanRare.items.find(r => r.id === id);
  const effect = titanRareEffect(id, level, cat);
  if (!item || !effect) return;
  const key = "encounter/titan/" + kind;
  return {
    key, group: key, stat: "elemental", requiresWeakPoint: kind === "weakPoint",
    pct: Number((effect.value * 100).toFixed(6)),
    skillIcon: cat.statIcons[id]?.icon,
    skillName: { en: item.nameEn + " +" + level, ru: item.nameRu + " +" + level },
    en: kind === "dmgBoost" ? "Added to Build DMG%." : "Added to Build DMG% when the hit element matches an enemy weakness or a tank’s weapon.",
    ru: kind === "dmgBoost" ? "Складывается с уроном из Build." : "Складывается с уроном из Build, если стихия удара совпадает с уязвимостью врага или стихией оружия танка.",
  };
}

// In Other, a standalone weakness enables Titan without selecting a content preset.
export function weakPointElement(db: BuffCatalog, other: OtherEncounter) {
  const element = other.weakElement;
  return !other.mode && other.weak && element && db.content?.weaknesses?.bygone.elements?.includes(element)
    ? element : undefined;
}

export function encounterBonuses(db: BuffCatalog, other: OtherEncounter, allies: number) {
  const data = db.content?.weaknesses;
  if (!data || (other.mode !== "bygone" && other.mode !== "fce")) return [];
  const fce = other.mode === "fce";
  const weakness = data[other.mode];
  const stacks = fce ? data.waves[other.wave ?? 0] : 1;
  const rules: BuffRule[] = [];
  const element = other.weakElement;
  if (other.weak && stacks > 0 && (!element || weakness.elements?.includes(element))) {
    rules.push({ ...weakness, grantsWeakPoint: true, pct: weakness.pct * stacks,
      elements: element ? [element] : weakness.elements });
  }
  // Assume the rest of the current roster is in the same crew unless overridden.
  const count = Number.isInteger(other.crew) ? Math.min(other.crew!, allies) : allies;
  if (fce && count > 0) rules.push({ ...data.guild, pct: data.guild.pct * count });
  return rules;
}

export function contentModeLabel(rule: BuffRule, bygone: string) {
  const key = rule.key;
  if (key.startsWith("encounter/oow/") || key === "encounter/gift/oow") return "OoW";
  if (key === "encounter/guild" || key === "encounter/fce" || key === "encounter/gift/fce") return "FCE";
  if (key === "encounter/bygone" || key.endsWith("/bygone")) return bygone;
}

export function buffPool(db: BuffCatalog) {
  // The damage calculator offers boosts, not shield breaking at a damage penalty.
  return db.content?.drops.filter(({ rule }) => rule.pct > 0) ?? [];
}

export function selectedDrops(player: Player, db: BuffCatalog, defaultCrit: boolean) {
  return buffPool(db).filter(({ slot, rule }) => {
    if (rule.team) return player.content?.support?.includes(rule.key);
    const choice = player.content?.oow?.[slot];
    return choice === undefined ? defaultCrit && rule.stat === "critRate" : choice === rule.key;
  });
}

export function availableDrops(db: BuffCatalog, selected: ReturnType<typeof selectedDrops>) {
  return buffPool(db).filter(({ slot, rule }) =>
    !selected.some(current => rule.team
      ? current.rule.key === rule.key
      : !current.rule.team && current.slot === slot)
  );
}

// Only Build groups with an outgoing ATK modifier are editable. Gear enhancement
// stays in the imported numeric profile, shatter and aggro don't modify a hit.
export function consumableRules(group: string, item: CatalogItem, cat: BuildCatalog) {
  const key = "encounter/" + group + "/" + item.id;
  const base = {
    skillName: item.name,
    skillIcon: item.icon,
    key,
    group: key,
    en: consumableDescription(item, "en"),
    ru: consumableDescription(item, "ru"),
  };
  const native = cat.reference.titanGrowth.universalAttackElements;
  const result: BuffRule[] = [];
  for (const bonus of attackPercentContributions(item.attackPercentBonuses, 0, cat)) {
    if (bonus.conditional) continue;
    result.push({
      ...base,
      stat: "atk",
      links: item.combat?.links.atk,
      elements: bonus.elements.filter((e) => native.includes(e)),
      pct: Number((bonus.value * 100).toFixed(6)),
    });
  }
  for (const bonus of item.flatAttackBonuses ?? []) {
    if (bonus.value > 0)
      result.push({
        ...base,
        stat: "postAtk",
        links: item.combat?.links.postAtk,
        pct: 0,
        flatAmount: bonus.value,
        elements: bonus.elements === "all" ? native : bonus.elements,
      });
  }
  if (item.combat?.finalPct) {
    result.push({ ...base, stat: "final", pct: item.combat.finalPct, links: item.combat.links.final });
  }
  return result;
}

export function selectedConsumables(p: Player, cat: BuildCatalog) {
  if (!p.content?.consumables) return [];
  return cat.consumables.flatMap((group) => {
    const id = p.content?.consumables?.[group.id];
    const item = id && group.items.find((item) => item.id === id);
    return item ? consumableRules(group.id, item, cat) : [];
  });
}
