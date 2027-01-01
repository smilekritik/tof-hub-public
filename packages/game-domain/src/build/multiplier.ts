import { STANDARD_RV_PROFILE } from "./gear-score";

export type BuffStat =
  | "ignore"
  | "shred"
  | "atk"
  | "common"
  | "flatAtk"
  | "postAtk"
  | "final"
  | "taken"
  | "elemental"
  | "unknown"
  | "hitIgnore"
  | "shieldIgnore"
  | "critRate"
  | "critDamage"
  | "critShred"
  | "critIgnore"
  | "enemyAtk";
export type BuffRule = {
  key: string;
  stat: BuffStat;
  pct: number;
  /** Component quoted at the upgraded rank. Already included in pct. */
  rankBonus?: { baseKey: string; extra: number };
  group: string;
  perOwner?: boolean;
  /** A lower rank can be enabled explicitly, once per rank across the party. */
  optionalPerRank?: boolean;
  simultaneous?: boolean;
  activation?: "skill" | "discharge";
  /** Restricts the hit receiving the bonus, independent of its activation. */
  hitType?: "skill" | "discharge";
  grievous?: { factor: number; links: [string, string, string][] };
  bucket?: string;
  /** Explicit Multype group for a simulated buff with no backing asset. */
  damageModule?: string;
  from?: number;
  until?: number;
  elements?: string[];
  previewCopies?: boolean;
  /** Personal component, for the catalog formula only. It has its own solver row. */
  copyBasePct?: number;
  event?: boolean;
  /** An encounter or weapon position the current build cannot determine. */
  defaultOff?: boolean;
  /** Preset assumptions only. Explicit trigger and stack selections take precedence. */
  encounterCondition?: "multiple" | "perTarget" | "afterKill";
  grantsWeakPoint?: boolean;
  requiresWeakPoint?: boolean;
  skillName?: { en: string; ru: string };
  skillIcon?: string;
  soloOnly?: boolean;
  /** Personal role bonus for a party, replacing the solo value. */
  partyPct?: number;
  requiresWound?: boolean;
  requiresReaction?: string;
  bossOnly?: boolean;
  recipientRoles?: string[];
  flatCap?: number;
  flatSource?: "enemy";
  flatAmount?: number;
  baseAtkPerPercent?: number;
  hpScale?: { perPercent: number; above: number; bonus: number };
  selection?: string;
  /** Ordered elements of the source weapon, independent of the hit element. */
  weaponForm?: string[];
  /** Restrict this effect to the current elements of the required weapon. */
  useWeaponElements?: string;
  hostElement?: string;
  position?: "main" | "off";
  perDistinctElement?: boolean;
  needsTechnique?: boolean;
  team?: boolean;
  reaction?: { en: string; ru: string; teamBonus: number; wound?: boolean };
  othersOnly?: boolean;
  requires?: string[];
  resonance?: string;
  role?: string | string[];
  composition?: {
    element: string | string[];
    count: number;
    perWeapon?: boolean;
    primaryOnly?: boolean;
    sameElement?: boolean;
    othersOnly?: boolean;
  };
  distinct?: {count:number; orRoles?:boolean; orWeapon?:string};
  sharedTrigger?: boolean | string;
  teamStage?: number;
  stageText?: { stage: number; en: string; ru: string; links?: [string, string, string][] };
  crystals?: { offset: number; divisor: number; upgradeStage?: number };
  stacks?: number;
  /** Total percentage at each positive count for a nonlinear effect. */
  stackTotals?: number[];
  upgrade?: { at: number; stacks: number };
  requiresMaxStacks?: string;
  en: string;
  ru: string;
  original?: { en: string; ru: string };
  links?: [string, string, string][];
  /** The paired attribute exists, but the scan did not directly link this source slot. */
  inferred?: boolean;
  reviewNote?: {en:string;ru:string};
  teamUnverified?: boolean;
  conflict?: boolean;
};
/** Team reference only. These effects never enter the outgoing damage solver. */
export type TeamProtectionRule = Omit<BuffRule, "stat"> & {
  stat: "enemyDamage" | "incomingDamage";
};
export type CritTarget = { resistance: number; bonus?: number };
export interface BuffCatalog {
  content?: {
    mentorGifts?: Record<"oow" | "bygone" | "fce" | "world" | "sequential" | "void", BuffRule>;
    weaponBonuses?: {
      mark: NonNullable<BuffRule["links"]>;
      bygone: Record<string, NonNullable<BuffRule["links"]>>;
      maxStars: number;
      perStar: number;
    };
    weaknesses?: { bygone: BuffRule; fce: BuffRule; guild: BuffRule; waves: number[]; icons?: Record<string, string> };
    mentor: BuffRule;
    seasons: number[];
    drops: { slot: number; rule: BuffRule }[];
  };
  critPresets?: {
    oow?: { floor: number; resistance: number; bonus: number };
    raid?: { resistance: number };
  };
  version: string;
  caps: { personalIgnorePerElement: number; enemyResistanceReduction: number };
  rules: Record<string, BuffRule[]>;
  teamProtection?: Record<string, TeamProtectionRule[]>;
  matrixAttackLinks?: Record<string, NonNullable<BuffRule["links"]>>;
  resonanceLinks?: Record<string, NonNullable<BuffRule["links"]>>;
  /** Maximum description rank by set and piece count. Some sets have one fixed effect at all stars. */
  matrixEffectRanks?: Record<string, number>;
  fusion: BuffRule[];
  excluded: string[];
}
/** Input is mitigation (percent), not raw DEF. See docs/tools/build/resistance-ignore-shred.md. */
export function resistanceImpact(resistance: number, ignore: number, shred: number) {
  if (!Number.isFinite(resistance) || resistance >= 100)
    throw new RangeError("Invalid resistance");
  const remaining = (1 - ignore / 100) * (1 - shred / 100);
  const factor = 1 / (1 - (resistance / 100) * (1 - remaining));
  return { factor, effective: resistance * remaining * factor };
}
export interface BuffOwner {
  encounter?: "oow" | "raid";
  /** Explicit target weakness with no damage-taken modifier. */
  weakPointElement?: string;
  baseAtk?: number;
  maxHp?: number;
  hasTechnique?: boolean;
  linkedId?: string;
  id: string;
  weapons: string[];
  /** Same indices as weapons and elements. Empty slots have no role. */
  weaponRoles?: string[];
  activeSlot?: number;
  resonances?: string[];
  elements: string[][];
  role: string;
}
export interface BuffSource {
  owner: BuffOwner;
  source: string;
  level: number;
  rule: BuffRule;
  hostWeaponIndex?: number;
  slot: string;
}
export type BuffState =
  | "active"
  | "weakPoint"
  | "position"
  | "hitType"
  | "missing"
  | "role"
  | "element"
  | "pending"
  | "replaced"
  | "unknown"
  | "conflict"
  | "technique"
  | "composition"
  | "stacks"
  | "off";
