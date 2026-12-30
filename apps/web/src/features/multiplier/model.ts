import {
  evaluateBuffs,
  expectedMultiplierHit,
  resolveCopyBonuses,
  type MultiplierFighter,
  totalActiveBuffs,
  buffStackGroup,
  type buffLinks,
  settingId,
  damageGroupKey,
  resistanceImpact,
  type BuffCatalog,
  type CritTarget,
  type BuffLine,
  type BuffSource,
  type BuffRule,
} from "@tof-hub/game-domain";
import type { BuildCatalog, BuildDraft } from "../build/types";
import { matchesReaction, reactionPercent } from "./reactions";
import {
  activeRoleResonance,
  activeWeaponResonances,
  buildWeaponElements,
} from "../build/weapon-resonances";
import {
  MATRIX_DISPLAY_ORDER,
  matrixSetPieces,
  attackPercentContributions,
} from "../build/matrix-attack";
import { createInitialSquadState, MAX_PLAYERS } from "../comp/state";
import type { SquadMatrixSlot, SquadState } from "../comp/types";
import { parseSlotNumber } from "../comp/format";

export type Loadout = Pick<BuildDraft, "weapons" | "relics" | "traitId" | "traitPoints">;
export type Player = Loadout &
  Pick<BuildDraft, "synthesis"> & {
    id: string;
    name: string;
    linkedId?: string;
    activeSlot?: number;
    browserImport?: { loadout: string; revision: string };
    maxHp?: number;
    baseAtk?: number;
    build?: { element: string; profiles: Record<string, MultiplierFighter[]>; partialCrit: boolean };
  };
export function matrixOwner(cat: BuildCatalog, id: string) {
  return cat.weapons.find(
    (x) => x.matrixSuitId?.toLowerCase() === id.toLowerCase() && !x.id.endsWith("-mmo"),
  );
}
export function matrixStarLimit(catalog: BuildCatalog, id: string) {
  const entry = catalog.matrices.find((m) => m.id === id);
  const profile = catalog.matrixStats?.profiles[entry?.statProfiles?.[0] ?? ""];
  return profile ? Math.max(0, ...profile.starMultipliers.map((item) => item.stars)) : undefined;
}
export const piece = (id = "", stars = 0) => ({ id, stars, level: 0 });
export const weapon = (id = "", stars = 0) => ({
  ...piece(id, stars),
  matrices: Array.from({ length: 4 }, () => piece()),
});
export function player(
  id: string,
  name: string,
  draft?: Loadout & Partial<Pick<BuildDraft, "synthesis">>,
): Player {
  return {
    id,
    name,
    synthesis: draft?.synthesis?.map((s) => ({ ...s })) ?? [],
    traitId: draft?.traitId ?? "",
    traitPoints: draft?.traitPoints ?? 4000,
    weapons: Array.from({ length: 3 }, (_, i) => {
      const w = draft?.weapons[i];
      return w
        ? { ...w, matrices: Array.from({ length: 4 }, (_, j) => w.matrices[j] ?? piece()) }
        : weapon();
    }),
    relics: Array.from({ length: 2 }, (_, i) => draft?.relics[i] ?? { id: "", stars: 0 }),
  };
}
const rank = (value: number | string | undefined, max: number) =>
  Math.min(max, Math.max(0, Math.trunc(parseSlotNumber(value) ?? 0)));
