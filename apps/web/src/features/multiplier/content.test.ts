import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { MULTIPLIER_FIGHTER, settingId, type BuffCatalog } from "@tof-hub/game-domain";
import { buildCombatDraft, elementTotalAttack, emptyDraft } from "../build/model";
import type { BuildCatalog } from "../build/types";
import { availableDrops, selectedDrops } from "./content";
import { playerFromBuild } from "./build-fighter";
import { applyDefaultConsumables, calculate, collect, player, presetLineup, slotBreakdown, type Player } from "./model";
import { visibleCustomSlots } from "./custom-buffs";
import { focusPlayer, type Squad } from "./saved-squad";
import { PRESET_LIST } from "../comp/presets";

function data(name: string) {
  return JSON.parse(
    readFileSync(new URL("../../../public/game-data/" + name + ".json", import.meta.url), "utf8"),
  );
}
const cat: BuildCatalog = data("build-page"),
  db: BuffCatalog = data("multiplier");
const drops = db.content!.drops;
const key = (name: string) => drops.find((x) => x.rule.skillName?.en === name)!.rule.key;
// Isolate content rules from the reference fighter’s Titan gear.
const member = (id: string, oow: Record<number, string>): Player => ({
  ...player(id, id), content: { oow }, build: { element: "Frost", profiles: {}, partialCrit: true, weakPointLevel: 0 },
});

