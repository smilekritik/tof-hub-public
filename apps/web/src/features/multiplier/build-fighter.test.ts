import {readFileSync} from "node:fs";
import {describe, expect, it} from "vitest";
import {settingId, type BuffCatalog, type BuffSource} from "@tof-hub/game-domain";
import {draftFromCapture, refreshCapturedDraft} from "../build/capture-import";
import {buildCombatDraft, combatRates, elementTotalAttack, emptyDraft, gearElementStat, restoreDraft, universalAttack} from "../build/model";
import type {BuildCatalog} from "../build/types";
import {playerFromBuild} from "./build-fighter";
import {calculate, collect, effectImpact, player} from "./model";

function data(name: string) {
  return JSON.parse(readFileSync(new URL("../../../public/game-data/" + name + ".json", import.meta.url), "utf8"));
}
const cat: BuildCatalog = data("build-page");
const db: BuffCatalog = data("multiplier");

describe("Build fighter", () => {
  it("imports Weak Point from decoded .tofbuild gear and keeps later edits from Build", async () => {
    const {capture, digest} = structuredClone(cat.demoDraft.captureSource!);
    const mapping = data("capture-card-map"), temporary = data("temporary-attack-effects");
    const rare = capture.gear.find(g => g.itemId === "Helmet_red")!.stats.find(s => s.attribute === "uncommon_5")!;
    rare.tag = "CommonWeaknessIncreaseInjury_Lv3";
    rare.value = 3;
    const file = draftFromCapture(capture, cat, mapping, "en", digest, temporary);
    const imported = playerFromBuild("me", "DD", file, cat, db);
    expect(imported.build?.weakPointLevel).toBe(3);
    const ordinary = playerFromBuild("me", "DD", {
      ...file, gear: file.gear.map(piece => ({ ...piece, rareLevel: 0 })),
    }, cat, db);
    for (const [element, profiles] of Object.entries(imported.build!.profiles)) {
      expect(profiles[0].buildDamage).toEqual(ordinary.build!.profiles[element][0].buildDamage);
    }
    const stored = restoreDraft(JSON.parse(JSON.stringify(file)), cat)!;
    stored.gear.find(g => g.rareId === "CommonWeaknessIncreaseInjury")!.rareLevel = 1;
    const refreshed = await refreshCapturedDraft(stored, cat, "en", {mapping, temporary});
    const edited = playerFromBuild("me", "DD", refreshed, cat, db, stored.gear);
    expect(edited.build?.weakPointLevel).toBe(1);
    const sources = collect(edited, cat, db, false, {mode:"fce",wave:1,weak:true,allies:0});
    expect(sources.find(s => s.rule.requiresWeakPoint)?.rule.pct).toBe(3);
  });

  it("rebuilds a stale browser capture and matches the file and Build totals by element", async () => {
    const {capture, digest} = cat.demoDraft.captureSource!;
    const mapping = data("capture-card-map"), temporary = data("temporary-attack-effects");
    const file = draftFromCapture(capture, cat, mapping, "en", digest, temporary);
    const stored = restoreDraft(JSON.parse(JSON.stringify(file)), cat)!;
    stored.combat.crit = 1;
    stored.combat.elements[0]!.attack = 1;
    const refreshed = await refreshCapturedDraft(stored, cat, "en", {mapping, temporary});
    const me = playerFromBuild("me", "DD", file, cat, db);
    expect(playerFromBuild("me", "DD", refreshed, cat, db)).toEqual(me);
    const sources = collect(me, cat, db);
    const draft = buildCombatDraft(file, cat);
    expect(me.maxHp).toBe(draft.combat.hp);
    expect(me.build!.profiles).toHaveProperty("Altered");
    const gearFlame = gearElementStat(draft, cat, "Flame", "Damage %");
    expect(gearFlame).toBeGreaterThan(gearElementStat(draft, cat, "Physical", "Damage %"));
    const physical = draft.combat.elements.find(row => row.id === "Physical")!.damage;
    const flame = draft.combat.elements.find(row => row.id === "Flame")!.damage;
    const inherited = physical - gearElementStat(draft, cat, "Physical", "Damage %") + gearFlame;
    expect(me.build!.profiles.Physical![0]!.ownDamage).toBeCloseTo(physical, 6);
    expect(me.build!.profiles.Physical![0]!.buildDamage).toBeCloseTo(inherited, 6);
    expect(me.build!.profiles.Flame![0]!.buildDamage).toBeCloseTo(flame, 6);
    expect(me.build!.profiles.Flame![0]!.ownDamage).toBeUndefined();
    expect(me.build!.profiles.Altered![0]!.buildDamage).toBe(0);
    for (const element of Object.keys(cat.elementIcons)) {
      const variants = me.build!.profiles[element]!;
      const solo = calculate(sources, me.id, element, {}, db, 0, false, false, "general", {resistance: 0}, variants);
      const expected = elementTotalAttack({...draft, rv: {element, includeCrit: true}}, cat, element);
      expect(solo.fighter.universalAttack).toBeCloseTo(universalAttack(draft, cat)!, 5);
      expect(solo.projection.attack).toBeCloseTo(expected.total, 5);
      if (element === "Physical") expect(solo.hit.buildDamageFactor).toBeCloseTo(1 + inherited, 6);
      if (element === "Flame") expect(solo.hit.buildDamageFactor).toBeCloseTo(1 + flame, 6);
      expect(solo.projection.critChance).toBeCloseTo(Math.min(1, combatRates(draft, cat).total!), 6);
      expect(solo.projection.critBonus).toBeGreaterThanOrEqual(draft.combat.critDamage);
      expect(solo.team).toBeCloseTo(1);
    }
    const element = me.build!.element;
    const variants = me.build!.profiles[element]!;
    const before = calculate(sources, me.id, element, {}, db, 0, false, false, "general", undefined, variants);
    const matrix = before.rows.find(row => row.state === "active" && row.source.startsWith("matrix/") && row.rule.stat === "atk")!;
    const after = calculate(sources, me.id, element, {[settingId(matrix)]: 0}, db, 0, false, false, "general", undefined, variants);
    expect(before.projection.attack - after.projection.attack).toBeCloseTo(before.projection.baseAttack * matrix.amount / 100);
    expect(effectImpact(before, [matrix], db).factor).toBeCloseTo(before.multiplier / after.multiplier);
  });

  it("compares hits after each side's actual RES and crit RES, applying Build DMG% once", () => {
    const fighter = {flatAttack: 10000, universalAttack: null, attackPercent: .5, critChance: .8, critDamageBonus: .5, buildDamage: .2};
    const sources: BuffSource[] = (["shred", "critShred", "elemental"] as const).map(stat => ({
      source: "weapon/test", level: 1, slot: stat,
      owner: {id: "ally", weapons: [], weaponRoles: [], elements: [], role: ""},
      rule: {key: stat, group: stat, stat, pct: 20, en: "", ru: "", team: true},
    }));
    const out = calculate(sources, "me", "Frost", {}, db, 50, false, true, "general", {resistance: 30}, [fighter]);
    // At 50% initial RES, reducing the defense stat by 20% leaves 80/(100+80) mitigation.
    expect(out.hit.solo).toBeCloseTo(15000 * 1.2 * 1.25 * .5);
    expect(out.hit.meanCrit).toBeCloseTo(1.35);
    expect(out.hit.beforeResFactor).toBeCloseTo(1.2 * 1.35 * 1.2);
    expect(out.hit.beforeRes).toBeCloseTo(15000 * 1.2 * 1.35 * 1.2);
    expect(out.hit.retained).toBeCloseTo(100 / 180);
    expect(out.hit.amount).toBeCloseTo(15000 * 1.2 * 1.35 * 1.2 * 100 / 180);
    expect(out.hit.perAttack).toBeCloseTo(1.2 * 1.35 * 1.2 * 100 / 180);
    expect(out.hit.factor).toBeCloseTo(out.team!);
    expect(out.alliedCuts.res).toBeCloseTo(200 / 180);
    expect(out.alliedCuts.crit).toBeCloseTo(1.35 / 1.25);
    expect(out.alliedCuts.otherTeam).toBeCloseTo(1.2);
    expect(out.alliedCuts.factor! * out.alliedCuts.otherTeam!).toBeCloseTo(out.team!);
    const capped = calculate(sources, "me", "Frost", {}, db, 0, false, true, "general", {resistance: 30}, [{...fighter, critChance: 1.4}]);
    expect(capped.alliedCuts.factor).toBe(1);
    const own = {...sources[0]!, owner: {...sources[0]!.owner, id: "me"}, rule: {...sources[0]!.rule, pct: 10}};
    const replaced = calculate([...sources, own], "me", "Frost", {}, db, 50, false, true, "general", {resistance: 30}, [fighter]);
    expect(replaced.alliedCuts.res).toBeCloseTo(190 / 180);
    expect(replaced.alliedCuts.otherTeam).toBeCloseTo(1.2);
    expect(calculate([], "me", "Frost", {}, db).hit.factor).toBe(1);
  });

  it("uses only the shared base for Coco and caps crit after subtracting target resistance", () => {
    const draft = emptyDraft(cat);
    draft.enemyLevel = cat.demoDraft.enemyLevel;
    draft.combat.crit = cat.reference.critFormula.denominators[draft.enemyLevel]! * 1.1;
    draft.combat.additionalCritRate = .06;
    draft.combat.critDamage = .73;
    draft.gear[0]!.equipped = true;
    draft.gear[0]!.rows = [{type: "Frost Attack", value: 12000, beforeTitan: null}];
    for (const row of draft.combat.elements) {
      row.attack = row.id === "Frost" ? 48000 : 36000;
      row.attackPercent = .8;
    }
    const me = playerFromBuild("me", "DD", draft, cat, db);
    const ally = player("ally", "Support");
    const owner = {id: ally.id, weapons: [], weaponRoles: [], elements: [], role: ""};
    const effects: BuffSource[] = (["common", "atk", "critRate"] as const).map(stat => ({
      source: "matrix/test", level: 3, slot: stat, owner,
      rule: {key: stat, group: stat, stat, pct: 20, en: "", ru: "", team: true},
    }));
    const out = calculate(effects, me.id, "Frost", {}, db, 0, false, true, "general", {resistance: 30}, me.build!.profiles.Frost);
    expect(out.projection.referenceAttack).toBeCloseTo(48000 * 1.8);
    expect(out.projection.attack).toBeCloseTo((48000 + 36000 * .2) * 2);
    expect(out.projection.critChance).toBe(1);
    expect(out.projection.excessCrit).toBeCloseTo(6);
    expect(out.projection.critFactor).toBeCloseTo(1.73 / (1 + .86 * .73));
    expect(out.solo.multiplier).toBeCloseTo(1);
    expect(out.team).toBeCloseTo(out.projection.attackFactor * out.projection.critFactor);
    expect(effectImpact(out, [out.rows[0]!], db).attackGain).toBe(14400);
    expect(effectImpact(out, [out.rows[1]!], db).attackGain).toBe(11040);
  });

  it("allows a native ATK buff to change the Altered source and only credits the difference", () => {
    const draft = emptyDraft(cat);
    for (const row of draft.combat.elements) row.attack = row.id === "Frost" ? 50000 : row.id === "Altered" ? 52000 : 48000;
    const me = playerFromBuild("me", "DD", draft, cat, db);
    const effect: BuffSource = {
      source: "weapon/test", level: 1, slot: "w0",
      owner: {id: "ally", weapons: [], weaponRoles: [], elements: [], role: ""},
      rule: {key: "volt", group: "volt", stat: "atk", pct: 10, elements: ["Volt"], team: true, en: "", ru: ""},
    };
    const out = calculate([effect], me.id, "Altered", {}, db, 0, false, true, "general", undefined, me.build!.profiles.Altered);
    expect(out.fighter.inherited?.element).toBe("Volt");
    expect(out.rows[0].statElement).toBe("Volt");
    expect(out.projection.referenceAttack).toBe(52000);
    expect(out.projection.attack).toBeCloseTo(54800);
    expect(out.solo.multiplier).toBe(1);
    expect(effectImpact(out, out.rows, db).attackGain).toBe(2800);

    const withFood = me.build!.profiles.Altered!.map(profile =>
      profile.inherited?.element === "Volt" ? {...profile, postPercentAttack: 3000} : profile);
    const food = calculate([effect], me.id, "Altered", {}, db, 0, false, true, "general", undefined, withFood);
    expect(food.projection.attack).toBeCloseTo(57800);
    expect(food.solo.multiplier).toBe(1);
    expect(effectImpact(food, food.rows, db).attackGain).toBe(5800);
  });
});