export function presetTeam(
  preset: Pick<SquadState, "players" | "mode"> & { name_en?: string },
  catalog: BuildCatalog,
) {
  const resolve = (items: { id: string }[], key?: string | null) =>
    typeof key === "string" && !key.toLowerCase().endsWith("-mmo")
      ? (items.find((i) => i.id.toLowerCase() === key.toLowerCase())?.id ?? "")
      : "";
  return preset.players.slice(0, preset.mode).map((p, i) => {
    // Comp weapon chips are alternatives. Matrix chips are two equipped pairs.
    const weapons = p.weapons.map((w) => {
      const primary = resolve(catalog.weapons, w.id);
      const id = primary || resolve(catalog.weapons, w.id2);
      const element = primary ? w.element : w.element2;
      const item = catalog.weapons.find((x) => x.id === id);
      const stars = rank(primary ? w.stars : w.stars2, 6 + catalog.synthesis.maxStage);
      return {
        id,
        stars,
        matrix: w.matrix,
        skills: primary ? w.skills : w.skills2,
        mode: primary ? w.mode : w.mode2,
        element:
          item?.selectableElements?.find((e) => e.id === element)?.id ??
          item?.selectableElements?.find((e) => e.id === preset.name_en)?.id,
      };
    });
    const member = player(String(i), typeof p.name === "string" ? p.name.slice(0, 32) : "", {
      traitId: resolve(catalog.weapons, p.trait),
      traitPoints: 4000,
      synthesis: weapons.flatMap(({ id, stars }) => {
        const stage = stars - 6;
        return stage > 0 && catalog.synthesis.ids.includes(id) ? [{ id, stage }] : [];
      }),
      weapons: weapons.map((w) => {
        if (!w.id) return weapon();
        const m = w.matrix;
        const a = resolve(catalog.matrices, m?.id),
          b = resolve(catalog.matrices, m?.id2);
        return {
          ...weapon(w.id, Math.min(w.stars, 6)),
          element: w.element,
          skills: w.skills?.slice(0, 2),
          mode: w.mode,
          matrices: Array.from({ length: 4 }, (_, j) =>
            MATRIX_DISPLAY_ORDER.indexOf(j) < (m?.count ?? 0)
              ? piece(a, rank(m?.stars, 3))
              : piece(b, rank(m?.stars2, 3)),
          ),
        };
      }),
      relics: p.relics.map((r) => ({ id: resolve(catalog.relics, r.id), stars: rank(r.rank, 5) })),
    });
    const recipient = p.linkedId
      ? preset.players.slice(0, preset.mode).findIndex((a) => a.id === p.linkedId)
      : -1;
    if (recipient >= 0) member.linkedId = String(recipient);
    return member;
  });
}
// Built-in Comp presets put the featured damage dealer last.
export function presetLineup(preset: Parameters<typeof presetTeam>[0], catalog: BuildCatalog) {
  const team = presetTeam(preset, catalog);
  const main = team.at(-1)!;
  return { players: [main, ...team.slice(0, -1)], target: main.id };
}

function compMatrix(matrices: Player["weapons"][number]["matrices"]): SquadMatrixSlot | null {
  // Comp displays set ranks, even when individual pieces have different stars.
  const ids = new Set(MATRIX_DISPLAY_ORDER.map((index) => matrices[index].id).filter(Boolean));
  let first: SquadMatrixSlot | null = null;
  for (const id of ids) {
    const set = matrixSetPieces(matrices, matrices.findIndex((piece) => piece.id === id));
    const count = set.count === 4 ? 4 : 2;
    const stars = set.rank(count);
    if (stars === undefined) continue;
    if (first) return { ...first, id2: id, count2: 2, stars2: stars };
    first = { id, count, stars };
  }
  return first;
}

export function compPreset(
  roster: Player[],
  links: ReturnType<typeof buffLinks>,
  title: string,
): SquadState | null {
  if (roster.length > MAX_PLAYERS) return null;
  const state = createInitialSquadState(roster.length <= 4 ? 4 : 8, title);
  const ids = new Map(roster.map((p, index) => [p.id, state.players[index].id]));
  roster.forEach((p, index) => {
    const recipient = links.get(p.id)?.recipient;
    state.players[index] = {
      ...state.players[index],
      name: p.name,
      linkedId: recipient ? ids.get(recipient) : undefined,
      trait: p.traitId || null,
      weapons: p.weapons.map(({ id, stars, skills, element, mode, matrices }) => ({
        id: id || null,
        stars: stars === 6 ? stars + (p.synthesis.find((s) => s.id === id)?.stage ?? 0) : stars,
        skills,
        element,
        mode,
        matrix: compMatrix(matrices),
      })),
      relics: p.relics.map(({ id, stars }) => ({ id: id || null, rank: stars })),
    };
  });
  return state;
}