export interface BuffLine extends BuffSource {
  /** Only set when removing this specific weakness also disables the Titan bonus. */
  weakPointSourceId?: string;
  /** Matching weapon of an allied tank, preferring Fortitude weapons. */
  weakPointWeapon?: { owner: BuffOwner; index: number };
  /** Element used to evaluate this stat, including native ATK copied by Altered. */
  statElement?: string;
  additionalRank?: boolean;
  damageColumn?: string;
  id: string;
  equipped: number;
  state: BuffState;
  amount: number;
  units: number;
  limit: number;
  count: number;
}
export function lineId(s: BuffSource) {
  if (s.rule.reaction || s.source === "OoW") return s.rule.group;
  return JSON.stringify([
    s.owner.id,
    s.slot,
    s.source,
    s.rule.key,
    s.rule.stat,
    s.rule.group,
    s.rule.role,
    ...(s.rule.sharedTrigger ? ["trigger"] : []),
    ...(s.rule.distinct ? [s.rule.distinct.count] : []),
  ]);
}
/** Multiple bonuses on one activation still have distinct rows and stacking groups. */
export function settingId(s: BuffSource) {
  if (s.rule.reaction?.wound) return s.rule.group.split("/")[0]!;
  return s.rule.sharedTrigger
    ? JSON.stringify([s.owner.id, s.slot, s.source, typeof s.rule.sharedTrigger === "string" ? s.rule.sharedTrigger : s.rule.key, "trigger"])
    : lineId(s);
}
/** Some effects refresh on reapplication by one caster but coexist across players. */
export function buffStackGroup(s: BuffSource & { additionalRank?: boolean }) {
  if (s.additionalRank) return JSON.stringify([s.rule.group, s.level]);
  return s.rule.perOwner ? JSON.stringify([s.rule.group, s.owner.id]) : s.rule.group;
}

