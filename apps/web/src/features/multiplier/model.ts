import {
  evaluateBuffs,
  expectedMultiplierHit,
  resolveCopyBonuses,
  MULTIPLIER_FIGHTER,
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
import { weaponMarkBonus } from "../build/model";
import { compareFoodBuffMagnitudes } from "../info-sections/food/sort-food";
import { matchesReaction, reactionPercent } from "./reactions";
import { buffPool, encounterBonuses, encounterSerum, weakPointElement, selectedDrops, selectedConsumables, titanRule, type ContentSelection, type OtherEncounter } from "./content";
import { customRule, visibleCustomSlots } from "./custom-buffs";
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
    markWeaponId?: string;
    bygoneStars?: Record<string, number>;
    content?: ContentSelection;
    browserImport?: { loadout: string; revision: string };
    importOrigin?: "build" | "ranking" | "profile" | "demo" | "file";
    maxHp?: number;
    baseAtk?: number;
    build?: { element: string; profiles: Record<string, MultiplierFighter[]>; partialCrit: boolean; weakPointLevel?: number; damageBoostLevel?: number };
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
              ? piece(a, rank(m?.stars, matrixStarLimit(catalog, a) ?? 3))
              : piece(b, rank(m?.stars2, matrixStarLimit(catalog, b) ?? 3)),
          ),
        };
      }),
      relics: p.relics.map((r) => ({ id: resolve(catalog.relics, r.id), stars: rank(r.rank, 5) })),
    });
    const recipient = p.linkedId
      ? preset.players.slice(0, preset.mode).findIndex((a) => a.id === p.linkedId)
      : -1;
    if (recipient >= 0) member.linkedId = String(recipient);
    // Inhabit belongs to the saved weapon. Changing the active slot only gates its effect.
    member.markWeaponId = catalog.weapons.find(item =>
      item.id === p.markId && weapons.some(w => w.id === item.id)
    )?.weaponId;
    return member;
  });
}
// Presets follow Build's ATK ordering, independently for food and shots.
export function applyDefaultConsumables(main: Player, element: string, cat: BuildCatalog) {
  const choices = { ...main.content?.consumables };
  let autoFood = main.content?.autoFood;
  if (autoFood) delete choices.food;
  for (const group of cat.consumables) {
    if ((group.id !== "food" && group.id !== "attack") || choices[group.id] !== undefined) continue;
    const candidates = group.items.flatMap(item => {
      const bonus = attackPercentContributions(item.attackPercentBonuses, 0, cat)
        .find(b => !b.conditional && b.elements.includes(element));
      if (!bonus) return [];
      const flat = item.flatAttackBonuses?.find(b => b.elements === "all" || b.elements.includes(element));
      return [{ id: item.id, percentage: bonus.value, flat: flat?.value ?? 0 }];
    });
    const best = candidates.sort(compareFoodBuffMagnitudes)[0];
    if (best) {
      choices[group.id] = best.id;
      if (group.id === "food") autoFood = true;
    }
  }
  main.content = { ...main.content, consumables: choices, autoFood };
}

function oowPresetBuffs(element: string, db: BuffCatalog) {
  const pool = buffPool(db);
  // selectedDrops supplies the default crit slot until the player replaces it.
  return {
    oow: Object.fromEntries(pool
      .filter(({ rule }) => !rule.team && rule.stat === "elemental" && rule.elements?.includes(element))
      .map(({ slot, rule }) => [slot, rule.key])),
    support: pool.filter(({ rule }) => rule.team).map(({ rule }) => rule.key),
  };
}

// Only move unchanged elemental preset slots when importing a different DPS.
export function matchPresetElement(main: Player, previous: string, element: string, db: BuffCatalog) {
  if (!main.content?.oow || previous === element) return;
  const before = oowPresetBuffs(previous, db).oow;
  const after = oowPresetBuffs(element, db).oow;
  const slots = { ...main.content.oow };
  for (const [slot, key] of Object.entries(before)) {
    if (slots[+slot] === key && after[slot]) slots[+slot] = after[slot];
  }
  main.content.oow = slots;
}

// A mode preset replaces the encounter drops only. Keep the equipped consumables
// and user-defined modifiers, including builds whose food is already in the stats.
export function applyEncounterPreset(main: Player, mode: number, element: string, catalog: BuildCatalog, db: BuffCatalog) {
  main.content = {
    ...main.content,
    ...(mode === 4 ? oowPresetBuffs(element, db) : { oow: undefined, support: undefined }),
    mentor: !!db.content?.mentor,
    mentorGift: true,
  };
  if (!main.build || main.content.consumables) applyDefaultConsumables(main, element, catalog);
}