// Editorial target used by both the four-player calculator and the Tools example.
export const partyResistance = 85.01;
export const oowCritKey = "encounter/oow/critRate";

export function collect(p: Player, cat: BuildCatalog, db: BuffCatalog, includeOow = false) {
  const rows: BuffSource[] = [];
  const elements = buildWeaponElements(p, cat);
  const resonances = activeWeaponResonances(p, cat);
  const chosen = new Set<string>();
  let hasTechnique = false;
  const weaponRoles: string[] = [];
  for (const w of p.weapons) {
    const item = cat.weapons.find((a) => a.id === w.id);
    if (item?.role) weaponRoles.push(item.role);
    if (w.mode && item?.selectableModes?.some((o) => o.id === w.mode)) chosen.add(w.mode);
    for (const id of w.skills ?? [])
      if (item?.selectableSkills?.some((o) => o.id === id)) {
        chosen.add(id);
        hasTechnique = true;
      }
  }
  const owner = {
    hasTechnique,
    maxHp: p.maxHp,
    linkedId: p.linkedId,
    baseAtk: p.baseAtk,
    id: p.id,
    weapons: p.weapons.map((w) => w.id),
    activeSlot: p.weapons[p.activeSlot ?? 0]?.id
      ? (p.activeSlot ?? 0)
      : p.weapons.findIndex((w) => w.id),
    weaponRoles,
    resonances: resonances.map((r) => r.element),
    role: activeRoleResonance(p, cat)?.id ?? "",
    elements,
  };
  function add(source: string, level: number, slot: string, rule: BuffRule) {
    const hostWeaponIndex = source.startsWith("matrix/")
      ? Number(slot.split("/")[0].slice(1))
      : undefined;
    rows.push({ source, level, slot, owner, rule, hostWeaponIndex });
  }
  // The encounter follows the selected fighter, including in the solo comparison.
  if (includeOow && db.critPresets?.oow?.bonus) {
    add("OoW", 0, "encounter", {
      key: oowCritKey, group: oowCritKey, stat: "critRate", pct: db.critPresets.oow.bonus,
      en: "", ru: "",
    });
  }
  function include(
    source: string,
    level: number,
    slot: string,
    {
      key = source,
      extra = [],
      weaponForm,
    }: { key?: string; extra?: BuffRule[]; weaponForm?: string[] } = {},
  ) {
    const rules = [...(db.rules[key] ?? []), ...extra];
    if (!rules.some((r) => (r.from ?? 0) <= level && (r.until === undefined || level < r.until)))
      rules.push({ key, stat: "unknown", pct: 0, en: "", ru: "", group: key });
    const stage = source.startsWith("weapon/")
      ? level >= 6
        ? (p.synthesis.find((s) => s.id === source.slice(7))?.stage ?? 0)
        : 0
      : 0;
    for (const rule of resolveCopyBonuses(rules)) {
      const form =
        rule.useWeaponElements && elements[owner.weapons.indexOf(rule.useWeaponElements)];
      const r = form ? { ...rule, elements: form } : rule;
      if (r.selection && !chosen.has(r.selection)) continue;
      if (
        r.weaponForm &&
        (r.weaponForm.length !== weaponForm?.length ||
          r.weaponForm.some((el, i) => el !== weaponForm[i]))
      )
        continue;
      if (!r.stageText || stage < r.stageText.stage) {
        add(source, level, slot, r);
        continue;
      }
      const base = r.original ?? r;
      const prefix = "\nS" + r.stageText.stage + " · ";
      add(source, level, slot, {
        ...r,
        team: r.teamStage ? true : r.team,
        links: r.stageText.links ?? r.links,
        stacks: r.crystals?.upgradeStage && r.stacks ? r.stacks + 1 : r.stacks,
        original: { en: base.en + prefix + r.stageText.en, ru: base.ru + prefix + r.stageText.ru },
      });
    }
  }
  for (const { id, stage } of p.synthesis) {
    if (!p.weapons.some((w) => w.id === id && w.stars >= 6)) continue;
    const key = "synthesis/" + id;
    for (const rule of db.rules[key] ?? []) {
      if (stage >= (rule.from ?? 0)) add("weapon/" + id, stage, key, rule);
    }
  }
  for (const [index, w] of p.weapons.entries()) {
    if (!w.id) continue;
    const source = "weapon/" + w.id;
    const slot = "w" + index;
    include(source, w.stars, slot, { weaponForm: elements[index] });
    const reaction = db.fusion.find((rule) => matchesReaction(rule, elements[index]));
    if (reaction) add(source, w.stars, slot, reaction);
    for (const id of new Set(w.matrices.map((m) => m.id).filter(Boolean))) {
      const pieces = matrixSetPieces(
        w.matrices,
        w.matrices.findIndex((m) => m.id === id),
      );
      const matrix = cat.matrices.find((m) => m.id === id);
      for (const effect of matrix?.effects ?? []) {
        const equipped = pieces.rank(effect.level);
        if (equipped === undefined) continue;
        const src = "matrix/" + id;
        const base = src + "/" + effect.level + "pc";
        // A piece may advance even if the set's effect has a fixed percentage.
        const stars = Math.min(equipped, db.matrixEffectRanks?.[base] ?? equipped);
        const key = base + "/" + stars;
        const extra: BuffRule[] = [];
        if (!db.rules[key]?.some((x) => x.stat === "atk" || x.stat === "common")) {
          for (const [n, b] of attackPercentContributions(
            effect.attackPercentBonuses,
            stars,
            cat,
            owner.role === "healer",
          ).entries()) {
            extra.push({
              key,
              group: src + "/" + effect.level + "/atk/" + n,
              stat: "atk",
              pct: b.value * 100,
              links: db.matrixAttackLinks?.[key],
              elements: b.elements,
              event: b.conditional || !!b.maxStacks,
              stacks: b.maxStacks,
              en: effect.description.en,
              ru: effect.description.ru,
            });
          }
        }
        include(src, stars, slot + "/" + effect.level, { key, extra });
      }
    }
  }
  if (p.traitId && p.traitPoints >= 1200) {
    const points = p.traitPoints >= 4000 ? 4000 : 1200;
    include("trait/" + p.traitId, points, "trait", {
      key: "trait/" + p.traitId + "/trait/" + points,
    });
  }
  p.relics.forEach((v, i) => {
    if (v.id) include("relic/" + v.id, v.stars, "r" + i);
  });
  // Build uses Balance as a fallback for partial rosters. Its actual bonus requires all three roles.
  if (owner.role && (owner.role !== "balance" || new Set(weaponRoles).size === 3)) {
    const source = "role/" + owner.role;
    for (const rule of db.rules[source] ?? []) add(source, 0, "role", rule);
  }
  for (const r of resonances) {
    if (!r.attackPercent) continue;
    const source = cat.weapons.find(
      (w) => owner.weapons.includes(w.id) && w.weapon.en === r.weaponName.en,
    );
    if (source)
      add("weapon/" + source.id, 0, "resonance", {
        stat: "atk",
        key: r.id,
        links: db.resonanceLinks?.[r.id],
        group: r.id,
        pct: r.attackPercent * 100,
        elements: [r.element],
        en: r.description.en,
        ru: r.description.ru,
      });
  }
  return rows;
}
// Keep the character's solo baseline. A stronger allied copy adds only the
// difference, even if the personal copy is marked as replaced in the team.
function attackBreakdown(
  stat: "atk" | "common",
  solo: BuffLine[],
  team: BuffLine[],
  target: string,
) {
  const group = () => ({
    sum: 0,
    lines: [] as { row: BuffLine; gain: number; baseline: number }[],
  });
  const parts = { matrices: group(), personal: group(), allies: group() };
  const baseline = new Map<string, number>();
  for (const row of solo) {
    if (row.state !== "active" || row.rule.stat !== stat) continue;
    // A solo winner may stay active as a manually selected lower rank in the party.
    const retained = row.rule.optionalPerRank && team.find(x => x.state === "active" && x.id === row.id);
    baseline.set(buffStackGroup(retained || row), row.amount);
    const part = row.source.startsWith("matrix/") ? parts.matrices : parts.personal;
    part.sum += row.amount;
    part.lines.push({ row, gain: row.amount, baseline: 0 });
  }
  for (const row of team) {
    if (row.state !== "active" || row.rule.stat !== stat || row.owner.id === target) continue;
    const prior = baseline.get(buffStackGroup(row)) ?? 0;
    const gain = row.amount - prior;
    if (gain <= 0) continue;
    parts.allies.sum += gain;
    parts.allies.lines.push({ row, gain, baseline: prior });
  }
  return parts;
}