/** A team copy counter belongs to the wearer's advancement, not to each
 * teammate as an outgoing aura. Match the same source triple as Info hints. */
export function resolveCopyBonuses(rules: BuffRule[]): BuffRule[] {
  if (!rules.some(r => r.previewCopies)) return rules;
  const resolved = rules.slice();
  for (const [index, rule] of rules.entries()) {
    if (!rule.previewCopies || rule.conflict || !rule.stacks || rule.stat !== "unknown") continue;
    const base = rules.find(other =>
      !other.previewCopies && !other.team && !other.conflict && other.stat === "final" &&
      other.key === rule.key && other.from === rule.from && other.group !== rule.group &&
      other.pct === rule.pct && other.links?.some(([module, attr, file]) =>
        attr === "FinalDamageExtraUpMult" && rule.links?.some(([m, a, f]) =>
          m === module && a === attr && f === file)),
    );
    if (!base) continue;
    resolved[rules.indexOf(base)] = { ...base, reviewNote: undefined };
    resolved[index] = { ...rule, stat: base.stat, team: false, links: base.links, copyBasePct: base.pct };
  }
  return resolved;
}
const elementColumns: Record<string, string> = {
  Frost: "Ice",
  Flame: "Fire",
  Volt: "Thunder",
  Physical: "Phy",
  Altered: "Superpower",
};

// A hit belongs to one element. Repeated links and files with five attributes
// describe a single contribution. Group by the matched Multype column, never by file.
export function damageColumn(rule: BuffRule, element: string) {
  const stat = rule.stat;
  if (stat !== "final" && stat !== "elemental" && stat !== "taken") return;
  const prefix = elementColumns[element];
  const attribute =
    stat === "final"
      ? "FinalDamageExtraUpMult"
      : stat === "elemental"
        ? prefix + "AtkExtraUpMult"
        : rule.elements?.length
          ? prefix + "AtkBeExtraUpMult"
          : "FinalDamageBeExtraUpMult";
  if (rule.damageModule) return rule.damageModule + "::" + attribute;
  const modules = rule.links?.filter(([, key]) => key === attribute).map(([m]) => m) ?? [];
  // When one effect has several candidate links, prefer its own source module.
  const preferred = rule.key.startsWith("trait/")
    ? "ModuleExtraType_Pet"
    : rule.key.startsWith("matrix/")
      ? "ModuleExtraType_Talent"
      : undefined;
  let module = preferred && modules.includes(preferred) ? preferred : modules[0];
  if (!module) {
    // Reviewed companions (e.g. Maelstrom's physical addition) and matrix ranks
    // without their own matching asset keep their explicit calculation category.
    if (rule.bucket?.startsWith("weapon.passive.")) module = "ModuleExtraType_WeaponPassive";
    else if (rule.bucket?.startsWith("matrix.")) module = "ModuleExtraType_Talent";
  }
  return module ? module + "::" + attribute : undefined;
}

export function damageGroupKey(s: BuffSource & { damageColumn?: string }) {
  if (s.rule.key.startsWith("encounter/titan/")) return "elemental/build";
  return s.rule.stat + "/" + (s.damageColumn ?? s.rule.bucket ?? buffStackGroup(s));
}
// A link has a single recipient. Resolve it in roster order, independently of the viewed player.
export function buffLinks(sources: BuffSource[]) {
  const owners = new Map(sources.map(({ owner }) => [owner.id, owner]));
  const roles = new Map<string, string[]>();
  for (const { owner, rule } of sources)
    if (rule.recipientRoles && (!rule.role || [rule.role].flat().includes(owner.role)))
      roles.set(owner.id, rule.recipientRoles);
  return assignLinks(
    Array.from(owners.values(), (o) => ({ ...o, recipientRoles: roles.get(o.id) })),
  );
}

