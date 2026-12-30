import { resolveCopyBonuses, type BuffCatalog, type BuffLine, type TeamProtectionRule } from "@tof-hub/game-domain";
import type { BuildCatalog } from "../build/types";
import { matrixOwner } from "./model";
import { reactionProvider } from "./reactions";
export type TeamRule = BuffLine["rule"] | TeamProtectionRule;
export function isProtection(rule: TeamRule) {
  return rule.stat === "enemyAtk" || rule.stat === "enemyDamage" || rule.stat === "incomingDamage";
}
export const sourceTypes = ["weapon", "matrix", "trait", "relic", "reaction"] as const;
export type SourceType = (typeof sourceTypes)[number];
type Entry = {
  kind: SourceType;
  source: string;
  rule: TeamRule;
  providers: BuildCatalog["weapons"];
  ranks: Map<number, TeamRule>;
};

// Only the presentation is shared. Keep each stat's rank curve and source links
// separate, and never combine different recipients, triggers or descriptions.
export function teamRows(entries: Entry[], rank: number) {
  type Effect = { rule: TeamRule; ranks: Entry["ranks"] };
  const rows = new Map<string, Entry & { effects: Effect[] }>();
  for (const entry of entries) {
    const rule = entry.ranks.get(rank) ?? entry.rule;
    const conditions = Object.entries(rule).filter(
      ([key]) => !["stat", "pct", "links", "bucket"].includes(key),
    );
    const enemy = ["taken", "critShred", "shred", "enemyAtk", "enemyDamage"].includes(rule.stat);
    const key = JSON.stringify([entry.source, enemy, conditions]);
    const row = rows.get(key) ?? { ...entry, rule, effects: [] };
    row.effects.push({ rule, ranks: entry.ranks });
    rows.set(key, row);
  }
  return [...rows.values()];
}

// Keep the same carrier and rank boundaries as collect(). Group ranks only
// within a single effect. Skill/discharge and distinct attributes stay separate.
export function teamCatalog(cat: BuildCatalog, db: BuffCatalog, oldest = false) {
  const weapons = cat.weapons.filter((w) => !w.id.endsWith("-mmo"));
  const entries = new Map<string, Entry>();
  function add(
    kind: SourceType,
    source: string,
    rule: TeamRule,
    providers: Entry["providers"],
    rank?: number,
  ) {
    const key = JSON.stringify([
      source,
      rule.group.replace(/(pc)[_/]\d+/, "$1"),
      rule.stat,
      // Distinct skills may replace each other in combat but both belong in the directory.
      kind === "weapon" && isProtection(rule) ? rule.key : undefined,
      rule.elements,
      rule.activation,
      rule.from,
      rule.teamStage,
      rule.selection,
      rule.role,
    ]);
    let entry = entries.get(key);
    if (!entry) {
      entry = { kind, source, rule, providers: [], ranks: new Map() };
      entries.set(key, entry);
    }
    for (const provider of providers)
      if (!entry.providers.includes(provider)) entry.providers.push(provider);
    if (rank !== undefined) {
      entry.ranks.set(rank, rule);
      if (rank === Math.max(...entry.ranks.keys())) entry.rule = rule;
    }
  }
  for (const [id, rules] of [
    ...Object.entries(db.rules).map(([id, rules]) => [id, resolveCopyBonuses(rules)] as const),
    ...Object.entries(db.teamProtection ?? {}),
  ]) {
    const [type, item, pieces, level] = id.split("/");
    if (type === "trait" && level !== "4000") continue;
    const kind = type === "synthesis" ? "weapon" : type;
    if (kind !== "weapon" && kind !== "trait" && kind !== "matrix" && kind !== "relic") continue;
    const sourceWeapon =
      kind === "matrix" ? matrixOwner(cat, item) : weapons.find((w) => w.id === item);
    const providers = sourceWeapon ? [sourceWeapon] : [];
    for (const rule of rules) {
      if (!rule.team && !rule.teamStage && rule.copyBasePct === undefined) continue;
      if (rule.reaction) {
        add("reaction", rule.group, rule, providers);
        continue;
      }
      if (kind === "matrix") {
        if (!cat.matrices.some((m) => m.id === item)) continue;
        add(kind, [kind, item, pieces].join("/"), rule, providers, Number(level));
      } else add(kind, kind + "/" + item, rule, providers);
    }
  }
  for (const rule of db.fusion) {
    const providers = weapons.filter((w) => reactionProvider(rule, w));
    add("reaction", rule.group, rule, providers);
  }
  // Reverse the character order only. Ranks stay ascending and reactions stay last.
  const position = (index: number, size: number) => (oldest ? size - 1 - index : index);
  const order = (e: Entry) =>
    e.kind === "reaction"
      ? weapons.length + cat.relics.length
      : e.kind === "relic"
        ? weapons.length +
          position(
            cat.relics.findIndex((r) => r.id === e.source.split("/")[1]),
            cat.relics.length,
          )
        : e.providers.length
          ? position(weapons.indexOf(e.providers[0]), weapons.length)
          : weapons.length;
  return [...entries.values()].sort(
    (a, b) =>
      order(a) - order(b) ||
      sourceTypes.indexOf(a.kind) - sourceTypes.indexOf(b.kind) ||
      (a.rule.from ?? 0) - (b.rule.from ?? 0),
  );
}