type DamageGroup = ReturnType<typeof evaluateBuffs>["groups"][number];
// Keep individual owners in the engine so the solo comparison and settings stay accurate.
export function effectRows(
  rows: BuffLine[],
  target: string,
  bySlot = false,
): (BuffLine & { copies?: BuffLine[] })[] {
  const result: (BuffLine & { copies?: BuffLine[] })[] = [];
  if (bySlot) return rows;
  const simultaneous = new Map<string, BuffLine[]>();
  for (const line of rows) {
    if (!line.rule.simultaneous) continue;
    const copies = simultaneous.get(line.rule.key) ?? [];
    if (!copies.some((x) => x.owner.id === line.owner.id)) copies.push(line);
    simultaneous.set(line.rule.key, copies);
  }
  for (const line of rows) {
    if (!line.rule.simultaneous) {
      result.push(line);
      continue;
    }
    const copies = simultaneous.get(line.rule.key)!;
    if (copies[0] !== line) continue;
    const count = copies.filter((x) => x.state === "active").length;
    result.push({
      ...line,
      copies: [...copies].sort(
        (a, b) => Number(b.owner.id === target) - Number(a.owner.id === target),
      ),
      limit: copies.length,
      count,
      state: count ? "active" : "pending",
      amount: count * line.rule.pct,
    });
  }
  return result;
}
// Resonances and synthesis belong to the weapon. Each host's matrix set
// (including its 2pc and 4pc effects) is one separate comparison.
export function equipmentSlot({ owner, source, slot, rule }: BuffSource) {
  if (slot === "encounter") return { key: slot, kind: slot, index: 0, source };
  // Charge reactions belong to the target. Keep the provider on the row for
  // activation and solo calculations, but never credit a particular weapon.
  if (rule.reaction) return { key: "reactions", kind: "reaction", index: 0, source: "reaction" };
  const [kind, id] = source.split("/");
  const index =
    kind === "weapon"
      ? owner.weapons.indexOf(id)
      : kind === "trait" || kind === "role"
        ? 0
        : Number(slot.split("/")[0].slice(1));
  const key = [owner.id, kind, index, id].map(encodeURIComponent).join("-");
  return { key, kind, index, source };
}