export function assignLinks(
  players: { id: string; role: string; linkedId?: string; recipientRoles?: string[] }[],
) {
  const links = new Map<string, { options: string[]; recipient: string }>();
  const used = new Set<string>();
  // A support link can target any teammate. Only roles receiving the ATK
  // transfer are automatic choices. Reserve both ends of explicit pairs first.
  const casters = players.filter((p) => p.recipientRoles?.length);
  for (const owner of casters.sort((a, b) => Number(!!b.linkedId) - Number(!!a.linkedId))) {
    const others = players.filter((p) => p.id !== owner.id);
    if (!others.length) continue;
    const options = others.map((p) => p.id);
    let recipient = "";
    if (!used.has(owner.id)) {
      if (owner.linkedId && options.includes(owner.linkedId)) {
        if (!used.has(owner.linkedId)) recipient = owner.linkedId;
      } else {
        for (const role of owner.recipientRoles!) {
          const partner = others.find((p) => p.role === role && !used.has(p.id));
          if (partner) {
            recipient = partner.id;
            break;
          }
        }
      }
    }
    if (recipient) {
      used.add(recipient);
      used.add(owner.id);
    }
    links.set(owner.id, { options, recipient });
  }
  return links;
}

export function setLinkPartner<T extends { id: string; linkedId?: string }>(
  players: T[],
  caster: string,
  partner: string,
): T[] {
  return players.map((p) => {
    if (p.id === caster) return { ...p, linkedId: partner };
    if (p.id === partner || p.linkedId === caster || p.linkedId === partner)
      return { ...p, linkedId: undefined };
    return p;
  });
}

export function buffValue({ rule: r, owner }: BuffSource) {
  if (r.hpScale) {
    const { above, bonus, perPercent } = r.hpScale;
    if (owner.maxHp === undefined) return r.pct + bonus;
    return (
      Math.min(r.pct, Math.max(0, owner.maxHp) / perPercent) + (owner.maxHp > above ? bonus : 0)
    );
  }
  if (r.baseAtkPerPercent && owner.baseAtk !== undefined)
    return Math.min(r.pct, Math.max(0, owner.baseAtk) / r.baseAtkPerPercent);
  return r.flatAmount ?? r.flatCap ?? r.pct;
}
// Only Weak Point breaks normal slot priority. Keep party and slot order
// within each tier, and never grant an ally credit for the target's own weakness.
function weakPointWeapon(owners: Iterable<BuffOwner>, target: string, element: string) {
  let preferred: BuffLine["weakPointWeapon"];
  let fallback: BuffLine["weakPointWeapon"];
  for (const owner of owners) {
    if (owner.role !== "tank") continue;
    for (const [index, elements] of owner.elements.entries()) {
      if (!elements.includes(element)) continue;
      const weapon = { owner, index };
      if (owner.id === target) return weapon;
      if (owner.weaponRoles?.[index] === "tank") preferred ??= weapon;
      else fallback ??= weapon;
    }
  }
  return preferred ?? fallback;
}