// Built-in Comp presets put the featured damage dealer last.
export function presetLineup(preset: Parameters<typeof presetTeam>[0], catalog: BuildCatalog, db: BuffCatalog) {
  let team = presetTeam(preset, catalog);
  const named = preset.name_en && catalog.elementIcons[preset.name_en] ? preset.name_en : undefined;
  // Balance has no named element. Resolve selectable weapons from the featured DPS.
  const element = named ?? buildWeaponElements(team.at(-1)!, catalog).flat()[0] ?? "";
  if (!named && element) team = presetTeam({ ...preset, name_en: element }, catalog);
  const main = team.at(-1)!;
  applyEncounterPreset(main, preset.mode, element, catalog, db);
  return { players: team, target: main.id, element };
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
  catalog: BuildCatalog,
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
      markId: p.markWeaponId === "auto"
        ? p.weapons[p.activeSlot ?? 0]?.id || p.weapons.find(w => w.id)?.id || ""
        : catalog.weapons.find(item => item.weaponId === p.markWeaponId)?.id ?? "",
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
// Editorial gear for the calculator's reference player, independent of the Ranking score.
const referenceTitan = { weakPointLevel: 18, damageBoostLevel: 0 };
const referenceFighter = { ...MULTIPLIER_FIGHTER, buildDamage: MULTIPLIER_FIGHTER.damagePercent };
export const oowCritKey = "encounter/oow/critRate";

export function weaponBonuses(p: Player, cat: BuildCatalog, db: BuffCatalog, bygone: boolean) {
  const data = db.content?.weaponBonuses;
  const weapons = p.weapons.map(w => {
    const links = data?.bygone[w.id];
    const bonus = bygone && links && data ? rank(p.bygoneStars?.[w.id], data.maxStars) : 0;
    const stars = Math.min(6, w.stars + bonus);
    return { ...w, stars, bonus, excess: w.stars + bonus - stars, links };
  });
  return weapons.map(w => {
    const item = cat.weapons.find(a => a.id === w.id);
    const markWeaponId = p.markWeaponId === "auto" ? item?.weaponId : p.markWeaponId;
    const mark = weaponMarkBonus({ weapons, markWeaponId: markWeaponId ?? "" }, cat, w);
    const extra: BuffRule[] = [];
    if (item && data && mark.enabled) {
      const key = "weapon/" + w.id + "/inhabit";
      extra.push({
        key, group: key, stat: "final", pct: mark.total * 100, links: data.mark,
        skillIcon: cat.weaponMark.icon, skillName: cat.weaponMark.name,
        en: cat.weaponMark.name.en + " · A" + mark.advancements,
        ru: cat.weaponMark.name.ru + " · A" + mark.advancements,
      });
    }
    if (data && w.excess && w.links) {
      const key = "weapon/" + w.id + "/bygone";
      const skillName = { en: "Bygone +" + w.excess, ru: "Былое +" + w.excess };
      extra.push({
        key, group: key, stat: "final", pct: data.perStar * 100 * w.excess,
        links: w.links, skillName, ...skillName,
      });
    }
    return { ...w, mark, extra };
  });
}

export function collect(
  p: Player, cat: BuildCatalog, db: BuffCatalog, includeOow = false,
  encounter?: "oow" | "raid" | (OtherEncounter & { allies: number }),
  includeContent = true,
) {
  const rows: BuffSource[] = [];
  const elements = buildWeaponElements(p, cat);
  const resonances = activeWeaponResonances(p, cat);
  const chosen = new Set<string>();
  let hasTechnique = false;
  const weaponRoles: string[] = [];
  for (const w of p.weapons) {
    const item = cat.weapons.find((a) => a.id === w.id);
    weaponRoles.push(item?.role ?? "");
    if (w.mode && item?.selectableModes?.some((o) => o.id === w.mode)) chosen.add(w.mode);
    for (const id of w.skills ?? [])
      if (item?.selectableSkills?.some((o) => o.id === id)) {
        chosen.add(id);
        hasTechnique = true;
      }
  }
  const owner = {
    encounter: typeof encounter === "string" ? encounter : undefined,
    weakPointElement: includeContent && typeof encounter === "object" ? weakPointElement(db, encounter) : undefined,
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
  // Incoming buffs are attached to the recipient. Their providers are not roster slots.
  if (includeContent && p.content?.custom) for (const index of visibleCustomSlots(p.content.custom)) {
    const rule = customRule(index, p.content.custom[index], cat, db);
    if (rule) add(rule.key, 0, "encounter", rule);
  }
  if (includeContent) for (const rule of selectedConsumables(p,cat)) add(rule.key,0,"encounter",rule);
  if (includeContent && typeof encounter === "object") {
    for (const rule of encounterBonuses(db, encounter, encounter.allies)) add(rule.key, 0, "encounter", rule);
  }
  // Build also calls collect without an encounter while reconstructing its own stats.
  const titan = p.build ?? (encounter ? referenceTitan : undefined);
  if (includeContent && titan) {
    for (const kind of ["dmgBoost", "weakPoint"] as const) {
      const level = (kind === "weakPoint" ? titan.weakPointLevel : titan.damageBoostLevel) ?? 0;
      const rule = titanRule(cat, kind, level);
      if (rule) add(rule.key, level, "encounter", rule);
    }
  }
  if (includeContent && encounter) {
    const { rule, enabled } = encounterSerum(db, p.content, typeof encounter === "object" ? encounter.mode : encounter);
    if (enabled && rule) add(rule.key, 0, "encounter", rule);
  }
  if (includeContent && p.content?.mentor && db.content && encounter)
    add(db.content.mentor.key,0,"encounter",{...db.content.mentor,othersOnly:false});
  if (includeContent && encounter === "oow" && db.content) {
    for (const {rule} of selectedDrops(p,db,includeOow)) {
      if (rule.stat === "critRate") add("OoW",0,"encounter",{...rule,group:oowCritKey});
      else add(rule.key,0,"encounter",rule.team ? {...rule,othersOnly:false} : rule);
    }
  } else if (includeContent && includeOow && !db.content && db.critPresets?.oow?.bonus) {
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
  const bonuses = weaponBonuses(p, cat, db, includeContent && typeof encounter === "object" && encounter.mode !== "fce");
  for (const [index, w] of bonuses.entries()) {
    if (!w.id) continue;
    const source = "weapon/" + w.id;
    const slot = "w" + index;
    include(source, w.stars, slot, {
      weaponForm: elements[index],
      extra: includeContent && owner.activeSlot === index ? w.extra : [],
    });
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
  if (owner.role && (owner.role !== "balance" || new Set(weaponRoles.filter(Boolean)).size === 3)) {
    const source = "role/" + owner.role;
    for (const rule of db.rules[source] ?? []) add(source, 0, "role", rule);
  }
  for (const r of resonances) {
    if (!r.attackPercent) continue;
    add("weapon/" + r.sourceId, 0, "resonance", {
      skillIcon: r.icon || undefined,
      skillName: r.name,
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
export function incomingBuff(s: BuffSource) {
  return s.slot === "encounter" && !!s.rule.team;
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
    if (row.state !== "active" || row.rule.stat !== stat || (row.owner.id === target && !incomingBuff(row))) continue;
    const prior = baseline.get(buffStackGroup(row)) ?? 0;
    const gain = row.amount - prior;
    if (gain <= 0) continue;
    parts.allies.sum += gain;
    parts.allies.lines.push({ row, gain, baseline: prior });
  }
  return parts;
}

type DamageGroup = ReturnType<typeof evaluateBuffs>["groups"][number];
// Only additive damage bonuses have a nominal percentage directly comparable to damage gain.
export function stackingComparison(
  result: ReturnType<typeof calculate>,
  row: BuffLine,
  factor: number | null,
) {
  if (row.state !== "active" || row.amount <= 0 || factor === null || !Number.isFinite(factor)) return null;
  const key = damageGroupKey(row);
  const group = result.groups.find(g => g.key === key);
  if (!group) return null;
  const base = key === "elemental/build" ? (result.fighter.buildDamage ?? 0) * 100 : 0;
  const other = base + group.sum - row.amount;
  const gain = (factor - 1) * 100;
  // Removing a source can also remove linked effects. Do not attribute those to stacking.
  if (other <= -100 || Math.abs(gain - row.amount * 100 / (100 + other)) > 1e-6) return null;
  return { other, gain, change: Math.abs(other) < 1e-8 ? 0 : (gain / row.amount - 1) * 100 };
}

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
// Synthesis belongs to the weapon. Resonance belongs to the loadout,
// even when one weapon supplies its source file.
export function equipmentSlot({ owner, source, slot, rule }: BuffSource) {
  if (slot === "resonance") return { key: JSON.stringify([slot, owner.id]), kind: slot, index: 0, source: slot };
  if (slot === "encounter") return { key: JSON.stringify([slot,owner.id,source]), kind: slot, index: 0, source };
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
// A zero hit is a real −100% loss. A zero comparison hit has no relative gain.
function relativeGain(after: number, before: number) {
  if (before <= 0) return null;
  const factor = after / before;
  return Number.isFinite(factor) ? factor : null;
}

export function impactText(factor: number | null) {
  if (factor === null || !Number.isFinite(factor)) return "—";
  const percent = Number(((factor - 1) * 100).toFixed(1));
  return (percent > 0 ? "+" : "") + percent + "%";
}
// Lock in each player's share of the enemy RES cap before measuring contributions.
// A real equipment change solves the whole team again and can promote later sources.
function assignShred(rows: BuffLine[], limit: number) {
  // evaluateBuffs keeps the source order from Comp, but collect() discovers traits
  // after weapons and interleaves each weapon with its matrices.
  const owners = new Map<string, BuffLine[]>();
  for (const row of rows) {
    if (row.state !== "active" || row.rule.stat !== "shred") continue;
    // The limit is already net of penalties. Allocate the positive sources
    // against their gross budget even when a penalty appears in a later row.
    if (row.amount < 0) limit -= row.amount;
    const list = owners.get(row.owner.id) ?? [];
    list.push(row);
    owners.set(row.owner.id, list);
  }
  const priority = (row: BuffLine) => {
    const { kind, index } = equipmentSlot(row);
    return ({ trait: 0, weapon: 10, matrix: 20, relic: 30 }[kind] ?? 40) + (index || 0);
  };
  const shares = new Map<string, number>();
  for (const list of owners.values()) {
    for (const row of list.sort((a, b) => priority(a) - priority(b))) {
      const applied = Math.min(limit, row.amount);
      shares.set(row.id, applied);
      if (applied > 0) limit -= applied;
    }
  }
  return shares;
}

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
        candidate.credited.filter(row => row.state === "active" && !removed.has(row.id) &&
          !(row.weakPointSourceId && removed.has(row.weakPointSourceId))),
        db.caps,
        result.critTarget,
        candidate.fighter,
      )))
    : undefined;
  const withoutMultiplier = without
    ? without.multiplier * resistanceImpact(result.resistance, without.ignore, without.shred).factor
    : result.multiplier;
  const factor = without ? relativeGain(result.multiplier, withoutMultiplier) : 1;
  const baseline = without ?? result;
  return {
    factor,
    withoutMultiplier,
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

// Starting with the slot removed, restore its active effects in source order.
// Round cumulative gains, then subtract adjacent totals so even the displayed
// tenths sum to the slot gain (including caps and multiplicative interactions).
function slotContributions(result: ReturnType<typeof calculate>, rows: BuffLine[], db: BuffCatalog, impact: ReturnType<typeof effectImpact>) {
  const { factor, withoutMultiplier } = impact;
  const sources = rows.filter(row => row.state === "active" &&
    !["unknown", "hitIgnore", "shieldIgnore", "enemyAtk"].includes(row.rule.stat));
  let previous = 0;
  return sources.map((row, i) => {
    const remaining = sources.slice(i + 1);
    if (factor === null) return { row, gain: null };
    // Compare each partial loadout directly to the empty slot, even if the full hit is zero.
    const cumulative = remaining.length
      ? effectImpact(result, remaining, db).withoutMultiplier / withoutMultiplier
      : factor;
    const tenths = Math.round(Number(((cumulative - 1) * 100).toFixed(1)) * 10);
    const gain = (tenths - previous) / 10;
    previous = tenths;
    return { row, gain };
  });
}

export function slotBreakdown(
  result: ReturnType<typeof calculate>,
  target: string,
  db: BuffCatalog,
  mode: ImpactMode = "slot",
  cat?: BuildCatalog,
) {
  // Only the weapon comparison swaps Titan levels. The team, Solo and
  // individual effect rows always use the gear that was actually imported.
  const weak = result.rows.find(row => row.weakPointWeapon && row.state === "active");
  const boost = result.rows.find(row => row.rule.key === "encounter/titan/dmgBoost" && row.state === "active");
  const alternative = weak && cat && titanRule(cat, "dmgBoost", weak.level + (boost?.level ?? 0));
  const buildBase = 100 * (1 + (result.fighter.buildDamage ?? 0));
  const provider = weak?.weakPointWeapon;
  const providerSlot = weak && alternative && provider && equipmentSlot({
    ...weak, owner: provider.owner, slot: "w" + provider.index, source: "weapon/" + provider.owner.weapons[provider.index],
  });
  const groups = new Map<string, Slot & { parts: Map<string, SlotPart> }>();
  const owners = new Map(
    [target, ...result.rows.map((s) => s.owner.id).filter((id) => id !== target)].map((id, i) => [
      id,
      i,
    ]),
  );
  const kinds = ["weapon", "matrix", "trait", "relic", "role", "resonance"];
  for (const row of result.rows) {
    const source = row === weak && providerSlot ? providerSlot : equipmentSlot(row);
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
    const credited = providerSlot?.key === slot.key && weak && alternative && provider
      ? {
          row: weak, alternative, owner: provider.owner, boost,
          factor: (buildBase + weak.amount + (boost?.amount ?? 0)) / (buildBase + alternative.pct),
        } : undefined;
    const ownRows = credited ? rows.filter(row => row !== credited.row) : rows;
    const impact = effectImpact(result, ownRows, db);
    const factor = impact.factor === null ? null : impact.factor * (credited?.factor ?? 1);
    const contributions = slotContributions(result, ownRows, db, impact);
    if (credited && factor !== null && impact.factor !== null) {
      const gain = Number(((factor - 1) * 100).toFixed(1)) - Number(((impact.factor - 1) * 100).toFixed(1));
      contributions.push({ row: credited.row, gain: Number(gain.toFixed(1)) });
    }
    return {
      ...slot,
      ownerId: credited?.owner.id ?? first.owner.id,
      weakPointCredit: credited,
      first,
      rows,
      parts,
      unresolved: rows.every((row) => row.rule.conflict || row.rule.stat === "unknown"),
      ...impact,
      factor,
      contributions,
    };
  }).sort(
    (a, b) =>
      Number(a.kind === "reaction") - Number(b.kind === "reaction") ||
      Number(a.kind === "encounter") - Number(b.kind === "encounter") ||
      owners.get(a.ownerId)! - owners.get(b.ownerId)! ||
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
  "oow",
  "exceptions",
] as const;
const families = {
  final: damageFamilies,
  elemental: [...damageFamilies.map((f) => (f === "normal" ? ("untyped" as const) : f)), "titan"],
  taken: ["finalDebuff", "elementalDebuff", "activeRelicDebuff", "fce"],
} as const;

function damageFamily({
  rule,
  damageColumn,
}: BuffLine): (typeof families)[keyof typeof families][number] {
  const module = damageColumn?.split("::")[0];
  if (rule.key.startsWith("encounter/titan/")) return "titan";
  if (rule.stat === "taken") {
    if (module === "ModuleExtraType_Wormhole") return "fce";
    if (module === "ModuleExtraType_CardActive") return "activeRelicDebuff";
    return rule.elements?.length ? "elementalDebuff" : "finalDebuff";
  }
  switch (module) {
    case "ModuleExtraType_Wormhole":
      return "oow";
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
  }).filter(part => part.family !== "titan" || part.groups.length);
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
  // An empty array indicates an imported build with no stats for this element.
  profiles: MultiplierFighter[] = [referenceFighter],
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
          !s.rule.reaction && (!grouped || !s.rule.soloOnly) && (!s.rule.requiresWound || wounded) &&
          (!s.rule.requiresReaction || fusions.some(f => f.rule.key === s.rule.requiresReaction &&
            (settings[settingId(f)] ?? 1) > 0)),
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
    const effects = charged(grouped ? pool : pool.filter(s => !incomingBuff(s)), grouped);
    const fighters = profiles?.length ? profiles : [undefined];
    return fighters.map(fighter => evaluateBuffs(
      effects, target, element, settings, db.caps, hitType, critTarget, fighter,
    ));
  }
  const candidates = variants(sources, teamPlay);
  const total = strongest(candidates);
  const shredShares = assignShred(total.rows, total.shred);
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
    beforeResFactor: uncutImpact.factor,
    beforeCritFactor: uncut.projection.critFactor,
    res: relativeGain(impact.factor, uncutImpact.factor),
    crit: relativeGain(total.projection.critFactor, uncut.projection.critFactor),
    factor: relativeGain(hit.amount, uncutHit),
    otherTeam: relativeGain(uncutHit, soloHit),
  };
  return {
    ...total,
    alliedCuts,
    hit: { ...hit, solo: soloHit, factor: relativeGain(hit.amount, soloHit) },
    shredShares,
    candidates: candidates.map(({ rows, fighter, shred }) => {
      const shares = rows === total.rows ? shredShares : assignShred(rows, shred);
      return {
        fighter,
        credited: rows.map(row => shares.has(row.id) ? { ...row, amount: shares.get(row.id)! } : row),
      };
    }),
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
    team: relativeGain(multiplier, soloMultiplier),
  };
}