// Group the same effects by their Multype columns, independent of activation state.
export function effectModule(line: BuffLine) {
  return line.damageColumn?.split("::")[0] ?? line.rule.links?.[0]?.[0];
}
export function impactText(factor: number) {
  const percent = Number(((factor - 1) * 100).toFixed(1));
  return (percent > 0 ? "+" : "") + percent + "%";
}
// Attribute the current winners. Promoting backups would make every copy
// of a non-stacking set look useless. Always recompute columns and RES caps.
export function effectImpact(
  result: ReturnType<typeof calculate>,
  excluded: BuffLine[],
  db: BuffCatalog,
) {
  const removed = new Set(excluded.map(row => row.id));
  // A buff can change which native attack Altered copies. Recheck every candidate
  // without the same effects, retaining its original non-stacking winners.
  const without = excluded.some((x) => x.state === "active")
    ? strongest(result.candidates.map(candidate => totalActiveBuffs(
        candidate.rows.filter(row => row.state === "active" && !removed.has(row.id)),
        db.caps,
        result.critTarget,
        candidate.fighter,
      )))
    : undefined;
  const factor = without
    ? result.multiplier /
      (without.multiplier *
        resistanceImpact(result.resistance, without.ignore, without.shred).factor)
    : 1;
  const baseline = without ?? result;
  return {
    factor,
    baseGain: Math.round(result.projection.baseAttack - baseline.projection.baseAttack),
    attackGain: Math.round(result.projection.attack - baseline.projection.attack),
    ignoreGain: result.ignore - baseline.ignore,
    shredGain: result.shred - baseline.shred,
    atk: result.atk - baseline.atk,
    common: result.common - baseline.common,
    flatAtk: result.flatAtk - baseline.flatAtk,
  };
}
export type ImpactMode = "slot" | "requirement" | "character";
type Slot = ReturnType<typeof equipmentSlot>;
type SlotPart = Slot & { rows: BuffLine[] };