export function evaluateBuffs(
  sources: BuffSource[],
  target: string,
  element: string,
  settings: Record<string, number>,
  caps: BuffCatalog["caps"],
  hitType: "general" | BuffRule["hitType"] = "general",
  critTarget: CritTarget = { resistance: 0 },
  fighter: MultiplierFighter = MULTIPLIER_FIGHTER,
) {
  const rows: BuffLine[] = [];
  const owners = new Map(sources.map((s) => [s.owner.id, s.owner]));
  const winners = new Map<string, BuffLine>();
  const links = buffLinks(sources);
  for (const s of sources) {
    const { rule: r, owner, level } = s;
    if (
      (owner.id !== target && !r.team) ||
      (owner.id === target && r.othersOnly) ||
      (r.recipientRoles &&
        (links.get(owner.id)?.recipient !== target ||
          !r.recipientRoles.includes(owners.get(target)?.role ?? ""))) ||
      level < (r.from ?? 0) ||
      (r.until !== undefined && level >= r.until)
    )
      continue;
    const id = lineId(s);
    const cap = r.upgrade && level >= r.upgrade.at ? r.upgrade.stacks : (r.stackTotals?.length ?? r.stacks ?? 1);
    // One zone per squad. In a party the owner counts too, once per player.
    const limit = r.previewCopies
      ? owners.size > 1
        ? Math.min(cap, [...owners.values()].filter(o => o.weapons.includes(s.source.split("/")[1]!)).length)
        : 0
      : cap;
    if (r.previewCopies && r.stat === "final" && !limit) continue;
    // Peak scenario. Equipment, target and duplicate checks still gate each effect below.
    let initial = r.defaultOff ? 0 : limit;
    if (owner.encounter && r.encounterCondition) {
      // OoW previews a pack at peak stacks. A raid starts on a lone boss with no prior kills.
      initial = owner.encounter === "oow" ? limit : r.encounterCondition === "perTarget" ? 1 : 0;
    }
    if (r.conflict || r.stat === "unknown") initial = 0;
    const count = r.previewCopies && r.stat === "unknown"
      ? limit
      : Math.max(0, Math.min(limit, settings[r.sharedTrigger ? settingId(s) : id] ?? initial));
    const composition = r.composition;
    let equipped = 0;
    if (r.perDistinctElement) {
      equipped = new Set(owner.elements.map((entry) => entry[0]).filter(Boolean)).size;
    } else if (composition) {
      const eligible = owner.elements.filter(
        (_, i) => !composition.othersOnly || owner.weapons[i] !== s.source.split("/")[1],
      );
      const options = [composition.element].flat();
      const matches = (es: string[], el: string) => composition.primaryOnly ? es[0] === el : es.includes(el);
      equipped = composition.sameElement
        ? Math.max(0, ...options.map((el) => eligible.filter((es) => matches(es, el)).length))
        : eligible.filter((es) => options.some((el) => matches(es, el))).length;
    }
    const units = r.crystals
      ? count
        ? Math.ceil((count + r.crystals.offset) / r.crystals.divisor)
        : 0
      : composition?.perWeapon || r.perDistinctElement
        ? equipped
        : 1;
    const value = buffValue(s);
    const amount = r.stackTotals?.[count - 1] ?? value * units * (r.crystals ? 1 : count);
    // Altered copies native ATK. Damage, crit and resistance still use the hit element.
    const statElement = fighter.inherited && (r.stat === "atk" || r.stat === "common" || r.stat === "flatAtk" || r.stat === "postAtk")
      ? fighter.inherited.element : element;
    const host = s.hostWeaponIndex ?? owner.weapons.indexOf(s.source.split("/")[1]!);
    let state: BuffState = "active";
    if (r.requires?.some((w) => !owner.weapons.includes(w))) state = "missing";
    else if (
      r.requiresMaxStacks &&
      !sources.some(
        (other) =>
          other.owner.id === owner.id &&
          other.slot === s.slot &&
          other.source === s.source &&
          other.rule.group === r.requiresMaxStacks &&
          other.rule.stacks !== undefined &&
          other.level >= (other.rule.from ?? 0) &&
          (settings[settingId(other)] ?? other.rule.stacks) >= other.rule.stacks,
      )
    )
      state = "stacks";
    else if (r.needsTechnique && !owner.hasTechnique) state = "technique";
    else if (r.resonance && !owner.resonances?.includes(r.resonance)) state = "composition";
    else if (r.role && ![r.role].flat().includes(owner.role)) state = "role";
    else if (r.hostElement && !owner.elements[s.hostWeaponIndex ?? -1]?.includes(r.hostElement)) state = "composition";
    else if (composition && equipped < composition.count) state = "composition";
    else if (r.distinct && !(r.distinct.orWeapon && owner.weapons.includes(r.distinct.orWeapon))
      && new Set(owner.elements.map(es=>es[0]).filter(Boolean)).size < r.distinct.count
      && !(r.distinct.orRoles && new Set(owner.weaponRoles?.filter(Boolean)).size>=r.distinct.count)) state="composition";
    else if (r.elements && !r.elements.includes(statElement)) state = "element";
    else if (r.position && (host < 0 || (host === owner.activeSlot) !== (r.position === "main"))) state = "position";
    else if (r.hitType && r.hitType !== hitType) state = "hitType";
    else if (r.conflict) state = "conflict";
    else if (r.stat === "unknown") state = "unknown";
    else if (!count) state = r.defaultOff && settings[settingId(s)] === undefined ? "pending" : "off";
    const row: BuffLine = {
      ...s,
      id,
      amount,
      units,
      equipped,
      state,
      count,
      limit,
      damageColumn: damageColumn(r, element),
      statElement,
    };
    rows.push(row);
    if (state !== "active") continue;
    const key = r.stat + "/" + buffStackGroup(row);
    const prev = winners.get(key);
    if (prev && (r.optionalPerRank ? prev.level >= row.level : prev.amount >= amount)) {
      row.state = "replaced";
      continue;
    }
    if (prev) prev.state = "replaced";
    winners.set(key, row);
  }
  // Decide the automatic winner first. An explicit check must never promote a
  // second copy of that rank, even when the sets come from different players.
  for (const row of rows) {
    if (!row.rule.optionalPerRank || row.state !== "replaced" || !settings[settingId(row)]) continue;
    const primary = winners.get(row.rule.stat + "/" + row.rule.group);
    if (!primary || primary.level === row.level) continue;
    row.additionalRank = true;
    const key = row.rule.stat + "/" + buffStackGroup(row);
    if (winners.has(key)) continue;
    row.state = "active";
    winners.set(key, row);
  }
  // A tank's matching weapon enables Weak Point without adding elemental vulnerability.
  // Resolve after toggles and winner selection, independently for team and solo.
  if (rows.some(row => row.rule.requiresWeakPoint)) {
    const provider = weakPointWeapon(owners.values(), target, element);
    const weakness = rows.find(row => row.rule.grantsWeakPoint && row.state === "active");
    for (const row of rows) {
      if (!row.rule.requiresWeakPoint || row.state !== "active") continue;
      if (row.owner.weakPointElement === element) continue;
      if (provider) {
        if (!weakness && provider.owner.id !== row.owner.id) row.weakPointWeapon = provider;
      } else if (weakness) row.weakPointSourceId = weakness.id;
      else row.state = "weakPoint";
    }
  }
  return { rows, ...totalActiveBuffs(winners.values(), caps, critTarget, fighter) };
}