describe("content buffs", () => {
  it("moves encounter effects with the main position and keeps personal food and toggles on their owner", () => {
    const team = presetLineup(PRESET_LIST.find(p => p.server === "standard" && p.name_en === "Frost" && p.mode === 4)!, cat, db);
    const old = team.players.find(p => p.id === team.target)!;
    const next = player("next", "Next");
    next.weapons[0].id = "king";
    next.weapons[1].id = "ruby";
    next.content = { consumables: { food: "manual" } };
    const custom = { 1: { stat: "critDamage", value: 15 } } as const;
    old.content!.custom = custom;
    const toggle = (id: string, key: string) => JSON.stringify([id, "encounter", "encounter/" + key]);
    const squad: Squad = { ...team, enemy: "comp4", custom: "0", players: [old, next],
      settings: { [toggle(old.id, "mentor")]: 0, [toggle(old.id, "food/a")]: 0 } };
    const focused = focusPlayer(squad, next.id, cat, db);
    const main = focused.players[1];
    expect(focused.element).toBe("Flame");
    expect(main.content).toMatchObject({ mentor: true, custom, consumables: { food: "manual" } });
    expect(main.content?.support).toHaveLength(2);
    expect(selectedDrops(main, db, true).filter(d => d.rule.stat === "elemental")
      .map(d => d.rule.elements)).toEqual([["Flame"], ["Flame"]]);
    expect(focused.settings).toEqual({ [toggle(next.id, "mentor")]: 0, [toggle(old.id, "food/a")]: 0 });
    expect(focused.players[0].content?.mentor).toBeUndefined();
    expect(focused.players[0].content?.consumables).toEqual(old.content?.consumables);
    expect(focusPlayer(focused, next.id, cat, db, focused.players, "Physical").element).toBe("Physical");
  });

  it("keeps solo resonance and personal drops but excludes incoming bonuses when alone", () => {
    const dd = player("me", "me");
    dd.weapons[0].id = "king";
    dd.weapons[1].id = "ruby";
    dd.content = { mentor: true, support: [key("Squad Support I"), key("Squad Support II")] };
    const sources = collect(dd, cat, db, true, "oow").filter(s => ["role", "encounter"].includes(s.slot));
    const alone = calculate(sources, dd.id, "Flame", {}, db);
    expect(alone.damage.final).toBeCloseTo(1.1);
    expect(alone.team).toBeCloseTo(1);
    expect(alone.critRate).toBe(60);
    expect(alone.atk).toBe(0);
    const group = calculate(sources, dd.id, "Flame", {}, db, 0, false, true);
    expect(group.damage.final).toBeCloseTo(1.5 * 1.15);
    expect(group.atk).toBe(10);
  });

  it("adds Bygone to the ordinary weakness column but multiplies FCE separately", () => {
    const dd = member("me", {});
    dd.content = { custom: { 1: { stat: "elementTaken", module: "NoModule", value: 10 } } };
    const run = (mode: "bygone" | "fce", wave: number, crew?: number, weak = true) =>
      calculate(collect(dd, cat, db, false, { mode, wave, weak, allies: 3, crew }), "me", "Frost", {}, db, 0, false, true);
    expect(run("bygone", 0).damage.taken).toBeCloseTo(1.15);
    expect(run("bygone", 0).damage.final).toBe(1);
    expect(run("fce", 0).damage.taken).toBeCloseTo(1.1);
    expect(run("fce", 1).damage.taken).toBeCloseTo(2.2);
    expect(run("fce", 2).damage.taken).toBeCloseTo(3.3);
    expect(run("fce", 4).damage.taken).toBeCloseTo(5.5);
    expect(run("fce", 4, 3, false).damage.taken).toBeCloseTo(1.1);
    expect(run("fce", 1).damage.final).toBeCloseTo(1.15);
    expect(run("fce", 1).solo.final).toBe(1);
    expect(run("fce", 1, 1).damage.final).toBeCloseTo(1.05);
    expect(run("fce", 1, 0).damage.final).toBe(1);
    expect(run("fce", 1, 9).damage.final).toBeCloseTo(1.15);
  });

  it("offers a third custom buff when space permits and keeps its effect when changing modes", () => {
    const dd = player("me", "me");
    const buff = { stat: "final", value: 10 } as const;
    const custom = { 1: buff, 2: buff };
    expect(visibleCustomSlots(custom)).toEqual([1, 2, 3]);
    expect(visibleCustomSlots(Object.fromEntries(Array.from({ length: 10 }, (_, i) => [i+1, buff])))).toHaveLength(11);
    dd.content = { custom: { ...custom, 3: buff } };
    expect(visibleCustomSlots(dd.content.custom)).toEqual([1, 2, 3, 4]);
    expect(visibleCustomSlots({ 1: buff, 3: buff })).toEqual([1, 2, 3]);
    expect(calculate(collect(dd, cat, db), dd.id, "Frost", {}, db).multiplier).toBeCloseTo(1.1 ** 3);
  });

  it("maxes synthesis in standard Comp presets and transfers it to the calculator", () => {
    for (const preset of PRESET_LIST.filter(p => p.server === "standard")) {
      const { players } = presetLineup(preset, cat, db);
      for (const [index, member] of players.entries()) {
        for (const slot of preset.players[index].weapons) {
          for (const [id, stars] of [[slot.id, slot.stars], [slot.id2, slot.stars2]] as const) {
            if (id && cat.synthesis.ids.includes(id)) expect(stars).toBe(6 + cat.synthesis.maxStage);
          }
        }
        const ids = member.weapons.map(w => w.id).filter(id => cat.synthesis.ids.includes(id));
        expect(member.synthesis).toEqual(ids.map(id => ({ id, stage: cat.synthesis.maxStage })));
      }
    }
  });

  it("uses Ranking damage and one reference Weak Point for every Comp lineup", () => {
    for (const preset of PRESET_LIST.filter(p => p.server === "standard")) {
      const { players, target, element } = presetLineup(preset, cat, db);
      const mode = preset.mode === 4 ? "oow" : "raid";
      const pool = players.flatMap(p => collect(p, cat, db, mode === "oow", mode, p.id === target));
      const result = calculate(pool, target, element, {}, db);
      expect(result.hit.buildDamageFactor).toBeCloseTo(1 + MULTIPLIER_FIGHTER.damagePercent);
      const weak = result.rows.filter(row => row.rule.requiresWeakPoint);
      expect(weak).toHaveLength(1);
      expect(weak[0]).toMatchObject({ owner: { id: target }, level: 18, rule: { pct: 17.4 } });
      const ally = players.find(p => p.id !== target)!;
      expect(collect(ally, cat, db, false, mode).some(s => s.rule.requiresWeakPoint)).toBe(true);
      const imported = { ...ally, build: { element, profiles: {}, partialCrit: true, weakPointLevel: 0 } };
      expect(collect(imported, cat, db, false, mode).some(s => s.rule.requiresWeakPoint)).toBe(false);
    }
  });

  it("includes the serum, Mentor and matching food on the main DPS in both modes, with drops only in OoW", () => {
    for (const preset of PRESET_LIST.filter(p => p.server === "standard")) {
      const { players, target, element } = presetLineup(preset, cat, db);
      const main = players.at(-1)!;
      expect(main.id).toBe(target);
      const others = players.slice(0, -1);
      expect(others.every(p => !p.content)).toBe(true);
      expect(main.content?.mentor).toBe(true);
      const mode = preset.mode === 4 ? "oow" : "raid";
      const gifts = collect(main, cat, db, mode === "oow", mode).filter(s => s.source.startsWith("encounter/gift/"));
      expect(gifts.map(s => s.rule.flatAmount)).toEqual([1000]);
      const food = cat.consumables.find(g => g.id === "food")!.items.find(i => i.id === main.content?.consumables?.food);
      expect(food?.elements).toContain(element);
      expect(food?.foodBuff).toEqual({ percentage: 0.12, flat: 600 });
      expect(main.content?.consumables?.attack).toBe("Item_Jiuyu_Cooking35");
      const isolated = { ...player("dps", "dps"), content: { consumables: main.content?.consumables } };
      const result = calculate(collect(isolated, cat, db), isolated.id, element, {}, db);
      expect(result.atk).toBeCloseTo(15.5);
      expect(result.postAtk).toBe(600);
      if (preset.mode === 8) {
        expect(main.content?.oow).toBeUndefined();
        expect(main.content?.support).toBeUndefined();
        continue;
      }
      expect(element).toBe(preset.name_en === "Balance" ? "Physical" : preset.name_en);
      const drops = selectedDrops(main, db, true).map(d => d.rule);
      expect(drops.filter(r => r.stat === "elemental").map(r => r.elements)).toEqual([[element], [element]]);
      expect(drops.filter(r => r.team).map(r => r.pct)).toEqual([5, 10]);
      expect(drops.filter(r => !r.team && r.stat !== "elemental")).toMatchObject([{ stat: "critRate", pct: 60 }]);
    }
  });

  it("fills missing consumables without overriding an import or re-equipping a cleared slot", () => {
    const dd = player("me", "me");
    dd.content = { consumables: { attack: "Item_Jiuyu_Cooking34" } };
    applyDefaultConsumables(dd, "Physical", cat);
    expect(dd.content.consumables).toEqual({ food: "Item_Guidhub_Food_Physic", attack: "Item_Jiuyu_Cooking34" });
    applyDefaultConsumables(dd, "Frost", cat);
    expect(dd.content.consumables?.food).toBe("Item_Guidhub_Food_Ice");
    dd.content = { consumables: { food: "Item_Vera_Cooking13", attack: "" } };
    applyDefaultConsumables(dd, "Physical", cat);
    expect(dd.content.consumables).toEqual({ food: "Item_Vera_Cooking13", attack: "" });
  });

  it("maps every selectable food and attack shot to the scanned Multype column", () => {
    const scan = JSON.parse(readFileSync(resolve(import.meta.dirname, "../datamine/multype/generated/snapshot.json"), "utf8"));
    for (const group of cat.consumables) for (const item of group.items) {
      if (!item.attackPercentBonuses?.length && !item.flatAttackBonuses?.length) continue;
      expect(item.combat?.links.atk?.length, item.id).toBeGreaterThan(0);
      for (const links of Object.values(item.combat!.links)) {
        for (const [module, attr, file] of links) expect(scan.mapping[module][attr], item.id).toContain(file);
      }
    }
  });

  it("stacks Vera noodle damage with NoModule, but limits the ATK part to its own element", () => {
    const dd = player("me", "me");
    dd.content = { consumables: { food: "Item_Vera_Cooking15" },
      custom: { 1: { stat: "final", module: "NoModule", value: 20 } } };
    const run = (element: string) => calculate(collect(dd, cat, db), dd.id, element, {}, db);
    expect(run("Frost").damage.final).toBeCloseTo(1.3);
    expect(run("Frost").atk).toBeCloseTo(7);
    expect(run("Physical").damage.final).toBeCloseTo(1.3);
    expect(run("Physical").atk).toBe(0);
    dd.content = { consumables: { food: "item_Cooking_5003" } };
    expect(run("Frost").atk).toBe(4);
    expect(run("Frost").postAtk).toBe(0);
  });

  it("adds custom damage within a selected column and multiplies independent bonuses", () => {
    const module = "ModuleExtraType_Talent";
    const first = { stat: "final", value: 12.5, module } as const;
    function simulate(second?: string) {
      const custom = { 1: first, 2: { ...first, module: second } };
      const dd = { ...player("me", "me"), content: { custom } };
      return calculate(collect(dd, cat, db), "me", "Frost", {}, db);
    }
    expect(simulate(module).damage.final).toBeCloseTo(1.25);
    expect(simulate().damage.final).toBeCloseTo(1.125 ** 2);
    expect(simulate("ModuleExtraType_Pet").damage.final).toBeCloseTo(1.125 ** 2);
    expect(simulate("invalid").damage.final).toBeCloseTo(1.125);
  });

  it("subtracts custom penalties in the selected column, before attack scaling and before crit caps", () => {
    const dd = player("me", "me");
    const baseline = calculate([], dd.id, "Frost", {}, db);
    dd.content = { custom: {
      1: { stat: "final", module: "NoModule", value: 25 },
      2: { stat: "final", module: "NoModule", value: -12.5 },
      3: { stat: "flatAtk", value: -600 },
      4: { stat: "critRate", value: -10 },
      5: { stat: "critDamage", value: -5 },
      6: { stat: "elemental", value: -20 },
    } };
    const result = calculate(collect(dd, cat, db), dd.id, "Frost", {}, db);
    expect(result.damage.final).toBeCloseTo(1.125);
    expect(result.damage.elemental).toBeCloseTo(0.8);
    expect(result.projection.baseAttack).toBe(baseline.projection.baseAttack - 600);
    expect(result.projection.critChance).toBeCloseTo(baseline.projection.critChance - 0.1);
    expect(result.projection.critBonus).toBeCloseTo(baseline.projection.critBonus - 0.05);
  });

  it("applies custom crit effects to the main fighter only and ignores invalid saved amounts", () => {
    const dd = player("me", "me");
    dd.content = { custom: { 1: { stat: "critRate", value: 55 }, 2: { stat: "critDamage", value: 25 } } };
    const sources = collect(dd, cat, db);
    const result = calculate(sources, "me", "Volt", {}, db);
    expect(result.critRate).toBe(55);
    expect(result.critDamage).toBe(25);
    expect(collect(dd, cat, db, false, "raid", false)).toHaveLength(0);
    dd.content = { custom: { 1: { stat: "flatAtk", value: -1.5 }, 2: { stat: "critRate", value: NaN } } };
    expect(collect(dd, cat, db)).toHaveLength(0);
  });

  it("replaces the default crit drop and validates slot membership even for restored selections", () => {
    const dd = member("me", { 1: key("Strong Fighter III"), 2: key("Strong Fighter III") });
    const result = calculate(collect(dd, cat, db, true, "oow"), "me", "Frost", {}, db);
    expect(result.atk).toBe(20);
    expect(result.critRate).toBe(0);
    expect(result.rows.filter((r) => r.slot === "encounter")).toHaveLength(1);
    expect(collect(dd, cat, db, true, "raid").filter((r) => r.slot === "encounter")).toHaveLength(0);
    expect(
      collect(member("me", {}), cat, db, true, "oow")
        .filter((r) => r.slot === "encounter")
        .map((r) => r.rule.pct),
    ).toEqual([60]);
    expect(collect(member("me", { 2: "" }), cat, db, true, "oow").some((r) => r.slot === "encounter")).toBe(
      false,
    );
  });

  it("adds two Wormhole elemental bonuses only when the opposite debuff is active", () => {
    const dd = member("me", { 1: key("Frost Boost II"), 5: key("Armor Collapse II") });
    const effects = collect(dd, cat, db, false, "oow");
    const rule = db.fusion.find((r) => r.reaction?.en === "Armor Dissolve")!;
    const reaction = {
      ...effects[0]!,
      owner: { ...effects[0]!.owner, id: "ally" },
      slot: "w0",
      source: "weapon/test",
      rule,
    };
    const sources = [...effects, reaction];
    const result = calculate(sources, "me", "Frost", {}, db);
    expect(result.damage.elemental).toBeCloseTo(1.5);
    expect(result.solo.elemental).toBeCloseTo(1.2);
    expect(calculate(sources, "me", "Frost", { [settingId(reaction)]: 0 }, db).damage.elemental).toBeCloseTo(
      1.2,
    );
    expect(calculate(sources, "me", "Volt", {}, db).damage.elemental).toBe(1);
  });

  it("hides occupied personal slots, keeps both allied ranks and discards old penalties", () => {
    const dd = member("me", { 2: key("Strong Fighter III"), 4: key("Break Defenses") });
    const selected = selectedDrops(dd, db, true);
    expect(selected.map(d => d.rule.key)).toEqual([key("Strong Fighter III")]);
    const pool = availableDrops(db, selected);
    expect(pool.some(d => d.rule.pct < 0 || (d.slot === 2 && !d.rule.team))).toBe(false);
    expect(pool.filter(d => d.rule.team).map(d => d.rule.pct).sort((a,b) => a-b)).toEqual([5, 10]);
    const defaultPool = availableDrops(db, selectedDrops(member("me", {}), db, true));
    expect(defaultPool.some(d => d.rule.key === key("Strong Fighter III"))).toBe(false);
  });

  it("stacks incoming Squad Support I and II once each outside the main crit slot", () => {
    const support = [key("Squad Support I"), key("Squad Support II"), key("Squad Support I")];
    const dd = { ...player("me", "me"), content: { support } };
    const all = collect(dd, cat, db, true, "oow");
    const result = calculate(all, "me", "Frost", {}, db, 0, false, true);
    expect(result.damage.final).toBeCloseTo(1.15);
    expect(result.critRate).toBe(60);
    expect(result.solo.final).toBe(1);
    expect(availableDrops(db, selectedDrops(dd, db, true)).some(d => d.rule.team)).toBe(false);
    const higher = all.find(x => x.rule.key === support[1])!;
    expect(calculate(all, "me", "Frost", { [settingId(higher)]: 0 }, db, 0, false, true).damage.final).toBeCloseTo(1.05);
    expect(collect(dd, cat, db, false, "raid").some(r => r.rule.team)).toBe(false);
  });

  it("adds the two Twin Stars kill stacks to both Squad Support auras in the Wormhole column", () => {
    const dd = player("me", "me");
    dd.content = { support: [key("Squad Support I"), key("Squad Support II")] };
    dd.weapons[0].id = "shiro";
    for (const piece of dd.weapons[0].matrices.slice(0, 2)) {
      piece.id = "Suit_SSR57";
      piece.stars = 3;
    }
    const effects = collect(dd, cat, db, true, "oow").filter(s =>
      s.rule.links?.some(([module, attribute]) =>
        module === "ModuleExtraType_Wormhole" && attribute === "FinalDamageExtraUpMult"));
    expect(effects).toHaveLength(3);
    const matrix = effects.find(s => s.rule.stacks === 2)!;
    expect(calculate(effects, "me", "Physical", { [settingId(matrix)]: 2 }, db, 0, false, true).damage.final).toBeCloseTo(1.21);
  });

  it("uses the total equipped Titan level once and gates it by the active weakness element", () => {
    const draft = emptyDraft(cat);
    draft.gear = [1, 2, 3].map((rareLevel, i) => ({
      ...draft.gear[i], equipped: i < 2, titan: true, rareId: "CommonWeaknessIncreaseInjury", rareLevel,
    }));
    const dd = playerFromBuild("me", "me", draft, cat, db);
    expect(dd.build?.weakPointLevel).toBe(3);
    const sources = collect(dd, cat, db, false,
      {mode:"bygone",weak:true,weakElement:"Physical",allies:0});
    const weak = sources.find(s => s.rule.grantsWeakPoint)!;
    const run = (element: string, settings = {}) => calculate(sources, dd.id, element, settings, db);
    expect(run("Physical").damage.elemental).toBeCloseTo(1 + .05 / 1.5, 6);
    expect(run("Physical").damage.taken).toBeCloseTo(1.05);
    expect(run("Frost").damage.elemental).toBe(1);
    expect(run("Frost").damage.taken).toBe(1);
    expect(run("Physical", { [settingId(weak)]: 0 }).damage.elemental).toBe(1);
    const saved = playerFromBuild("me", "me", draft, cat, db, []);
    expect(saved.build?.weakPointLevel).toBe(0);
  });

  it("keeps zero-stack FCE neutral and lets Other enable only the matching Titan bonus", () => {
    const dd = member("me", {});
    const run = (mode?: "fce", element = "Physical") => calculate(
      collect(dd, cat, db, false, { mode, wave: 0, weak: true, weakElement: "Physical", allies: 0 }),
      dd.id, element, {}, db,
    );
    expect(run().multiplier).toBe(1);
    dd.build!.weakPointLevel = 3;
    expect(run("fce").multiplier).toBe(1);
    expect(run(undefined, "Frost").multiplier).toBe(1);
    expect(run().solo.elemental).toBeCloseTo(1 + .05 / 1.5);
    expect(run().damage.taken).toBe(1);
    expect(run().damage.final).toBe(1);
  });

  it("a tank with Shiro enables physical Weak Point in every mode without granting damage taken", () => {
    const dd = player("me","me");
    dd.build = {weakPointLevel:3,element:"Physical",profiles:{},partialCrit:true};
    const ally = player("tank","tank");
    ally.weapons[0].id = "meryl";
    ally.weapons[1].id = "xiuma";
    ally.weapons[2].id = "shiro";
    const manual = { weak: true, weakElement: "Physical", allies: 1 };
    const together = calculate([
      ...collect(dd, cat, db, false, manual),
      ...collect(ally, cat, db, false, manual, false),
    ], dd.id, "Physical", {}, db);
    expect(together.rows.find(row => row.rule.requiresWeakPoint)?.weakPointWeapon).toBeUndefined();
    expect(together.solo.elemental).toBeCloseTo(1 + .05 / 1.5);
    for (const mode of ["oow", "raid", { allies: 1 }] as const) {
      const sources = [...collect(dd, cat, db, false, mode), ...collect(ally, cat, db, false, mode, false)];
      const result = calculate(sources, dd.id, "Physical", {}, db);
      expect(result.rows.find(r => r.rule.requiresWeakPoint)?.state).toBe("active");
      expect(result.solo.elemental).toBe(1);
      const baseline = calculate(sources.filter(s => !s.rule.requiresWeakPoint), dd.id, "Physical", {}, db);
      expect(result.damage.taken).toBe(baseline.damage.taken);
      expect(result.multiplier / baseline.multiplier).toBeCloseTo(1 + .05 / 1.5, 6);
      const combined = calculate([...sources, ...collect(member("me", {}), cat, db, false, {
        mode: "bygone", weak: true, weakElement: "Physical", allies: 1,
      })], dd.id, "Physical", {}, db);
      expect(combined.damage.elemental).toBeCloseTo(result.damage.elemental);
      expect(combined.solo.elemental).toBeCloseTo(1 + .05 / 1.5, 6);
      expect(calculate(sources, dd.id, "Volt", {}, db).rows.find(r => r.rule.requiresWeakPoint)?.state).toBe("weakPoint");
    }
    ally.weapons[1].id = "";
    const team = [...collect(dd, cat, db), ...collect(ally, cat, db)];
    expect(calculate(team, dd.id, "Physical", {}, db).rows.find(r => r.rule.requiresWeakPoint)?.state).toBe("weakPoint");
  });

  it("credits matching Fortitude weapons before other tank slots without changing the hit", () => {
    const dd = player("main", "DD");
    const tank = (id: string, weapons: string[]) => {
      const p = player(id, id);
      weapons.forEach((weapon, i) => { p.weapons[i].id = weapon; });
      return collect(p, cat, db, false, "oow", false);
    };
    const own = collect(dd, cat, db, false, "oow");
    const early = tank("early", ["shiro", "meryl", "xiuma"]);
    const later = tank("later", ["claudia", "stabdagger", "asuka"]);
    const pool = [...own, ...early, ...later];
    const result = calculate(pool, dd.id, "Physical", {}, db);
    const credit = (sources: typeof pool) => slotBreakdown(
      calculate(sources, dd.id, "Physical", {}, db), dd.id, db, "slot", cat,
    ).filter(slot => slot.weakPointCredit).map(slot => [slot.ownerId, slot.index, slot.source]);
    expect(credit(pool)).toEqual([["later", 1, "weapon/stabdagger"]]);
    expect(credit([...own, ...early])).toEqual([["early", 0, "weapon/shiro"]]);
    expect(credit([...own, ...tank("gap", ["", "meryl", "asuka"]), ...later]))
      .toEqual([["gap", 2, "weapon/asuka"]]);
    const before = calculate(pool.map(source => ({
      ...source, owner: { ...source.owner, weaponRoles: undefined },
    })), dd.id, "Physical", {}, db);
    expect(result.hit.amount).toBeCloseTo(before.hit.amount);
    expect(result.solo.multiplier).toBeCloseTo(before.solo.multiplier);
  });

  it("keeps both Titan stats on the DD and compares transferred levels only for the first enabling weapon", () => {
    const draft = emptyDraft(cat);
    draft.gear = Array.from({ length: 6 }, (_, i) => ({
      ...draft.gear[i], equipped: true, titan: true, rareLevel: 3,
      rareId: i < 5 ? "CommonWeaknessIncreaseInjury" : "CommonAggravatingInjury",
    }));
    const dd = playerFromBuild("me", "DD", draft, cat, db);
    expect(dd.build).toMatchObject({ weakPointLevel: 15, damageBoostLevel: 3 });
    const ally = player("tank", "A");
    ally.weapons[0].id = "meryl";
    ally.weapons[1].id = "xiuma";
    ally.weapons[2].id = "shiro";
    const team = [ally, { ...ally, id: "second" }].flatMap(p => collect(p, cat, db, false, "raid", false));
    const own = collect(dd, cat, db, false, "raid");
    const result = calculate([...own, ...team], dd.id, "Physical", {}, db);
    expect(result.solo.elemental).toBeCloseTo(1 + .02 / 1.5, 6);
    expect(result.damage.elemental).toBeCloseTo(1 + .17 / 1.5, 6);
    for (const mode of ["slot", "character", "requirement"] as const) {
      const slots = slotBreakdown(result, dd.id, db, mode, cat);
      const providers = slots.filter(s => s.weakPointCredit);
      expect(providers).toHaveLength(1);
      expect(providers[0]).toMatchObject({ ownerId: "tank", source: "weapon/shiro", index: 2 });
      expect(providers[0].weakPointCredit?.alternative.pct).toBe(6.96);
      expect(providers[0].weakPointCredit?.factor).toBeCloseTo(1.67 / 1.5696, 6);
    }
    const bygone = collect(dd, cat, db, false, { mode: "bygone", weak: true, weakElement: "Physical", allies: 0 });
    const withWeakness = calculate([...bygone, ...team], dd.id, "Physical", {}, db);
    expect(withWeakness.solo.elemental).toBeCloseTo(1 + .17 / 1.5, 6);
    expect(slotBreakdown(withWeakness, dd.id, db, "slot", cat).some(s => s.weakPointCredit)).toBe(false);
  });

  it("adds the fixed mentor gift after percentages, even solo, across modes", () => {
    const dd = player("dd", "DD");
    dd.content = { mentorGift: true };
    for (const mode of ["oow", "raid", { mode: "bygone", allies: 0 }, { mode: "fce", allies: 0 }] as const) {
      const result = calculate(collect(dd, cat, db, false, mode), dd.id, "Physical", {}, db);
      expect(result.postAtk).toBe(1000);
      const gift = result.rows.find(row => row.rule.stat === "postAtk")!.rule;
      expect(gift.skillName?.en).toContain("Adrenaline Serum");
      expect(gift.skillIcon).toMatch(/MentorShipBuff_\d+\.webp$/);
      expect(result.solo.multiplier).toBeCloseTo(result.multiplier);
    }
  });

  it("keeps the selected Other serum separate from mode-specific items", () => {
    const dd = player("dd", "DD");
    const amounts = (mode?: Parameters<typeof collect>[4]) =>
      collect(dd, cat, db, false, mode).filter(x => x.rule.stat === "postAtk").map(x => x.rule.flatAmount);
    for (const otherSerum of ["world", "bygone", "sequential", "fce", "void"] as const) {
      dd.content = { otherSerum };
      expect(amounts({ allies: 0 })).toEqual([1000]);
      expect(amounts("raid")).toEqual([]);
      expect(amounts({ mode: "bygone", allies: 0 })).toEqual(otherSerum === "bygone" ? [1000] : []);
      expect(amounts({ mode: "fce", allies: 3 })).toEqual(otherSerum === "fce" ? [1000] : []);
    }
    dd.content = { otherSerum: "void", mentorGift: true };
    expect(amounts()).toEqual([]);
    expect(amounts("raid")).toEqual([1000]);
    expect(amounts({ mode: "fce", allies: 3 })).toEqual([1000]);
    expect(amounts({ allies: 3 })).toEqual([1000]);
    expect(collect(dd, cat, db, false, "raid", false).some(x => x.rule.stat === "postAtk")).toBe(false);
  });

  it("uses the imported Inhabit target, then follows the held weapon in auto mode", () => {
    const draft = emptyDraft(cat);
    draft.weapons[0].id = "claudia";
    draft.weapons[0].stars = 5;
    draft.weapons[1].id = "shiro";
    draft.markWeaponId = cat.weapons.find(w => w.id === "shiro")!.weaponId;
    const dd = playerFromBuild("dd", "DD", draft, cat, db);
    const mark = () => collect(dd, cat, db, false, "raid").filter(x => x.rule.key.endsWith("/inhabit"));
    expect(mark()).toHaveLength(0);
    dd.activeSlot = 1;
    expect(mark().map(x => x.rule.pct)).toEqual([1]);
    dd.activeSlot = 0;
    dd.markWeaponId = "auto";
    expect(mark()[0].rule.pct).toBeCloseTo(6);
    dd.weapons[2].id = cat.weaponMark.simulacrumId;
    expect(mark()[0].rule.pct).toBeCloseTo(9);
    dd.markWeaponId = undefined;
    dd.weapons[2].stars = 4;
    expect(mark().map(x => x.rule.pct)).toEqual([13]);
    expect(mark()[0].rule.links?.every(([m]) => m === "ModuleExtraType_Wormhole")).toBe(true);
  });

  it("applies Bygone advancements off hand and only the held weapon’s overflow", () => {
    const dd = player("dd", "DD");
    Object.assign(dd.weapons[0], { id: "claudia", stars: 5 });
    Object.assign(dd.weapons[1], { id: "shiro", stars: 6 });
    Object.assign(dd.weapons[2], { id: cat.weaponMark.simulacrumId, stars: 0 });
    dd.bygoneStars = { claudia: 3, shiro: 3, [cat.weaponMark.simulacrumId]: 1 };
    const rows = () => collect(dd, cat, db, false, { mode: "bygone", allies: 0 });
    const extra = () => rows().filter(x => x.rule.key.endsWith("/bygone"));
    expect(extra()).toHaveLength(1);
    expect(extra()[0].rule).toMatchObject({ pct: 10, links: [["ModuleExtraType_WeaponActive", "FinalDamageExtraUpMult", expect.any(String)]] });
    expect(rows().find(x => x.rule.key.endsWith("/inhabit"))?.rule.pct).toBeCloseTo(10);
    dd.activeSlot = 1;
    expect(extra().map(x => x.rule.pct)).toEqual([15]);
    expect(rows().find(x => x.source === "weapon/claudia")?.level).toBe(6);
    expect(dd.weapons[0].stars).toBe(5);
    expect(collect(dd, cat, db, false, "raid").some(x => x.rule.key.endsWith("/bygone"))).toBe(false);
  });

  it("applies mentorship to the main fighter without a provider, outside the solo baseline", () => {
    const dd = { ...player("me", "me"), content: { mentor: true } };
    for (const mode of ["oow", "raid", {allies: 3}] as const) {
      const result = calculate(collect(dd, cat, db, false, mode), "me", "Volt", {}, db, 0, false, true);
      expect(result.atk).toBe(10);
      expect(result.attack.atk.allies.sum).toBe(10);
      expect(result.solo.attackFactor).toBe(1);
      expect(collect(dd, cat, db, false, mode, false).some(r => r.slot === "encounter")).toBe(false);
    }
    expect(collect(dd, cat, db).some(r => r.slot === "encounter")).toBe(false);
  });

  it.each(["Seafood soup", "Mintburst Nutripaste", "Glacium Shroom"])("round-trips %s and the attack shot without double-counting", (food) => {
    const draft = emptyDraft(cat);
    for (const row of draft.combat.elements) {
      row.attack = row.id === "Frost" ? 50000 : 30000;
      row.attackPercent = 0.5;
    }
    draft.consumables = cat.consumables.map(
      (g) => g.items.find((i) => [food, "Enhanced Blade Shot"].includes(i.name.en))?.id ?? "",
    );
    const saved = buildCombatDraft(draft, cat);
    const me = playerFromBuild("me", "DD", saved, cat, db);
    const run = (element: string) =>
      calculate(
        collect(me, cat, db),
        "me",
        element,
        {},
        db,
        0,
        false,
        false,
        "general",
        undefined,
        me.build!.profiles[element],
      );
    const imported = me.content!.consumables!;
    expect(imported.food).toBeTruthy();
    expect(imported.attack).toBeTruthy();
    expect(run("Frost").projection.attack).toBeCloseTo(elementTotalAttack(saved, cat, "Frost").total);
    expect(run("Volt").projection.attack).toBeCloseTo(30000 * 1.535);
    expect(run("Altered").postAtk).toBe(food === "Seafood soup" ? 45 : food === "Glacium Shroom" ? 600 : 500);
    me.content!.consumables = {attack:imported.attack};
    expect(run("Frost").projection.attack).toBeCloseTo(50000 * 1.535);
    me.content!.consumables = {};
    expect(run("Frost").projection.attack).toBeCloseTo(75000);
    expect(run("Altered").postAtk).toBe(0);
    me.content!.consumables = imported;
    expect(run("Frost").projection.attack).toBeCloseTo(elementTotalAttack(saved, cat, "Frost").total);
  });
});