// Reassign only the affected lines. The weapon hosting a set is not necessarily
// the one required by it, and a shared requirement has no unique owner slot.
function impactSlot(row: BuffLine, slot: Slot, mode: ImpactMode, cat?: BuildCatalog) {
  if (mode === "slot" || (slot.kind !== "trait" && slot.kind !== "matrix")) return slot;
  const id = row.source.split("/")[1];
  const weaponId =
    mode === "character"
      ? slot.kind === "trait"
        ? id
        : cat && matrixOwner(cat, id)?.id
      : row.rule.requires?.length === 1
        ? row.rule.requires[0]
        : undefined;
  if (!weaponId || !row.owner.weapons.includes(weaponId)) return slot;
  return equipmentSlot({ ...row, source: "weapon/" + weaponId });
}

export function slotBreakdown(
  result: ReturnType<typeof calculate>,
  target: string,
  db: BuffCatalog,
  mode: ImpactMode = "slot",
  cat?: BuildCatalog,
) {
  const groups = new Map<string, Slot & { parts: Map<string, SlotPart> }>();
  const owners = new Map(
    [target, ...result.rows.map((s) => s.owner.id).filter((id) => id !== target)].map((id, i) => [
      id,
      i,
    ]),
  );
  const kinds = ["weapon", "matrix", "trait", "relic", "role"];
  for (const row of result.rows) {
    const source = equipmentSlot(row);
    const slot = impactSlot(row, source, mode, cat);
    if (!groups.has(slot.key)) groups.set(slot.key, { ...slot, parts: new Map() });
    const { parts } = groups.get(slot.key)!;
    if (!parts.has(source.key)) parts.set(source.key, { ...source, rows: [] });
    parts.get(source.key)!.rows.push(row);
  }
  const partOrder = ["weapon", "trait", "matrix"];
  return Array.from(groups.values(), ({ parts: sources, ...slot }) => {
    const parts = [...sources.values()].sort(
      (a, b) => partOrder.indexOf(a.kind) - partOrder.indexOf(b.kind) || a.index - b.index,
    );
    const rows = parts.flatMap((part) => part.rows);
    const first = rows[0];
    return {
      ...slot,
      first,
      rows,
      parts,
      unresolved: rows.every((row) => row.rule.conflict || row.rule.stat === "unknown"),
      ...effectImpact(result, rows, db),
    };
  }).sort(
    (a, b) =>
      Number(a.kind === "reaction") - Number(b.kind === "reaction") ||
      Number(a.kind === "encounter") - Number(b.kind === "encounter") ||
      owners.get(a.first.owner.id)! - owners.get(b.first.owner.id)! ||
      kinds.indexOf(a.kind) - kinds.indexOf(b.kind) ||
      a.index - b.index,
  );
}
export type SlotImpact = ReturnType<typeof slotBreakdown>[number];
const damageFamilies = [
  "passive",
  "active",
  "normal",
  "matrix",
  "trait",
  "relic",
  "profession",
  "exceptions",
] as const;
const families = {
  final: damageFamilies,
  elemental: damageFamilies.map((f) => (f === "normal" ? ("untyped" as const) : f)),
  taken: ["finalDebuff", "elementalDebuff", "activeRelicDebuff"],
} as const;