// Editorial comparison profile. Universal ATK is part of the Ranking base,
// rounded from the Build example. The rest is element-specific flat ATK.
export const MULTIPLIER_FIGHTER = { ...STANDARD_RV_PROFILE, universalAttack: 40_000 };

export interface MultiplierFighter {
  flatAttack: number;
  universalAttack: number | null;
  attackPercent: number;
  critChance: number;
  critDamageBonus: number;
  /** Build combat DMG% after duo inheritance, as a fraction. Missing on Ranking and older snapshots. */
  buildDamage?: number | null;
  /** Card value before inheritance, for display only when different. */
  ownDamage?: number;
  postPercentAttack?: number;
  /** Compare all native candidates against one common unbuffed Altered total. */
  inherited?: { element: string; added: number; percent: number; reference: number };
}

export function projectBuffStats(stats: {
  common: number; flatAtk: number; postAtk?: number; atk: number; critRate: number; critDamage: number;
  critIgnore?: number; critShred?: number;
}, critTarget: CritTarget = { resistance: 0 }, fighter: MultiplierFighter = MULTIPLIER_FIGHTER) {
  const baseAttack = fighter.flatAttack + (fighter.universalAttack ?? 0) * stats.common / 100 + stats.flatAtk;
  const native = baseAttack * (1 + fighter.attackPercent + stats.atk / 100);
  const post = fighter.postPercentAttack ?? 0;
  const inherited = fighter.inherited;
  const attack = (inherited ? (native + inherited.added) * (1 + inherited.percent) : native) + post + (stats.postAtk ?? 0);
  const referenceAttack = inherited?.reference ?? fighter.flatAttack * (1 + fighter.attackPercent) + post;
  // Keep the unbuffed comparison fixed when toggling an encounter buff.
  // Reductions apply to actual enemy resistance, not the net preset value.
  const initial = fighter.critChance * 100;
  const chance = (value: number) => Math.max(0, Math.min(100, value)) / 100;
  const baseline = chance(initial - critTarget.resistance);
  // A signed manual target can start below zero. Ignore and shred cannot
  // create a negative resistance or amplify an existing vulnerability.
  const remaining = critTarget.resistance < 0 ? critTarget.resistance
    : Math.max(0, critTarget.resistance - (stats.critIgnore ?? 0) - (stats.critShred ?? 0));
  const rawChance = initial + (critTarget.bonus ?? 0) + stats.critRate - remaining;
  const critChance = chance(rawChance);
  const critBonus = fighter.critDamageBonus + stats.critDamage / 100;
  return {
    baseAttack, nativeAttack: native, attack, baselineCritChance: baseline, critChance, critBonus, remaining, excessCrit: Math.max(0, rawChance - 100),
    referenceAttack, attackFactor: attack / referenceAttack,
    critFactor: (1 + critChance * critBonus) / (1 + baseline * fighter.critDamageBonus),
  };
}

