import { z } from "zod";

// Allowlist the numeric inputs used by the calculator. Raw captures, profile
// addresses, browser revisions and inventory identifiers never enter the link.
const label = z.string().max(180);
const id = z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/);
const element = z.enum(["Frost", "Physical", "Volt", "Flame", "Altered"]);
const number = z.number().min(-1e12).max(1e12);
const rank = z.int().nonnegative().max(10000);
const fighter = z.object({
  flatAttack: number, universalAttack: number.nullable(), attackPercent: number,
  critChance: number, critDamageBonus: number, buildDamage: number.nullish(),
  ownDamage: number.optional(), postPercentAttack: number.optional(),
  inherited: z.object({ element, added: number, percent: number, reference: number }).optional(),
});
const content = z.object({
  mentor: z.boolean().optional(), mentorGift: z.boolean().optional(), autoFood: z.boolean().optional(),
  otherSerum: z.enum(["world", "bygone", "sequential", "fce", "void"]).optional(),
  support: z.array(label).max(16).optional(),
  consumables: z.record(id, label).optional(),
  oow: z.record(z.string().regex(/^\d+$/), label).optional(),
  custom: z.record(z.string().regex(/^[1-9]\d*$/), z.object({
    stat: z.enum(["final", "elemental", "taken", "elementTaken", "atk", "common", "flatAtk", "postAtk",
      "critRate", "critDamage", "critShred", "critIgnore", "ignore", "shred"]),
    value: number.min(-1e9).max(1e9).refine(n => n !== 0), module: label.optional(),
  })).optional(),
});
const piece = z.object({ id: label, stars: rank, level: rank });
const player = z.object({
  markWeaponId: id.optional(), bygoneStars: z.record(id, z.int().min(0).max(3)).optional(),
  id, name: label, linkedId: id.optional(), activeSlot: z.int().min(0).max(2).optional(),
  traitId: label, traitPoints: rank, maxHp: number.optional(), baseAtk: number.optional(),
  synthesis: z.array(z.object({id: label, stage: rank})).max(32),
  weapons: z.array(piece.extend({
    element: label.optional(), skills: z.array(label).max(16).optional(), mode: label.optional(),
    matrices: z.array(piece).length(4),
  })).length(3),
  relics: z.array(z.object({id: label, stars: rank})).length(2),
  content: content.optional(),
  build: z.object({
    element: label, partialCrit: z.boolean(), weakPointLevel: rank.optional(), damageBoostLevel: rank.optional(),
    profiles: z.partialRecord(element, z.array(fighter).min(1).max(8)),
  }).optional(),
});
const preset = z.enum(["", "comp4", "comp8"]);
const settingKey = z.string().max(1024).refine(key => {
  if (!key.startsWith("[")) return /^[a-zA-Z0-9_./-]+$/.test(key);
  try {
    const parts = JSON.parse(key);
    return Array.isArray(parts) && typeof parts[0] === "string" && typeof parts[1] === "string";
  } catch { return false; }
});

export const MultiplierShareSchema = z.object({
  view: z.enum(["category", "type", "slot"]),
  impactMode: z.enum(["slot", "requirement", "character"]),
  hit: z.enum(["general", "skill", "discharge"]),
  squad: z.object({
    players: z.array(player).min(1).max(32), target: id, element,
    enemy: preset, manualRes: z.boolean().optional(), critEnemy: preset.optional(), custom: label, customCrit: label.optional(),
    settings: z.record(settingKey, number.nonnegative()), grievous: z.boolean().optional(),
    other: z.object({
      mode: z.enum(["bygone", "fce"]).optional(), wave: rank.optional(), crew: rank.optional(),
      weak: z.boolean().optional(), weakElement: element.optional(),
    }).optional(),
  }),
});