function damageFamily({
  rule,
  damageColumn,
}: BuffLine): (typeof families)[keyof typeof families][number] {
  const module = damageColumn?.split("::")[0];
  if (rule.stat === "taken") {
    if (module === "ModuleExtraType_CardActive") return "activeRelicDebuff";
    return rule.elements?.length ? "elementalDebuff" : "finalDebuff";
  }
  switch (module) {
    case "ModuleExtraType_WeaponPassive":
      return "passive";
    case "ModuleExtraType_WeaponActive":
      return "active";
    case "ModuleExtraType_Talent":
      return "matrix";
    case "ModuleExtraType_Pet":
      return "trait";
    case "ModuleExtraType_ProfessionPassive":
      return "profession";
    case "ModuleExtraType_CardPassive":
      return "relic";
    case "NoModule":
      return rule.stat === "final" ? "normal" : "untyped";
    default:
      return "exceptions";
  }
}

// Include inactive rows in their real group without adding them to the calculation.
export function groupEffects<T extends BuffLine>(lines: T[], groups: DamageGroup[]) {
  const grouped = new Map<string, T[]>();
  const contributions = new Map(groups.map((g) => [g.key, g]));
  for (const line of lines) {
    const key = damageGroupKey(line);
    const group = grouped.get(key);
    if (group) group.push(line);
    else grouped.set(key, [line]);
  }
  const order: readonly string[] =
    lines[0]?.rule.stat === "taken"
      ? families.taken
      : lines[0]?.rule.stat === "elemental"
        ? families.elemental
        : families.final;
  return Array.from(grouped, ([key, rows]) => ({
    key,
    rows,
    family: damageFamily(rows[0]),
    total: contributions.get(key),
  })).sort((a, b) => order.indexOf(a.family) - order.indexOf(b.family));
}

// Presentation only. Preserve the stacking boundaries already resolved by evaluateBuffs.
function damageBreakdown(groups: DamageGroup[], stat: keyof typeof families) {
  return families[stat].map((family) => {
    const subset = groups.filter(
      (g) => g.lines[0].rule.stat === stat && damageFamily(g.lines[0]) === family,
    );
    return { family, groups: subset, factor: subset.reduce((v, g) => v * g.factor, 1) };
  });
}

function strongest<T extends { projection: { nativeAttack: number } }>(variants: T[]) {
  // Match Build's alteredSource. Food applied after the copy cannot select its source.
  return variants.reduce((best, next) => next.projection.nativeAttack > best.projection.nativeAttack ? next : best);
}