/** Recompute columns and caps without promoting previously replaced effects. */
export function totalActiveBuffs(rows: Iterable<BuffLine>, caps: BuffCatalog["caps"], critTarget: CritTarget = { resistance: 0 }, fighter: MultiplierFighter = MULTIPLIER_FIGHTER) {
  const sums = { ignore: 0, shred: 0, atk: 0, common: 0, flatAtk: 0, postAtk: 0, critDamage: 0, critRate: 0, critShred: 0, critIgnore: 0 };
  const buckets = new Map<string, { sum: number; lines: BuffLine[] }>();
  for (const row of rows) {
    if (row.state !== "active") continue;
    const { rule: r, amount } = row;
    if (r.stat === "final" || r.stat === "taken" || r.stat === "elemental") {
      const k = damageGroupKey(row);
      const group = buckets.get(k) ?? { sum: 0, lines: [] };
      group.sum += amount;
      group.lines.push(row);
      buckets.set(k, group);
    } else if (
      r.stat === "atk" ||
      r.stat === "common" ||
      r.stat === "flatAtk" ||
      r.stat === "postAtk" ||
      r.stat === "critDamage" ||
      r.stat === "critRate" ||
      r.stat === "critShred" ||
      r.stat === "critIgnore" ||
      r.stat === "ignore" ||
      r.stat === "shred"
    )
      sums[r.stat] += amount;
  }
  // Build already supplies the base DMG% to expectedMultiplierHit. Only the
  // incremental part belongs in the buff multiplier and in removal comparisons.
  const groups = [...buckets.entries()].map(([key, g]) => {
    const base = key === "elemental/build" ? (fighter.buildDamage ?? 0) * 100 : 0;
    return { key, ...g, factor: 1 + g.sum / (100 + base) };
  });
  const damage = { final: 1, elemental: 1, taken: 1 };
  for (const g of groups) {
    const stat = g.lines[0]!.rule.stat;
    if (stat === "final" || stat === "elemental" || stat === "taken") damage[stat] *= g.factor;
  }
  const projection = projectBuffStats(sums, critTarget, fighter);
  return {
    critTarget,
    fighter,
    groups,
    damage,
    projection,
    multiplier: damage.final * damage.elemental * damage.taken * projection.attackFactor * projection.critFactor,
    ...sums,
    ignore: Math.min(caps.personalIgnorePerElement, sums.ignore),
    shred: Math.min(caps.enemyResistanceReduction, sums.shred),
    excessIgnore: Math.max(0, sums.ignore - caps.personalIgnorePerElement),
    excessShred: Math.max(0, sums.shred - caps.enemyResistanceReduction),
  };
}

/** Expected damage for a 100% ATK hit. The gain ratios already compare against
 * a mitigated baseline, so use the resolved stats and effective RES directly. */
export function expectedMultiplierHit(
  { damage, projection, fighter }: ReturnType<typeof totalActiveBuffs>,
  effectiveResistance: number,
) {
  const meanCrit = 1 + projection.critChance * projection.critBonus;
  const buildDamageFactor = 1 + (fighter.buildDamage ?? 0);
  const beforeResFactor = meanCrit * buildDamageFactor * damage.final * damage.elemental * damage.taken;
  const beforeRes = projection.attack * beforeResFactor;
  const retained = 1 - effectiveResistance / 100;
  const amount = beforeRes * retained;
  return { meanCrit, buildDamageFactor, beforeResFactor, beforeRes, retained, amount, perAttack: projection.attack > 0 ? amount / projection.attack : null };
}
