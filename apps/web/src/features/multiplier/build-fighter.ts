import { evaluateBuffs, MULTIPLIER_FIGHTER, type BuffCatalog, type BuffSource, type MultiplierFighter } from "@tof-hub/game-domain";
import { buildCombatDraft, combatRates, elementTotalAttack, elementTotalDamagePercent, equippedTitanLevel, rollValueElement, universalAttack } from "../build/model";
import { CAPTURE_ELEMENT_ATTRIBUTES } from "../build/capture-attributes";
import type { BuildCatalog, BuildDraft } from "../build/types";
import { collect, player, type Player } from "./model";
import { consumableRules } from "./content";
import { TITAN_STATS } from "../titan-calculator/model";

// The Build card already includes equipped percentages. Strip the matched passive
// contributions once, before changing the loadout or resolving stronger team copies.
// Temporary ATK% is already removed by draftFromCapture. Wound and hit conditions
// change a hit, not the values on the character sheet.
function sheetSources(sources: BuffSource[], draft: BuildDraft) {
  const buffs = draft.captureSource?.capture.buffs?.records ?? [];
  const recorded = new Set(buffs.map(buff => buff.definition.replace(/^Default__|_C$/g, "").toLowerCase()));
  return sources.filter(({rule}) => {
    if (rule.requiresWound || rule.hitType || rule.reaction || rule.othersOnly) return false;
    if (!["atk", "critRate", "critDamage", "flatAtk"].includes(rule.stat)) return false;
    if (rule.event || rule.position || rule.defaultOff) {
      if (rule.stat === "atk" || rule.stat === "flatAtk") return false;
      return rule.links?.some(([, , file]) => recorded.has(file.replace(/\.json$/i, "").toLowerCase()));
    }
    return true;
  });
}

/** Store only numeric combat inputs on each player. No file, account or inventory is retained. */
export function playerFromBuild(id: string, name: string, saved: BuildDraft, cat: BuildCatalog, db: BuffCatalog, gear = saved.gear): Player {
  const consumables: Record<string,string> = {};
  const remaining = saved.consumables?.map((id,index) => {
    const group = cat.consumables[index];
    const item = id && group?.items.find(entry => entry.id === id);
    if (!group || !item || !consumableRules(group.id,item,cat).length) return id;
    consumables[group.id] = id;
    return "";
  });
  // Reconcile previously materialized Build totals before adding editable sources.
  const draft = buildCombatDraft({...saved,consumables:remaining}, cat);
  const result = player(id, draft.profile.name || name, draft);
  result.markWeaponId = saved.markWeaponId || undefined;
  const element = rollValueElement(buildCombatDraft(saved,cat), cat);
  const native = cat.reference.titanGrowth.universalAttackElements;
  const file = draft.captureSource?.kind === "file" ? draft.captureSource.capture : undefined;
  const capture = file?.combat;
  const gearKnown = !file || (file.availability.gearLoadout?.state === "received"
    && file.gear.length === draft.gear.filter(piece => piece.equipped).length);
  const usable = (key: string) => {
    if (!capture) return true;
    const fields = CAPTURE_ELEMENT_ATTRIBUTES[key as keyof typeof CAPTURE_ELEMENT_ATTRIBUTES];
    return fields && (capture.attackBase[fields[1]] ?? 0) > 0 && (capture.attack[fields[0]] ?? 0) > 0;
  };
  const bases = draft.combat.elements.filter(row => native.includes(row.id) && usable(row.id)).map(row => row.attack);
  result.baseAtk = Math.max(0, ...bases) || undefined;
  result.maxHp = draft.combat.hp > 0 ? draft.combat.hp : undefined;
  const sources = sheetSources(collect(result, cat, db), draft);
  result.content = {consumables};
  const shared = universalAttack(draft, cat);
  const universal = native.every(usable) && shared !== null && shared >= 0 ? shared : null;
  const rates = combatRates(draft, cat);
  const chance = capture && (capture.crit === null || capture.additionalCritRate === null) ? null : rates.total;
  const bonus = capture?.critDamage === null ? null : draft.combat.critDamage;
  const profiles: Record<string, MultiplierFighter[]> = {};
  const inherited: MultiplierFighter[] = [];
  const altered = elementTotalAttack(draft, cat, "Altered");
  for (const row of draft.combat.elements) {
    if (!native.includes(row.id) || !usable(row.id) || !(row.attack > 0)) continue;
    const personal = evaluateBuffs(sources, id, row.id, {}, db.caps);
    // A matching buff record alone does not prove it was already in CritDam.
    // Never strip rating-derived chance or the build's standard crit damage.
    const extraChance = draft.combat.additionalCritRate;
    const extraDamage = (bonus ?? 0) - MULTIPLIER_FIGHTER.critDamageBonus;
    const included = (pool: number, points: number) => points / 100 <= pool + 1e-6 ? points / 100 : 0;
    const profile = (base: number, percent: number, post: number): MultiplierFighter => ({
      flatAttack: base > personal.flatAtk ? base - personal.flatAtk : base,
      universalAttack: universal === null ? null : Math.min(universal, base),
      attackPercent: Math.max(0, percent - included(percent, personal.atk)),
      postPercentAttack: post,
      critChance: chance === null ? MULTIPLIER_FIGHTER.critChance : Math.max(0, chance - included(extraChance, personal.critRate)),
      critDamageBonus: bonus === null ? MULTIPLIER_FIGHTER.critDamageBonus : Math.max(0, bonus - included(extraDamage, personal.critDamage)),
    });
    // Match Build's selected duo, including the destination's Space Support and gear ATK%.
    const selected = {...draft, rv: {includeCrit: true, ...draft.rv, element: row.id}};
    const attack = elementTotalAttack(selected, cat, row.id);
    // The card shows the native total. Only the gear portion can be replaced by the duo partner's.
    const buildDamage = gearKnown ? elementTotalDamagePercent(selected, cat, row.id) : null;
    profiles[row.id] = [{
      ...profile(attack.attack, attack.percent, attack.foodAttack),
      buildDamage,
      ...(buildDamage !== null && buildDamage > row.damage ? {ownDamage: row.damage} : {}),
    }];
    // Altered copies a native total before duo inheritance. Food is added after the copy.
    const food = draft.combat.consumableStatsApplied?.postPercentElementAttack?.[row.id] ?? 0;
    inherited.push({
      ...profile(row.attack, row.attackPercent ?? 0, altered.support + food),
      // Build's Altered ATK copy does not transfer the native DMG% stat.
      buildDamage: 0,
      inherited: {element: row.id, added: altered.ownAdded ?? 0, percent: altered.percent, reference: 0},
    });
  }
  if (inherited.length && usable("Altered")) {
    const strongest = inherited.reduce((a, b) => a.flatAttack * (1 + a.attackPercent) >= b.flatAttack * (1 + b.attackPercent) ? a : b);
    const reference = (strongest.flatAttack * (1 + strongest.attackPercent) + (altered.ownAdded ?? 0))
      * (1 + altered.percent) + (strongest.postPercentAttack ?? 0);
    for (const variant of inherited) variant.inherited!.reference = reference;
    profiles.Altered = inherited;
  }
  result.build = {element, profiles, partialCrit: chance === null || bonus === null,
    weakPointLevel: equippedTitanLevel(gear, TITAN_STATS.weakPoint),
    damageBoostLevel: equippedTitanLevel(gear, TITAN_STATS.dmgBoost)};
  return result;
}