export function calculate(
  sources: BuffSource[],
  target: string,
  element: string,
  settings: Record<string, number>,
  db: BuffCatalog,
  resistance = 0,
  externalWound = false,
  teamPlay = sources.some((s) => s.owner.id !== target),
  hitType: "general" | NonNullable<BuffRule["hitType"]> = "general",
  critTarget: CritTarget = { resistance: 0 },
  profiles?: MultiplierFighter[],
) {
  // Resolve the solo and team states independently. An ally can replace the
  // selected player's charge effect, including on a different element.
  function charged(pool: BuffSource[], grouped: boolean) {
    const fusions = pool.filter((s) => s.rule.reaction && !s.rule.reaction.wound);
    const wound = pool.filter((s) => s.rule.reaction?.wound);
    const preferOwner = (rows: BuffSource[]) => rows.find((s) => s.owner.id === target) ?? rows[0];
    const provider = preferOwner(fusions.filter((s) => s.rule.elements?.includes(element)));
    const blocked = fusions.some((s) => (settings[settingId(s)] ?? 1) > 0);
    const wounded =
      !blocked && (wound.length ? (settings[settingId(wound[0]!)] ?? 1) > 0 : externalWound);
    const effects = pool
      .filter(
        (s) =>
          !s.rule.reaction && (!grouped || !s.rule.soloOnly) && (!s.rule.requiresWound || wounded),
      )
      .map((s) => {
        const { rule } = s;
        if (grouped && rule.partyPct !== undefined)
          return { ...s, rule: { ...rule, pct: rule.partyPct } };
        if (!wounded || !rule.grievous) return s;
        return {
          ...s,
          rule: { ...rule, pct: rule.pct * rule.grievous.factor, links: rule.grievous.links },
        };
      });
    if (provider?.rule.reaction) {
      const { rule } = provider;
      const bucket = rule.links?.[rule.elements!.indexOf(element)]?.[1];
      const pct = reactionPercent(rule, grouped);
      effects.push({ ...provider, rule: { ...rule, bucket, pct } });
    }
    if (!blocked) {
      const general = preferOwner(wound.filter((s) => !s.rule.elements?.length));
      if (general) {
        effects.push(general);
        if (grouped) {
          const physical = wound.find(
            (s) =>
              s.owner.id === general.owner.id &&
              s.slot === general.slot &&
              s.rule.elements?.includes(element),
          );
          if (physical) effects.push(physical);
        }
      }
    }
    return effects;
  }
  function variants(pool: BuffSource[], grouped: boolean) {
    const effects = charged(pool, grouped);
    const fighters = profiles?.length ? profiles : [undefined];
    return fighters.map(fighter => evaluateBuffs(
      effects, target, element, settings, db.caps, hitType, critTarget, fighter,
    ));
  }
  const candidates = variants(sources, teamPlay);
  const total = strongest(candidates);
  const solo = strongest(variants(sources.filter(s => s.owner.id === target), false));
  const impact = resistanceImpact(resistance, total.ignore, total.shred);
  const multiplier = total.multiplier * impact.factor;
  const soloImpact = resistanceImpact(resistance, solo.ignore, solo.shred);
  const soloMultiplier = solo.multiplier * soloImpact.factor;
  const soloHit = expectedMultiplierHit(solo, soloImpact.effective).amount;
  const hit = expectedMultiplierHit(total, impact.effective);
  // Keep the party and the target intact. Resolve winners again so the player's
  // own weaker debuff can take over when a teammate's copy is removed.
  const withoutCuts = sources.filter(s => s.owner.id === target ||
    (s.rule.stat !== "shred" && s.rule.stat !== "critShred"));
  const uncut = withoutCuts.length === sources.length ? total : strongest(variants(withoutCuts, teamPlay));
  const uncutImpact = resistanceImpact(resistance, uncut.ignore, uncut.shred);
  const uncutHit = expectedMultiplierHit(uncut, uncutImpact.effective).amount;
  const alliedCuts = {
    beforeRes: uncutImpact.effective,
    beforeCritChance: uncut.projection.critChance,
    res: impact.factor / uncutImpact.factor,
    crit: total.projection.critFactor / uncut.projection.critFactor,
    factor: uncutHit > 0 ? hit.amount / uncutHit : null,
    otherTeam: soloHit > 0 ? uncutHit / soloHit : null,
  };
  return {
    ...total,
    alliedCuts,
    hit: { ...hit, solo: soloHit, factor: soloHit > 0 ? hit.amount / soloHit : null },
    candidates,
    hitType,
    breakdown: {
      final: damageBreakdown(total.groups, "final"),
      elemental: damageBreakdown(total.groups, "elemental"),
      taken: damageBreakdown(total.groups, "taken"),
    },
    attack: {
      atk: attackBreakdown("atk", solo.rows, total.rows, target),
      common: attackBreakdown("common", solo.rows, total.rows, target),
    },
    impact,
    resistance,
    multiplier,
    solo: {
      ...solo.damage,
      res: soloImpact.factor,
      attackFactor: solo.projection.attackFactor,
      critFactor: solo.projection.critFactor,
      multiplier: soloMultiplier,
    },
    team: multiplier / soloMultiplier,
  };
}
