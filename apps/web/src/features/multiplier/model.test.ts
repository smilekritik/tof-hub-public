// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { additionalDamageSources, emptyDraft } from "../build/model";
import {
  projectBuffStats,
  resistanceImpact,
  buffLinks,
  setLinkPartner,
  lineId,
  settingId,
  type BuffCatalog,
  type BuffSource,
} from "@tof-hub/game-domain";
import type { BuildCatalog } from "../build/types";
import {
  collect,
  player,
  piece,
  weapon,
  calculate,
  compPreset,
  presetTeam,
  presetLineup,
  effectRows,
  effectImpact,
  stackingComparison,
  slotBreakdown,
  impactText,
  groupEffects,
  matrixStarLimit,
} from "./model";

import { PRESET_LIST, PRESET_FROST_4P, PRESET_PHYSICAL_4P, PRESET_PHYSICAL_8P } from "../comp/presets";
import { compPresetPath, deserializeSquadState } from "../comp/codecs";
import { MATRIX_DISPLAY_ORDER } from "../build/matrix-attack";

function data(name: string) {
  return JSON.parse(
    readFileSync(new URL("../../../public/game-data/" + name + ".json", import.meta.url), "utf8"),
  );
}
const db: BuffCatalog = data("multiplier");
const cat: BuildCatalog = data("build-page");
function triggered(sources: BuffSource[], element = "Frost") {
  return calculate(
    sources,
    "me",
    element,
    Object.fromEntries(sources.map((s) => [settingId(s), 1])),
    db,
  );
}
describe("Gacha multiplier", () => {
  it.each(PRESET_LIST.filter(p => p.server === "standard"))(
    "keeps the newest DPS weapon marked independently of the held slot in $id", preset => {
      const { players } = presetLineup(preset, cat, db);
      for (const p of players) {
        const equipped = cat.weapons.filter(item => p.weapons.some(w => w.id === item.id));
        if (equipped.filter(w => w.role === "dps").length < 2) continue;
        // The Build catalog lists weapons newest first.
        expect(p.markWeaponId).toBe(equipped[0].weaponId);
        for (const [slot, weapon] of p.weapons.entries()) {
          const effects = collect({ ...p, activeSlot: slot }, cat, db)
            .filter(x => x.rule.key.endsWith("/inhabit"));
          expect(effects).toHaveLength(weapon.id === equipped[0].id ? 1 : 0);
        }
      }
    },
  );

  it("shares the visible Comp lineup with partner links, synthesis and effective matrix ranks", () => {
    const team = presetTeam(PRESET_FROST_4P, cat).reverse();
    const support = team.find((p) => p.weapons.some((w) => w.id === "fiona"))!;
    const other = team.find((p) => p !== support)!;
    support.linkedId = other.id;
    other.markWeaponId = cat.weapons.find(w => w.id === other.weapons[2].id)!.weaponId;
    support.markWeaponId = undefined;
    support.synthesis = [{ id: "fiona", stage: 6 }];
    const w = support.weapons.find((item) => item.id === "fiona")!;
    w.stars = 6;
    const [a, b] = cat.matrices;
    w.matrices = [piece(a.id, 3), piece(b.id, 0), piece(a.id, 1), piece(b.id, 2)];
    other.weapons[0].matrices = [3, 1, 2, 2].map((stars) => piece(a.id, stars));
    const links = buffLinks(team.flatMap((p) => collect(p, cat, db)));
    const url = compPresetPath(compPreset(team, links, "Test", cat)!);
    const state = deserializeSquadState(url)!;
    expect(state.mode).toBe(4);
    const restored = presetTeam(state, cat);
    expect(restored.map((p) => p.name)).toEqual(team.map((p) => p.name));
    const index = team.indexOf(support);
    expect(restored[team.indexOf(other)].markWeaponId).toBe(other.markWeaponId);
    expect(restored[index].markWeaponId).toBeUndefined();
    expect(restored[index].linkedId).toBe(restored[team.indexOf(other)].id);
    expect(restored[index].synthesis).toEqual(support.synthesis);
    expect(restored[index].relics).toEqual(support.relics);
    const slot = restored[index].weapons.find((item) => item.id === "fiona")!;
    expect(slot.skills).toEqual(w.skills);
    expect(slot.matrices.filter((m) => m.id === a.id)).toEqual([piece(a.id, 1), piece(a.id, 1)]);
    expect(slot.matrices.filter((m) => m.id === b.id)).toEqual([piece(b.id), piece(b.id)]);
    expect(state.players[team.indexOf(other)].weapons[0].matrix).toMatchObject({ count: 4, stars: 1 });
    expect(compPreset([...team, player("5", "Ally")], links, "Test", cat)?.mode).toBe(8);
    expect(compPreset([...team, ...team, player("9", "Ally")], links, "Test", cat)).toBeNull();
  });
  it("keeps Crow's combat window in a party while removing the solo trait bonus", () => {
    const p = player("me", "Crow");
    p.traitId = "wuwan";
    const src = collect(p, cat, db);
    expect(calculate(src, "me", "Volt", {}, db).damage.final).toBeCloseTo(1.22);
    const party = calculate(src, "me", "Volt", {}, db, 0, false, true);
    expect(party.damage.final).toBeCloseTo(1.12);
    expect(calculate(src, "other", "Volt", {}, db, 0, false, true).damage.final).toBe(1);
  });
  it("resolves Lechesis's personal trait by resonance independently of the weapon's A5 wave", () => {
    function run(...ids: string[]) {
      const p = player("me", "Main");
      p.weapons = ids.map((id) => weapon(id));
      p.traitId = "lechesis";
      return collect(p, cat, db).filter((s) => s.slot === "trait");
    }
    const support = run("lechesis", "kekelite");
    expect(calculate(support, "me", "Frost", {}, db)).toMatchObject({
      flatAtk: 10000,
      damage: { final: 1.18, elemental: 1 },
    });
    expect(calculate(support, "me", "Flame", {}, db).damage.elemental).toBeCloseTo(1.05);
    expect(calculate(support, "other", "Frost", {}, db).flatAtk).toBe(0);
    expect(calculate(run("king", "claudia"), "me", "Flame", {}, db)).toMatchObject({
      flatAtk: 0,
      damage: { final: 1.23, elemental: 1 },
    });
  });
  it("uses the Electrode cap and keeps Meryl's discharge and Nola's stats personal", () => {
    const nemesis = (rank: number) =>
      ally("me", "avatar06", rank).filter((s) => s.rule.key === "weapon/avatar06/A5");
    for (const [rank, expected] of [
      [4, 0],
      [5, 10],
      [6, 15],
    ]) {
      expect(calculate(nemesis(rank), "me", "Volt", {}, db).atk).toBe(expected);
      expect(calculate(nemesis(rank), "other", "Volt", {}, db).atk).toBe(0);
    }
    const discharge = ally("me", "meryl-ironheart", 0).filter(
      (s) => s.rule.activation === "discharge",
    );
    expect(calculate(discharge, "me", "Volt", {}, db).atk).toBe(10);
    expect(calculate(discharge, "me", "Frost", {}, db).atk).toBe(0);
    const p = player("me", "Nola");
    p.traitId = "nora";
    p.weapons = [{ ...weapon("nora"), element: "Frost" }, weapon("lin"), weapon("fiona")];
    const src = collect(p, cat, db);
    expect(
      calculate(
        src.filter((s) => s.slot === "trait"),
        "me",
        "Flame",
        {},
        db,
      ).atk,
    ).toBe(10);
    const frost = (id: string) =>
      calculate(
        collect(p, cat, db).filter((s) => s.rule.key.endsWith("NoraSkill_Skill02")),
        id,
        "Frost",
        {},
        db,
      ).damage.elemental;
    expect(frost("me")).toBeCloseTo(1.06);
    expect(frost("other")).toBe(1);
    p.weapons[0].element = "Volt";
    expect(frost("me")).toBe(1);
  });
  it("checks host elements, set ranks and piece counts, independently of the HP threshold", () => {
    const equipped = (id: string, stars: number, count = 2, host = "king") => {
      const p = player("me", "Main");
      p.weapons = [weapon(host), weapon("ageleia")];
      p.weapons[0].matrices = Array.from({ length: count }, () => piece(id, stars));
      return collect(p, cat, db).filter((s) => s.source === "matrix/" + id);
    };
    const run = (id: string, stars: number, count = 2, host = "king") =>
      calculate(equipped(id, stars, count, host), "me", "Frost", {}, db);
    [15, 19, 22.5, 26].forEach((value, stars) =>
      expect(run("suit_SSR7", stars).damage.final).toBeCloseTo(1 + value / 100),
    );
    const swap = player("me", "Shiro");
    swap.weapons = [weapon("king"), weapon("shiro")];
    swap.weapons[1].matrices = [piece("suit_SSR7", 3), piece("suit_SSR7", 3)];
    const shiro = () => collect(swap, cat, db).filter((x) => x.source === "matrix/suit_SSR7");
    expect(calculate(shiro(), "me", "Flame", {}, db).damage.final).toBe(1);
    swap.activeSlot = 1;
    expect(calculate(shiro(), "me", "Flame", {}, db).damage.final).toBeCloseTo(1.26);
    expect(calculate(shiro(), "me", "Flame", { [settingId(shiro()[0])]: 0 }, db).damage.final).toBe(
      1,
    );
    expect(run("suit_SSR22", 3).damage.elemental).toBe(1);
    expect(run("suit_SSR22", 3, 2, "kekelite").damage.elemental).toBeCloseTo(1.03);
    expect(run("suit_SR5", 2).damage.final).toBe(1);
    expect(run("suit_SR5", 2, 3).damage.final).toBeCloseTo(1.3);
    expect(run("suit_SR5", 3, 4).damage.final).toBeCloseTo(1.3);
    expect(run("suit_SR2", 2, 3).damage.final).toBe(1);
    expect(triggered(equipped("suit_SR2", 2, 3)).damage.final).toBeCloseTo(1.3);
    expect(triggered(equipped("suit_SR7", 2, 3)).damage.final).toBe(1);
    expect(matrixStarLimit(cat, "suit_SR2")).toBe(2);
    expect(matrixStarLimit(cat, "suit_R1")).toBe(1);
    expect(run("suit_R1", 1, 3).rows[0]?.rule.pct).toBe(6);
  });
  it("replaces Thermonuclear at rank two and keeps Drone stacks adjustable", () => {
    const relic = (id: string, stars: number) => {
      const p = player("me", "Owner");
      p.relics = [{ id: "artifact_ssr_" + id, stars }];
      return collect(p, cat, db);
    };
    for (const [rank, gain] of [
      [0, 1.2],
      [1, 1.2],
      [2, 1.25],
      [5, 1.25],
    ])
      expect(calculate(relic("014", rank), "me", "Frost", {}, db).damage.final).toBeCloseTo(gain);
    for (const star of [3, 4, 5]) {
      const src = relic("008", star);
      const first = calculate(src, "me", "Frost", {}, db);
      const option = first.rows.find((x) => x.rule.stat === "final")!;
      expect(
        calculate(src, "me", "Frost", { [settingId(option)]: 2 }, db).damage.final,
      ).toBeCloseTo(1.1);
    }
  });
  it("separates Lan's enemy ATK reduction from incoming damage and counts distinct element types", () => {
    const lan = ally("ally", "lan", 3).filter((s) => s.rule.key === "weapon/lan/A3");
    const result = calculate(lan, "me", "Flame", {}, db);
    expect(result.rows[0]).toMatchObject({
      state: "active",
      amount: 15,
      rule: { stat: "enemyAtk" },
    });
    expect(result.multiplier).toBe(1);
    const p = player("me", "Main");
    p.weapons = [weapon("icarus"), weapon("kekelite"), weapon("king")];
    const src = collect(p, cat, db).filter((s) => s.rule.perDistinctElement);
    expect(calculate(src, "me", "Frost", {}, db).damage.final).toBeCloseTo(1.03);
  });

  it("applies Plotti's peak height bonus only on request and only to the wielder", () => {
    const src = ally("me", "plotti", 0).filter(
      (s) => s.rule.key === "weapon/plotti/skill/GA_FPlayerParadoxSkill_Skill",
    );
    expect(src).toHaveLength(1);
    const peak = { [settingId(src[0]!)]: 1 };
    expect(calculate(src, "me", "Flame", {}, db).damage.final).toBe(1);
    expect(calculate(src, "me", "Flame", peak, db).damage.final).toBeCloseTo(1.01);
    expect(calculate(src, "ally", "Flame", peak, db).damage.final).toBe(1);
  });

  it("scales only universal ATK before adding flat transfers and applying ATK percent", () => {
    const all = { atk: 133, common: 20, flatAtk: 20000, critRate: 0, critDamage: 0 };
    const full = projectBuffStats(all);
    const withoutCoco = projectBuffStats({ ...all, common: 0 });
    expect(full.baseAttack).toBe(52500 + 8000 + 20000);
    expect(full.attackFactor).toBeCloseTo((80500 * 3.83) / (52500 * 2.5));
    expect(full.attack - withoutCoco.attack).toBeCloseTo(8000 * 3.83);
    expect(full.attack - projectBuffStats({ ...all, atk: 113 }).attack).toBeCloseTo(80500 * 0.2);
    expect(full.attack - projectBuffStats({ ...all, common: 0, atk: 113 }).attack)
      .toBeCloseTo(8000 * 3.83 + 72500 * 0.2);
    expect(full.critFactor).toBe(1);
  });

  it("never converts unused crit resistance ignore into extra crit rate", () => {
    const stats = { atk: 0, flatAtk: 0, common: 0, critRate: 0, critDamage: 0, critIgnore: 15 };
    expect(projectBuffStats(stats, { resistance: -10 })).toMatchObject({
      remaining: -10, critChance: 0.85, critFactor: 1,
    });
    expect(projectBuffStats(stats, { resistance: 0 })).toMatchObject({
      remaining: 0, critChance: 0.75, critFactor: 1,
    });
    expect(projectBuffStats(stats, { resistance: 5 })).toMatchObject({
      remaining: 0, critChance: 0.75,
    });
    expect(projectBuffStats({ ...stats, critShred: 10, critRate: 20 }, { resistance: 80, bonus: 60 }))
      .toMatchObject({ remaining: 55, critChance: 1, excessCrit: 0 });
  });

  it("applies crit resistance before the upper and lower bounds and keeps the unbuffed fighter neutral", () => {
    const base = { atk: 0, flatAtk: 0, common: 0, critRate: 0, critDamage: 0 };
    expect(projectBuffStats(base, { resistance: 80 })).toMatchObject({ critChance: 0, critFactor: 1 });
    expect(projectBuffStats(base, { resistance: 20 }).critFactor).toBe(1);
    const boosted = projectBuffStats({ ...base, critRate: 50 }, { resistance: 20 });
    expect(boosted.critChance).toBe(1);
    expect(boosted.excessCrit).toBe(5);
    expect(boosted.critFactor).toBeCloseTo(1.5 / 1.275);
    const reduced = projectBuffStats({ ...base, critIgnore: 15, critShred: 10 }, { resistance: 80 });
    expect(reduced.critChance).toBeCloseTo(0.2);
    expect(reduced.critFactor).toBeCloseTo(1.1);
    const oow = projectBuffStats({ ...base, critRate: 25, critIgnore: 15, critShred: 10 },
      { resistance: 80, bonus: 60 });
    expect(oow.critChance).toBe(1);
    expect(oow.excessCrit).toBe(5);
    expect(oow.baselineCritChance).toBe(0);
    expect(oow.critFactor).toBeCloseTo(1.5);
  });

  it("counts one capped Fiona link to a damage dealer, independent from percentage ATK and damage", () => {
    const dd = ally("me", "king", 0, "claudia");
    const heals = [...ally("a", "fiona", 0, "kekelite"), ...ally("b", "fiona", 0, "kekelite")];
    const sources = [...dd, ...heals];
    const full = calculate(sources, "me", "Physical", {}, db);
    const without = calculate(
      sources.filter((x) => x.rule.stat !== "flatAtk"),
      "me",
      "Physical",
      {},
      db,
    );
    expect(full.flatAtk).toBe(20000);
    expect(full.common).toBe(without.common);
    expect(full.multiplier / without.multiplier).toBeCloseTo(72500 / 52500);
    expect(full.multiplier).toBeCloseTo(full.solo.multiplier * full.team!);
    expect(full.rows.filter((x) => x.rule.stat === "flatAtk" && x.state === "active")).toHaveLength(
      1,
    );
    expect(calculate(sources, "a", "Physical", {}, db).flatAtk).toBe(0);
    expect(
      calculate([...dd, ...ally("a", "fiona", 0, "king")], "me", "Physical", {}, db).flatAtk,
    ).toBe(0);
  });
  it("matches the team and personal Fiona matrix files to the equipped rank", () => {
    const owner = player("support", "Support");
    owner.weapons = [weapon("fiona"), weapon("kekelite")];
    owner.weapons[0].skills = ["GA_FPlayerQueenSkill_Skill5", ""];
    owner.weapons[0].matrices = Array.from({ length: 4 }, () => piece("suit_SSR29", 3));
    const src = collect(owner, cat, db).filter((x) => x.source === "matrix/suit_SSR29");
    const out = calculate(src, "me", "Frost", {}, db);
    expect(out.damage.final).toBeCloseTo(1.115);
    expect(out.rows.flatMap((x) => x.rule.links?.map((l) => l[2]))).toEqual([
      "Buff_Matrix_SSR62_level4_DamageUPEnCi.json",
    ]);
    expect(src.find((x) => x.rule.stat === "final" && !x.rule.team)?.rule.links?.[0][2]).toBe(
      "Buff_Matrix_SSR62_level4_DamageUP.json",
    );
  });
  it.each([
    [0, 16, 17, 8.5],
    [1, 18, 19, 9.5],
    [2, 20, 21, 10.5],
    [3, 22, 23, 11.5],
  ])("uses the Global Fiona matrix bonuses at %i stars", (stars, attack, personal, team) => {
    const owner = player("me", "Me");
    owner.weapons = [weapon("fiona"), weapon("king")];
    owner.weapons[0].skills = ["GA_FPlayerQueenSkill_Skill3", ""];
    owner.weapons[0].matrices = Array.from({ length: 4 }, () => piece("suit_SSR29", stars));
    const effects = () => collect(owner, cat, db).filter((x) => x.source === "matrix/suit_SSR29");
    expect(effects().find((x) => x.rule.stat === "atk")?.rule.pct).toBeCloseTo(attack);
    expect(effects().find((x) => x.rule.stat === "final" && !x.rule.team)?.rule.pct).toBe(personal);
    owner.weapons[1] = weapon("kekelite");
    expect(calculate(effects(), "ally", "Frost", {}, db).damage.final).toBeCloseTo(1 + team / 100);
  });
  it("preserves matrix ATK independently of Star of Oblivion shield bypass", () => {
    const owner = player("me", "Me");
    owner.weapons = [weapon("king")];
    owner.weapons[0].matrices = Array.from({ length: 2 }, () => piece("Suit_SSR53", 3));
    const run = () =>
      calculate(
        collect(owner, cat, db).filter((x) => x.source.startsWith("matrix/")),
        "me",
        "Frost",
        {},
        db,
      );
    expect(run().atk).toBeCloseTo(32);
    expect(run().rows.find((x) => x.rule.stat === "shieldIgnore")?.state).toBe("missing");
    owner.weapons.push(weapon("nemesis-voidpiercer"));
    expect(run().rows.find((x) => x.rule.stat === "shieldIgnore")).toMatchObject({
      state: "active",
      amount: 35,
    });
    expect(run().ignore).toBe(0);
  });
  function ally(id: string, name: string, rank: number, second?: string) {
    const p = player(id, id);
    p.weapons = [weapon(name, rank), ...(second ? [weapon(second)] : [])];
    return collect(p, cat, db);
  }
  it.each([
    ["avatar06", "Volt", "kekelite", "Thunder"],
    ["ling", "Flame", "avatar06", "Fire"],
    ["kekelite", "Frost", "avatar06", "Ice"],
    ["xinghuan", "Physical", "avatar06", "Phy"],
  ])("uses the scanned A0 team modifier once for %s under Benediction", (id, element, partner, prefix) => {
    const sources = (second?: string) => ally("healer", id, 0, second).filter(
      s => s.rule.group.endsWith("/benediction") && s.rule.key.startsWith("weapon/" + id + "/"),
    );
    const active = sources(partner);
    expect(active).toHaveLength(1);
    expect(active[0]!.rule.links).toEqual([["NoModule", prefix + "AtkMult", expect.stringMatching(/_Treat_Friend\.json$/)]]);
    expect(calculate(active, "me", element, {}, db).atk).toBe(5);
    expect(calculate(active, "healer", element, {}, db).atk).toBe(5);
    expect(calculate(active, "me", "Altered", {}, db).atk).toBe(0);
    expect(calculate(sources(), "me", element, {}, db).atk).toBe(0);
  });
  it("gates Little Spring by rank, hit and Benediction and refreshes instead of stacking", () => {
    const wave = ally("healer", "lechesis", 5, "kekelite");
    const buff = wave.find((x) => x.rule.group === "lechesis.moral-booster")!;
    expect(triggered(wave).damage.elemental).toBeCloseTo(1.22);
    expect(
      triggered([...wave, ...ally("two", "lechesis", 6, "kekelite")]).damage.elemental,
    ).toBeCloseTo(1.22);
    expect(triggered(ally("healer", "lechesis", 4, "kekelite")).damage.elemental).toBe(1);
    expect(triggered(ally("healer", "lechesis", 6)).damage.elemental).toBe(1);
    expect(calculate(wave, "me", "Frost", { [settingId(buff)]: 0 }, db).damage.elemental).toBe(1);
    expect(triggered(wave).damage.final).toEqual(
      triggered(ally("healer", "lechesis", 4, "kekelite")).damage.final,
    );
  });
  it("replaces skill bonuses on A6 and keeps independent buffs on the same skill", () => {
    const active = (id: string, n: number, element: string) =>
      triggered(ally("me", id, n), element).damage;
    expect(active("anka", 5, "Physical").final).toBeCloseTo(1.12);
    expect(active("anka", 6, "Physical").final).toBeCloseTo(1.35);
    expect(active("antoria", 5, "Volt").elemental).toBeCloseTo(1.04);
    expect(active("antoria", 6, "Volt").elemental).toBeCloseTo(1.28);
    expect(active("antoria", 6, "Volt").final).toBeCloseTo(1.1);
    expect(active("alyss", 6, "Frost").elemental).toBeCloseTo(1.12);
    expect(active("alyss", 5, "Frost").elemental).toBe(1);
    expect(active("alyss", 6, "Volt").elemental).toBe(1);
  });
  it("limits conditional personal bonuses to their element, trigger, and other weapons", () => {
    const active = (id: string, n: number, element: string, other?: string) =>
      calculate(ally("me", id, n, other), "me", element, {}, db);
    expect(active("saki-fuwa", 6, "Frost").damage.elemental).toBeCloseTo(1.11);
    expect(active("saki-fuwa", 6, "Volt").damage.elemental).toBe(1);
    expect(active("tian-lang", 6, "Volt").damage.elemental).toBe(1);
    expect(active("tian-lang", 6, "Volt", "wuwan").damage.elemental).toBeCloseTo(1.1);
    expect(active("tian-lang", 5, "Volt", "wuwan").damage.elemental).toBeCloseTo(1.06);
    expect(active("tian-lang", 5, "Volt").damage.final).toBeCloseTo(1.08);
    expect(active("rubilia", 6, "Volt").damage.elemental).toBeCloseTo(1.19);
    expect(active("ji-yu", 6, "Flame").damage.elemental).toBeCloseTo(1.4);
    expect(active("ji-yu", 5, "Flame").damage.elemental).toBeCloseTo(1.2);
    expect(active("lyncis", 6, "Frost").damage.final).toBeCloseTo(1.34);
    expect(active("lyncis", 6, "Frost").damage.elemental).toBeCloseTo(1.06 * 1.03);
    expect(active("fenrir", 0, "Volt").ignore).toBe(20);
    expect(active("ling-han", 0, "Frost").damage.final).toBeCloseTo(1.08);
  });
  it("separates personal and enemy damage and replaces Radiant Halo on A6", () => {
    const source = ally("other", "rei-ayanami", 6);
    // Force Impact (NoModule) and the A3 mark (WeaponPassive) use different columns.
    expect(triggered(source, "Volt").damage.taken).toBeCloseTo(1.25 * 1.1);
    expect(triggered(source, "Frost").damage.taken).toBeCloseTo(1.25 * 1.1);
    expect(triggered(source, "Flame").damage.taken).toBe(1);
    expect(triggered(source, "Volt").damage.elemental).toBe(1);
    expect(triggered(ally("me", "rei-ayanami", 6), "Volt").damage.elemental).toBeCloseTo(1.16);
    expect(triggered(ally("me", "rei-ayanami", 6), "Frost").damage.elemental).toBeCloseTo(1.1);
    expect(triggered(ally("me", "claudia-storm", 6), "Physical").damage.elemental).toBeCloseTo(1.4);
    expect(triggered(ally("me", "claudia-storm", 5), "Physical").damage.elemental).toBeCloseTo(
      1.12,
    );
  });
  it("counts Sharp Axe stacks only for the owner and excludes unresolved columns", () => {
    const axe = ally("me", "xiuma", 1);
    expect(calculate(axe, "me", "Flame", {}, db).damage.final).toBeCloseTo(1.45);
    expect(triggered(axe, "Flame").damage.final).toBeCloseTo(1.15);
    expect(triggered(ally("me", "xiuma", 0), "Flame").damage.final).toBe(1);
    expect(triggered(ally("other", "xiuma", 1), "Flame").damage.final).toBe(1);
    const preview = triggered(ally("me", "bai-ling", 3), "Physical");
    expect(preview.rows.some((l) => l.state === "unknown")).toBe(true);
    expect(preview.damage.final).toBe(1);
    expect(db.excluded).toContain("weapon/make");
    expect(db.rules["weapon/make"]).toBeUndefined();
  });
  it("isolates team Volt ATK from the wearer's resonance", () => {
    const team = ally("a", "avatar06", 0, "kekelite");
    expect(triggered(team, "Volt").atk).toBe(5);
    expect(triggered(team, "Frost").atk).toBe(5);
    expect(triggered(ally("a", "avatar06", 0), "Volt").atk).toBe(0);
  });
  it("replaces Lan's own corrosion and stacks only distinct versions across owners", () => {
    const base = ally("one", "lan", 4),
      up = ally("two", "lan", 5);
    const run = (s: BuffSource[]) => calculate(s, "me", "Flame", {}, db);
    expect(run(base).damage.taken).toBeCloseTo(1.06);
    expect(run(up).damage.taken).toBeCloseTo(1.1);
    const both = run([...base, ...up, ...ally("three", "lan", 6)]);
    expect(both.damage.taken).toBeCloseTo(1.16);
    expect(both.ignore).toBe(0);
    expect(both.shred).toBe(0);
  });
  it("counts Claudia marks by owner and Crow only for volt, separately from RES", () => {
    const src = [...ally("a", "claudia", 6), ...ally("b", "claudia", 6), ...ally("c", "wuwan", 6)];
    const marksOnly = src.filter((x) => !x.rule.reaction);
    expect(calculate(marksOnly, "me", "Physical", {}, db).damage.taken).toBeCloseTo(1.4);
    expect(calculate(marksOnly, "me", "Volt", {}, db).damage.taken).toBeCloseTo(1.2);
    expect(calculate(marksOnly, "me", "Frost", {}, db).damage.taken).toBe(1);
    // The ordinary wound gives a separate final column and adds to the physical marks.
    expect(calculate(src, "me", "Physical", {}, db).damage.taken).toBeCloseTo(1.2 * 1.6);
    expect(calculate(ally("b", "claudia", 3), "me", "Physical", {}, db).damage.taken).toBeCloseTo(
      1.2 * 1.3,
    );
    expect(calculate(src, "me", "Volt", {}, db).damage.taken).toBeCloseTo(1.2 * 1.2);
  });
  it("applies one wound per target, shares its physical bonus and replaces both columns with Fusion", () => {
    const wound = ally("me", "bai-ling", 0).filter((s) => s.rule.reaction);
    const copy = ally("ally", "claudia", 0).filter((s) => s.rule.reaction);
    const armor = ally("ally", "harly", 0).filter(
      (s) => s.rule.reaction && s.rule.elements?.includes("Physical"),
    );
    const force = ally("ally", "gefion", 0).filter((s) => s.rule.reaction);
    expect(triggered(wound, "Physical").damage.taken).toBeCloseTo(1.2);
    expect(triggered(copy, "Physical").damage.taken).toBeCloseTo(1.44);
    expect(triggered(copy, "Frost").damage.taken).toBeCloseTo(1.2);
    const both = triggered([...wound, ...copy], "Physical");
    expect(both.rows).toHaveLength(2);
    const shared = slotBreakdown(both, "me", db);
    expect(shared.map((group) => group.kind)).toEqual(["reaction"]);
    expect(shared[0].factor).toBeCloseTo(1.44);
    expect(both.team).toBeCloseTo(1.2);
    expect(both.rows.map((x) => x.damageColumn)).toEqual([
      "NoModule::FinalDamageBeExtraUpMult",
      "NoModule::PhyAtkBeExtraUpMult",
    ]);
    expect(new Set(both.rows.map(settingId)).size).toBe(1);
    expect(
      calculate(copy, "me", "Physical", { [settingId(both.rows[1]!)]: 0 }, db).damage.taken,
    ).toBe(1);
    const team = [...wound, ...armor];
    const out = triggered(team, "Physical");
    expect(out.damage.taken).toBeCloseTo(1.25);
    expect(out.solo.taken).toBeCloseTo(1.2);
    expect(out.rows).toHaveLength(1);
    expect(
      calculate(team, "me", "Physical", { [settingId(armor[0]!)]: 0 }, db).damage.taken,
    ).toBeCloseTo(1.44);
    expect(calculate(team, "me", "Physical", {}, db, 0, true).damage.taken).toBeCloseTo(1.25);
    expect(triggered([...force, ...wound], "Physical").damage.taken).toBe(1);
    expect(triggered([...force, ...wound], "Frost").damage.taken).toBeCloseTo(1.25);
  });
  it("checks the source weapon's ordered form even if the hit element stays the same", () => {
    const nora = (element: string) => {
      const p = player("me", "Me");
      p.weapons = [{ ...weapon("nora", 0), element }];
      return collect(p, cat, db);
    };
    expect(triggered(nora("Volt"), "Volt").damage.elemental).toBeCloseTo(1.12);
    expect(triggered(nora("Frost"), "Volt").damage.elemental).toBe(1);
    expect(triggered(nora("Volt"), "Frost").damage.elemental).toBe(1);
    const star = (ids: string[], el: string) => {
      const p = player("me", "Me");
      p.weapons = ["nemesis-voidpiercer", ...ids].map((id) => weapon(id, 0));
      return triggered(
        collect(p, cat, db).filter((x) => x.source === "weapon/nemesis-voidpiercer"),
        el,
      ).damage.elemental;
    };
    expect(star(["avatar06", "wuwan"], "Volt")).toBeCloseTo(1.06);
    expect(star(["carrot", "lan"], "Flame")).toBeCloseTo(1.17);
    expect(star(["avatar06"], "Volt")).toBe(1);
    expect(star(["asuka", "carrot"], "Flame")).toBe(1);
  });
  it("keeps named trait damage on its own weapon and preserves an unconditional base", () => {
    const run = (id: string, activeSlot: number, el = "Flame", target = "me", equipped = true) => {
      const p = player("me", "Player");
      p.weapons = [weapon(equipped ? id : "lan"), weapon("kekelite")];
      p.activeSlot = activeSlot;
      p.traitId = id;
      const rows = collect(p, cat, db).filter((s) => s.slot === "trait");
      return calculate(rows, target, el, {}, db).damage;
    };
    expect(run("annabella", 0).final).toBeCloseTo(1.3);
    expect(run("annabella", 1).final).toBe(1);
    expect(run("annabella", 0, "Flame", "ally").final).toBe(1);
    expect(run("plotti", 0).elemental).toBeCloseTo(1.3);
    expect(run("plotti", 0, "Frost").elemental).toBe(1);
    expect(run("plotti", 1).elemental).toBe(1);
    expect(run("plotti", 1).final).toBeCloseTo(1.18);
    expect(run("plotti", 0, "Flame", "me", false).elemental).toBe(1);
    expect(db.rules["trait/plotti/trait/4000"]?.flatMap((r) => r.links?.map((l) => l[2]))).toEqual([
      "Buff_Imitation_Paradox_level2_DamageUP.json",
      "Buff_Imitation_Paradox_level2_DamageUP.json",
    ]);
  });
  it("gives Voidpiercer's trait both form elements but never grants the bonus to an unrelated element", () => {
    const p = player("me", "Player");
    p.traitId = "nemesis-voidpiercer";
    p.weapons = [weapon("nemesis-voidpiercer"), weapon("ageleia"), weapon("kekelite")];
    p.activeSlot = 1;
    const bonus = (element: string) =>
      calculate(
        collect(p, cat, db).filter((s) => s.slot === "trait"),
        "me",
        element,
        {},
        db,
      ).damage;
    expect(bonus("Volt").elemental).toBeCloseTo(1.12);
    expect(bonus("Frost").elemental).toBeCloseTo(1.12);
    expect(bonus("Flame").elemental).toBe(1);
    p.weapons.shift();
    expect(bonus("Frost").elemental).toBe(1);
    expect(bonus("Frost").final).toBeCloseTo(1.18);
  });
  it("caps each Fei Se Phantasia separately and limits them to the wielder's flame ATK", () => {
    const run = (stars: number, el = "Flame", target = "me", count?: number) => {
      const src = ally("me", "feise", stars).filter((s) => s.rule.stat === "flatAtk");
      expect(src).toHaveLength(1);
      return calculate(
        src,
        target,
        el,
        count === undefined ? {} : { [settingId(src[0]!)]: count },
        db,
      );
    };
    expect(run(2).flatAtk).toBe(3450);
    expect(run(3).flatAtk).toBe(6900);
    expect(run(6, "Flame", "me", 1).flatAtk).toBe(3450);
    expect(run(6, "Flame", "me", 0).flatAtk).toBe(0);
    expect(run(6, "Frost").flatAtk).toBe(0);
    expect(run(6, "Flame", "ally").flatAtk).toBe(0);
    expect(run(6).multiplier).toBeCloseTo(1 + 6900 / 52500);
  });
  it("keeps Frozen and Chaos specific to hits with Oblivion Star", () => {
    const star = (ids: string[], activeSlot: number, el: string) => {
      const p = player("me", "Me");
      p.weapons = ["nemesis-voidpiercer", ...ids].map((id) => weapon(id, 0));
      p.activeSlot = activeSlot;
      const rows = collect(p, cat, db).filter((x) => x.source === "weapon/nemesis-voidpiercer");
      return calculate(rows, "me", el, {}, db).damage.final;
    };
    expect(star(["ageleia", "kekelite"], 0, "Frost")).toBeCloseTo(1.55);
    expect(star(["ageleia", "kekelite"], 1, "Frost")).toBe(1);
    expect(star(["asuka", "shiro"], 0, "Physical")).toBeCloseTo(1.25);
    expect(star(["asuka", "shiro"], 2, "Physical")).toBe(1);
    expect(star(["avatar06", "wuwan"], 0, "Volt")).toBe(1);
  });
  it("keeps Gnonno's personal passive in the pocket for two matching non-physical weapons", () => {
    const bonus = (ids: string[], target = "me") => {
      const p = player("me", "Me");
      p.weapons = ["gnonno", ...ids].map((id) => weapon(id, 0));
      p.activeSlot = 1;
      const rows = collect(p, cat, db).filter((x) => x.source === "weapon/gnonno");
      return calculate(rows, target, "Frost", {}, db).damage.final;
    };
    expect(bonus(["avatar06", "wuwan"])).toBeCloseTo(1.15);
    expect(bonus(["ageleia", "kekelite"])).toBeCloseTo(1.15);
    expect(bonus(["ageleia", "kekelite"], "ally")).toBe(1);
    expect(bonus(["avatar06", "lan"])).toBe(1);
    expect(bonus(["asuka", "shiro"])).toBe(1);
    expect(bonus(["ageleia"])).toBe(1);
  });
  it("counts the Lan discharge separately from corrosion and the Aster skill separately from A3", () => {
    const lan = ally("me", "lan", 0);
    expect(calculate(lan, "me", "Flame", {}, db).damage.elemental).toBeCloseTo(1.048);
    expect(triggered(lan, "Flame").damage.elemental).toBeCloseTo(1.012);
    expect(calculate(lan, "other", "Flame", {}, db).damage.elemental).toBe(1);
    const early = triggered(ally("me", "stabdagger", 2), "Physical");
    expect(early.damage.elemental).toBeCloseTo(1.11);
    const upgraded = triggered(ally("me", "stabdagger", 3), "Physical");
    expect(
      upgraded.rows
        .filter((r) => r.state === "active" && r.rule.stat === "elemental")
        .map((r) => r.amount)
        .sort((a, b) => a - b),
    ).toEqual([10, 11]);
  });
  it("uses the scanned Yu Lan discharge once in Sweeping Force, leaving the A1 conflict separate", () => {
    const run = (rank: number, mode: string, element = "Frost") => {
      const p = player("me", "Me");
      p.weapons = [{ ...weapon("yulan", rank), mode }];
      return calculate(collect(p, cat, db), "me", element, {}, db);
    };
    const martial = "GA_FPlayerYulanSkill",
      sweeping = martial + "_Skill2";
    expect(run(6, "").damage.final).toBe(1);
    expect(run(1, martial).damage.final).toBeCloseTo(1.05);
    expect(run(5, sweeping).damage.final).toBeCloseTo(1.05);
    expect(run(6, martial).damage.elemental).toBeCloseTo(1.12);
    expect(run(6, martial, "Flame").damage.elemental).toBe(1);
    expect(run(6, martial).damage.final).toBeCloseTo(1.1);
    const result = run(6, sweeping);
    expect(result.damage.final).toBeCloseTo(1.15);
    expect(result.damage.elemental).toBeCloseTo(1.12);
    expect(run(1, sweeping).damage.elemental).toBeCloseTo(1.12);
    expect(run(6, sweeping, "Flame").damage.elemental).toBe(1);
    expect(result.rows.filter((x) => x.state === "conflict").map((x) => x.rule.pct)).toEqual([5]);
    expect(result.ignore).toBe(15);
  });
  it("applies restricted damage only to the selected hit in totals, solo and slot comparisons", () => {
    const p = player("me", "Main");
    p.weapons = [
      { ...weapon("lin", 5), matrices: Array.from({ length: 4 }, () => piece("suit_SSR6", 3)) },
      {
        ...weapon("claudia", 5),
        matrices: Array.from({ length: 2 }, () => piece("suit_SSR35", 1)),
      },
      weapon("fiona"),
    ];
    p.traitId = "fiona";
    p.traitPoints = 4000;
    const typed = () => collect(p, cat, db).filter((s) => s.rule.hitType);
    expect(typed().some((s) => s.rule.key.includes("fiona"))).toBe(false);
    p.weapons[2].skills = ["GA_FPlayerQueenSkill_Skill3", ""];
    const src = typed();
    expect(src).toHaveLength(6);
    const general = calculate(src, "me", "Volt", {}, db);
    expect(general.multiplier).toBe(1);
    expect(general.rows.every((r) => r.state === "hitType")).toBe(true);
    const skill = calculate(src, "me", "Volt", {}, db, 0, false, false, "skill");
    expect(skill.damage.final).toBeCloseTo(1.27);
    expect(skill.damage.elemental).toBeCloseTo(1.2);
    expect(skill.team).toBe(1);
    const discharge = calculate(src, "me", "Volt", {}, db, 0, false, false, "discharge");
    expect(discharge.multiplier).toBeCloseTo((1 + 1.26 + 0.15) * 1.12);
    const slots = slotBreakdown(discharge, "me", db);
    expect(slots.find((x) => x.first.source === "weapon/lin")?.factor).toBeCloseTo(2.41 / 2.26);
    expect(calculate(src, "ally", "Volt", {}, db, 0, false, true, "skill").multiplier).toBe(1);
  });
  it("does not apply Cobalt-B's alternative discharge unless a target count is selected", () => {
    const src = ally("me", "gulan", 0).filter((s) => s.rule.stackTotals);
    expect(src).toHaveLength(1);
    const id = settingId(src[0]);
    expect(calculate(src, "me", "Flame", {}, db).multiplier).toBe(1);
    for (const [targets, factor] of [
      [1, 1.15],
      [2, 1.2],
      [3, 1.25],
      [5, 1.25],
    ]) {
      expect(calculate(src, "me", "Flame", { [id]: targets }, db).multiplier).toBeCloseTo(factor);
    }
    expect(calculate(src, "me", "Volt", { [id]: 3 }, db).multiplier).toBe(1);
  });
  it("keeps Gray Fox's out-of-stance enemy ATK effects optional and non-additive", () => {
    const src = ally("a", "greyfox", 0).filter((s) => s.rule.stat === "enemyAtk");
    expect(src).toHaveLength(2);
    expect(src.find((s) => s.rule.pct === 5)?.rule.skillName).toEqual({
      en: "Fated Wheel",
      ru: "Колесо судьбы",
    });
    const [base, enhanced] = [3, 5].map((pct) => settingId(src.find((s) => s.rule.pct === pct)!));
    const run = (values: Record<string, number>) => calculate(src, "me", "Frost", values, db);
    expect(run({}).rows.every((r) => r.state === "pending")).toBe(true);
    expect(run({ [base]: 4 }).rows.find((r) => r.state === "active")?.amount).toBe(12);
    const wheel = run({ [base]: 4, [enhanced]: 4 });
    expect(wheel.rows.filter((r) => r.state === "active").map((r) => r.amount)).toEqual([20]);
    expect(wheel.multiplier).toBe(1);
  });
  it("does not multiply Liu Huo's two calligraphy bonuses together", () => {
    const src = ally("me", "liu-huo", 0).filter((s) => s.rule.hitType);
    const settings = Object.fromEntries(src.map((s) => [settingId(s), 1]));
    expect(calculate(src, "me", "Flame", settings, db).multiplier).toBe(1);
    for (const hit of ["skill", "discharge"] as const) {
      const res = calculate(src, "me", "Flame", settings, db, 0, false, false, hit);
      expect(res.multiplier).toBeCloseTo(1.08);
      expect(res.rows.find((r) => r.state === "active")?.rule.hitType).toBe(hit);
    }
  });
  it("separates Huang's skill damage from her base bonus and keeps Lin in Normal at every rank", () => {
    for (let n = 0; n < 4; n++) {
      const huang = db.rules["matrix/suit_SSR35/2pc/" + n];
      expect(huang.filter((r) => r.stat === "final" && !r.hitType).map((r) => r.links)).toEqual([
        [
          [
            "ModuleExtraType_Talent",
            "FinalDamageExtraUpMult",
            "Buff_Matrix_SSR71_level" + (n + 1) + "_UP.json",
          ],
        ],
      ]);
      expect(huang.find((r) => r.pct === 15)).toMatchObject({
        stat: "final",
        hitType: "skill",
        links: [
          [
            "ModuleExtraType_WeaponPassive",
            "FinalDamageExtraUpMult",
            "Buff_Matrix_SSR71_SkillDamUP.json",
          ],
        ],
      });
      const p = player("me", "Me");
      p.weapons = [
        { ...weapon("lin"), matrices: Array.from({ length: 4 }, () => piece("suit_SSR18", n)) },
      ];
      p.relics = [piece("artifact_ssr_002", 5)];
      const effects = collect(p, cat, db).filter(
        (x) => x.source.startsWith("matrix/") || x.source.startsWith("relic/"),
      );
      const combined = calculate(effects, "me", "Frost", {}, db);
      expect(combined.damage.final).toBeCloseTo(1.25 + 3 * [0.04, 0.049, 0.058, 0.067][n]);
      expect(combined.groups.filter((g) => g.key.startsWith("final/"))).toHaveLength(1);
    }
  });
  it("credits one Zero set and transfers its contribution when the active set is disabled", () => {
    const p = player("tank", "Tank");
    p.weapons = ["ene", "aster", "king"].map((id) => ({
      ...weapon(id, 0),
      matrices: Array.from({ length: 4 }, () => piece("suit_SSR8", 3)),
    }));
    const src = collect(p, cat, db).filter((x) => x.rule.key === "matrix/suit_SSR8/4pc/3");
    expect(src).toHaveLength(3);
    const check = (settings: Record<string, number>) => {
      const full = calculate(src, "me", "Frost", settings, db);
      expect(full.damage.final).toBeCloseTo(1.28);
      return slotBreakdown(full, "me", db).map((slot) => impactText(slot.factor));
    };
    expect(check({})).toEqual(["+28%", "0%", "0%"]);
    expect(check({ [settingId(src[0])]: 0 })).toEqual(["0%", "+28%", "0%"]);
  });
  it("keeps Full Bloom from A1 onward when Fusion replaces the charge wound", () => {
    const fusion = ally("me", "gefion", 0).filter((s) => s.rule.reaction);
    const run = (stars: number) =>
      calculate([...fusion, ...ally("support", "shiro", stars)], "me", "Frost", {}, db);
    expect(run(0).damage.taken).toBeCloseTo(1.25);
    for (const stars of [1, 6]) {
      const out = run(stars);
      expect(out.damage.taken).toBeCloseTo(1.25 * 1.3);
      expect(slotBreakdown(out, "me", db).find((s) => s.first.owner.id === "support")?.factor)
        .toBeCloseTo(1.3);
    }
  });
  it("adds separate Shiro and Rift owners but keeps one shared wound", () => {
    const src = ["a", "b"].flatMap((id) => {
      const p = player(id, id);
      p.weapons = [weapon("shiro", 1)];
      p.relics = [piece("artifact_ssr_005", 3)];
      return collect(p, cat, db);
    });
    const out = calculate(src, "me", "Frost", {}, db);
    expect(out.damage.taken).toBeCloseTo(2.2);
    const slots = slotBreakdown(out, "me", db);
    expect(slots).toHaveLength(5);
    const weapons = slots.filter((x) => x.kind === "weapon");
    expect(weapons).toHaveLength(2);
    for (const weapon of weapons) expect(weapon.factor).toBeCloseTo(2.2 / 1.9);
    expect(slots.at(-1)?.kind).toBe("reaction");
    expect(slots.at(-1)?.factor).toBeCloseTo(2.2 / 2);
    for (const slot of slots.filter((x) => x.kind === "relic"))
      expect(slot.factor).toBeCloseTo(2.2 / 2);
    expect(effectRows(out.rows, "me", true).filter((x) => x.rule.simultaneous)).toHaveLength(2);
  });
  it("uses the current halo and guarded ally bonus only in Benediction", () => {
    const check = (id: string, n: number, other?: string) =>
      calculate(ally("support", id, n, other), "me", "Frost", {}, db).damage.final;
    expect(check("brevey", 5, "kekelite")).toBeCloseTo(1.05);
    expect(check("brevey", 6, "kekelite")).toBeCloseTo(1.2);
    expect(check("xinghuan", 3, "kekelite")).toBeCloseTo(1.15);
    expect(check("xinghuan", 3)).toBe(1);
  });
  it("keeps ally shield bypass separate and uses the upgraded A.T. Field damage", () => {
    const src = ally("a", "asuka", 6, "ene").filter((x) => !x.rule.reaction);
    const other = calculate(src, "me", "Physical", {}, db);
    expect(other.rows.find((x) => x.rule.stat === "shieldIgnore")).toMatchObject({
      amount: 15,
      state: "active",
    });
    expect(other.shred).toBe(12);
    expect(other.ignore).toBe(0);
    expect(other.multiplier).toBe(1);
    expect(calculate(src, "a", "Physical", {}, db).damage.elemental).toBeCloseTo(1.36);
    expect(calculate(src, "a", "Flame", {}, db).damage.elemental).toBeCloseTo(1.24);
  });
  it("caps Hilda's 50% frost shred separately from Umi's physical shred", () => {
    const src = [...ally("a", "umi", 1), ...ally("b", "hilda", 6)];
    const frost = calculate(src, "me", "Frost", {}, db);
    expect(frost.shred).toBe(30);
    expect(frost.excessShred).toBe(20);
    expect(calculate(src, "me", "Volt", {}, db).shred).toBe(0);
    expect(frost.rows.find((r) => r.source === "weapon/hilda")?.rule.links?.[0][1]).toBe(
      "IceDefMult",
    );
    const physical = calculate(src, "me", "Physical", {}, db);
    expect(physical.shred).toBe(10);
    expect(physical.rows.find((r) => r.state === "active")?.rule.links?.[0][1]).toBe("PhyDefMult");
  });
  it("requires full stacks for Lyra matrices and Couant II, scoped to the equipped slot", () => {
    const p = player("me", "Me");
    p.weapons = [weapon("king")];
    p.weapons[0].matrices = Array.from({ length: 4 }, () => piece("suit_SSR19", 3));
    p.relics = [piece("artifact_ssr_012", 5)];
    const src = collect(p, cat, db).filter((x) => !x.source.startsWith("weapon/"));
    const peak = calculate(src, "me", "Physical", {}, db);
    expect(peak.damage.elemental).toBeCloseTo(1.275);
    expect(peak.damage.final).toBeCloseTo(1.275);
    const partial = calculate(
      src,
      "me",
      "Physical",
      Object.fromEntries(src.filter((x) => x.rule.stacks === 5).map((x) => [settingId(x), 4])),
      db,
    );
    expect(partial.damage.elemental).toBeCloseTo(1.108);
    expect(partial.damage.final).toBeCloseTo(1.24);
    expect(partial.rows.filter((x) => x.state === "stacks")).toHaveLength(2);
  });
  it("distinguishes losing all damage from comparing against a zero hit", () => {
    const main = player("me", "Me");
    main.content = { custom: { 1: { stat: "final", value: -100 }, 2: { stat: "atk", value: 10 } } };
    const out = calculate(collect(main, cat, db), "me", "Frost", {}, db);
    expect(out.multiplier).toBe(0);
    expect(out.team).toBeNull();
    const slots = slotBreakdown(out, "me", db);
    const loss = slots.find(slot => slot.first.rule.stat === "final")!;
    const attack = slots.find(slot => slot.first.rule.stat === "atk")!;
    expect(impactText(loss.factor)).toBe("-100%");
    expect(loss.contributions[0].gain).toBe(-100);
    expect(impactText(attack.factor)).toBe("—");
    expect(attack.contributions[0].gain).toBeNull();
  });
  it("measures the relative loss against the other active bonuses in the same damage group", () => {
    const sample = collect({ ...player("me", "Me"), weapons: [weapon("ene")] }, cat, db)[0];
    const source = (key: string, pct: number, bucket = "test"): BuffSource => ({
      ...sample,
      rule: { key, group: key, bucket, stat: "final", pct, elements: ["Frost"], en: "", ru: "" },
    });
    const sources = [source("added", 20), source("prior", 50), source("independent", 60, "other")];
    const out = calculate(sources, "me", "Frost", {}, db);
    const [row, , independent] = out.rows;
    const gain = effectImpact(out, [row], db).factor;
    const comparison = stackingComparison(out, row, gain);
    expect(comparison?.other).toBe(50);
    expect(comparison?.gain).toBeCloseTo(13.333333, 6);
    expect(comparison?.change).toBeCloseTo(-33.333333, 6);
    expect(stackingComparison(out, independent, effectImpact(out, [independent], db).factor)?.change).toBeCloseTo(0);
    expect(stackingComparison(out, { ...row, state: "off" }, 1)).toBeNull();
    expect(stackingComparison(out, row, gain! * 1.1)).toBeNull();
  });
  it("adds Cocoritter's two A3 casts but only counts one A6 bee in passive elemental damage", () => {
    function coco(id: string, rank: number) {
      const owner = player(id, "Coco");
      owner.weapons = [weapon("kekelite", rank)];
      return collect(owner, cat, db);
    }
    const sources = coco("ally", 6);
    const out = calculate(sources, "me", "Frost", {}, db);
    expect(out.damage.final).toBeCloseTo(1.4);
    expect(out.damage.elemental).toBeCloseTo(1.15);
    expect(out.multiplier).toBeCloseTo(1.61);
    const casts = out.rows.filter((x) => x.rule.activation);
    expect(effectImpact(out, [casts[0]], db).factor).toBeCloseTo(1.4 / 1.2);
    expect(casts.map((x) => x.rule.activation)).toEqual(["skill", "discharge"]);
    expect(groupEffects(casts, out.groups)).toHaveLength(1);
    expect(
      calculate(sources, "me", "Frost", { [settingId(casts[0])]: 0 }, db).damage.final,
    ).toBeCloseTo(1.2);
    const two = triggered([...sources, ...coco("other", 6)]);
    expect(two.damage.elemental).toBeCloseTo(1.15);
    expect(
      two.breakdown.elemental.find((x) => x.family === "passive")?.groups[0].lines[0].rule.links,
    ).toHaveLength(5);
    expect(triggered(coco("other", 2)).damage.final).toBe(1);
  });
  it("counts equipped R3+ rifts in one control and limits Omnium Shield to a single buff", () => {
    const sources = [2, 3, 5].flatMap((stars, i) => {
      const owner = player(String(i), "Relics");
      owner.relics = [piece("artifact_ssr_005", stars), piece("artifact_ssr_002", 5)];
      return collect(owner, cat, db);
    });
    const full = triggered(sources);
    const rifts = effectRows(full.rows, "me").filter((x) => x.rule.simultaneous);
    expect(rifts).toHaveLength(1);
    expect(rifts[0]).toMatchObject({ count: 2, limit: 2 });
    expect(full.damage.taken).toBeCloseTo(1.4);
    expect(full.damage.final).toBeCloseTo(1.25);
    const settings = { [settingId(rifts[0].copies![0])]: 0 };
    const one = calculate(sources, "me", "Frost", settings, db);
    expect(one.damage.taken).toBeCloseTo(1.2);
    expect(effectRows(one.rows, "me").find((x) => x.rule.simultaneous)?.count).toBe(1);
  });
  it("only stacks the upgraded Blocker Device with the base effect", () => {
    function devices(...ranks: number[]) {
      return triggered(
        ranks.flatMap((rank, i) => {
          const owner = player(String(i), "Blocker");
          owner.relics = [piece("artifact_ssr_026", rank)];
          return collect(owner, cat, db);
        }),
      );
    }
    expect(devices(3, 4).damage.taken).toBeCloseTo(1.04);
    expect(devices(5, 5).damage.taken).toBeCloseTo(1.08);
    const mixed = devices(3, 4, 5);
    expect(mixed.damage.taken).toBeCloseTo(1.12);
    expect(mixed.rows.filter((x) => x.state === "active").map((x) => x.amount)).toEqual([4, 8]);
  });
  it("keeps Build's passive gear milestones out of the multiplier, even on equipped weapons", () => {
    const draft = emptyDraft(cat);
    draft.weapons = [weapon("lin", 6), weapon("fiona", 6)];
    for (let i = 0; i <= 6; i++) {
      draft.synthesis.forEach((x) => (x.stage = i));
      const build = additionalDamageSources(draft, cat)
        .filter((s) => s.kind === "synthesis")
        .reduce((n, s) => n + s.value, 0);
      const sources = collect(player("me", "Me", draft), cat, db);
      const out = calculate(sources, "me", "Frost", {}, db);
      expect(out.damage.elemental).toBe(1);
      expect(
        sources.some((x) => x.slot.startsWith("synthesis/") && x.rule.stat === "elemental"),
      ).toBe(false);
      if (i >= 5) expect(build).toBeCloseTo(0.13);
      expect(sources.some((x) => x.rule.key === "synthesis/fiona/S4")).toBe(i >= 4);
    }
  });
  it("shares Lin's field only at A6 and S6 and never stacks two fields", () => {
    function realm(id: string, stars: number, stage: number) {
      const p = player(id, id);
      p.weapons[0] = weapon("lin", stars);
      p.synthesis = [{ id: "lin", stage }];
      return collect(p, cat, db);
    }
    const atk = (...src: BuffSource[][]) => calculate(src.flat(), "me", "Flame", {}, db).atk;
    expect(atk(realm("me", 5, 0))).toBe(15);
    expect(atk(realm("me", 6, 0))).toBe(23);
    expect(atk(realm("a", 5, 6), realm("b", 6, 5))).toBe(0);
    expect(atk(realm("a", 6, 6), realm("b", 6, 6))).toBe(23);
    expect(atk(realm("me", 6, 6), realm("b", 6, 6))).toBe(23);
    const stronger = calculate([...realm("me", 5, 0), ...realm("b", 6, 6)], "me", "Flame", {}, db);
    expect(stronger.attack.atk.personal.sum).toBe(15);
    expect(stronger.attack.atk.allies.sum).toBe(8);
    expect(stronger.atk).toBe(23);
    expect(stronger.team).toBeCloseTo(273 / 265);
    const equal = calculate([...realm("b", 6, 6), ...realm("me", 6, 6)], "me", "Flame", {}, db);
    expect(equal.attack.atk.allies.sum).toBe(0);
  });
  it("keeps Lin's elemental realms personal and separate from shared S6 ATK", () => {
    const realm = (first: string, second: string, stars = 6) => {
      const p = player("me", "Me");
      p.weapons = [weapon("lin", stars), weapon(first), weapon(second)];
      p.synthesis = [{ id: "lin", stage: 6 }];
      return collect(p, cat, db).filter((s) => s.source === "weapon/lin");
    };
    const flame = realm("king", "ruby");
    const shield = flame.find((s) => s.rule.group === "lin.realm.Flame")!;
    expect(calculate(flame, "me", "Flame", {}, db).damage.elemental).toBe(1);
    expect(triggered(flame, "Flame").damage.elemental).toBeCloseTo(1.15);
    expect(
      calculate(flame, "other", "Flame", { [settingId(shield)]: 1 }, db).damage.elemental,
    ).toBe(1);
    expect(calculate(realm("king", "aige"), "me", "Flame", {}, db).atk).toBe(23);
    const volt = realm("aige", "avatar06");
    expect(calculate(volt, "me", "Volt", {}, db).damage.elemental).toBeCloseTo(1.1);
    expect(calculate(volt, "other", "Volt", {}, db).damage.elemental).toBe(1);
    expect(calculate(volt, "me", "Frost", {}, db).atk).toBe(23);
    const frost = realm("kekelite", "ene");
    expect(calculate(frost, "me", "Frost", {}, db).atk).toBe(33);
    expect(calculate(frost, "other", "Frost", {}, db).atk).toBe(23);
    expect(calculate(realm("kekelite", "ene", 0), "me", "Frost", {}, db).atk).toBe(25);
    expect(calculate(realm("ageleia", "aige"), "me", "Volt", {}, db).damage.elemental).toBe(1);
  });

  it("replaces the crystal formula at A6, raises the cap at S6, and separates the discharge", () => {
    const p = player("me", "Me");
    p.weapons = [weapon("fiona", 6), weapon("king")];
    const run = (stage: number, settings: Record<string, number> = {}) => {
      p.synthesis = [{ id: "fiona", stage }];
      return calculate(collect(p, cat, db), "me", "Volt", settings, db);
    };
    expect(run(3).damage.final).toBeCloseTo(1.28);
    expect(run(5).rows.find((x) => x.rule.crystals)).toMatchObject({
      amount: 28,
      count: 5,
      limit: 5,
    });
    const full = run(6);
    expect(full.atk).toBe(15);
    const crystals = full.rows.find((x) => x.rule.crystals)!;
    expect(crystals).toMatchObject({ amount: 35, count: 6, limit: 6, units: 5 });
    expect(full.rows.find((x) => x.rule.key === "synthesis/fiona/S4")?.amount).toBe(5);
    expect(full.breakdown.final.find((x) => x.family === "active")?.factor).toBeCloseTo(1.05);
    expect(full.breakdown.final.find((x) => x.family === "passive")?.factor).toBeCloseTo(1.35);
    expect(full.breakdown.elemental.every((x) => x.factor === 1)).toBe(true);
    expect(run(6, { [crystals.id]: 0 }).damage.final).toBeCloseTo(1.05);
    p.weapons[1] = weapon("kekelite");
    expect(run(6).atk).toBe(0);
  });
  it("separates rank bonuses from extra matrix triggers and checks the column for each element", () => {
    function set(suit: string, pieces: number, weaponId: string, element: string, second?: string) {
      const p = player("me", "Me");
      p.weapons = [
        {
          ...weapon(weaponId, 0),
          matrices: Array.from({ length: 4 }, (_, i) => (i < pieces ? piece(suit, 3) : piece())),
        },
        ...(second ? [weapon(second, 0)] : []),
      ];
      return triggered(
        collect(p, cat, db).filter(
          (r) => r.source === "matrix/" + suit && r.rule.key.includes("/" + pieces + "pc/"),
        ),
        element,
      );
    }
    expect(set("suit_SSR20", 2, "king", "Volt").damage.elemental).toBeCloseTo(1.06);
    expect(set("suit_SSR20", 2, "king", "Frost").damage.elemental).toBe(1);
    expect(set("suit_SSR39", 4, "king", "Flame").damage.elemental).toBe(1);
    expect(set("suit_SSR39", 4, "claudia", "Physical").damage.elemental).toBeCloseTo(1.26);
    expect(set("suit_SSR39", 4, "yanmiao", "Physical").damage.elemental).toBeCloseTo(1.35);
    for (const el of ["Volt", "Frost", "Flame", "Physical", "Altered"]) {
      const nora = set("suit_SSR48", 4, "nora", el);
      expect(nora.damage.elemental).toBeCloseTo(1.4);
      expect(nora.groups).toHaveLength(1);
      expect(nora.rows[0].rule.links?.map((l) => l[2])).toEqual(
        Array(5).fill("Buff_Matrix_SSR98_level4.json"),
      );
      expect(set("suit_SSR48", 4, "king", el).damage.elemental).toBeCloseTo(1.3);
    }
    expect(set("Suit_SSR55", 4, "king", "Flame").damage.final).toBe(1);
    const carrot = set("Suit_SSR55", 4, "carrot", "Flame");
    expect(carrot.damage.final).toBeCloseTo(1.1);
    expect(carrot.rows.find((x) => x.rule.stat === "final")?.damageColumn).toBe(
      "ModuleExtraType_WeaponPassive::FinalDamageExtraUpMult",
    );
    expect(set("suit_SSR28", 2, "icarus", "Frost").damage.elemental).toBeCloseTo(1.11);
    expect(set("suit_SSR28", 2, "king", "Frost", "ruby").damage.elemental).toBe(1);
    expect(set("suit_SSR26", 4, "king", "Frost", "wuwan").damage.elemental).toBeCloseTo(1.155);
    expect(set("suit_SSR26", 4, "king", "Frost", "lan").damage.elemental).toBeCloseTo(1.155);
    expect(set("suit_SSR26", 4, "ageleia", "Frost").damage.elemental).toBe(1);
  });
  it("applies trait thresholds once and distinguishes target counts and weapon position", () => {
    const trait = (id: string, ...ids: string[]) => {
      const p = player("me", "Me");
      p.traitId = id;
      p.traitPoints = 4000;
      p.weapons = ids.map((name) => weapon(name, 0));
      return collect(p, cat, db).filter((s) => s.source === "trait/" + id);
    };
    const fenrir = (...ids: string[]) => triggered(trait("fenrir", ...ids));
    expect(fenrir("king", "ruby").damage.final).toBe(1);
    expect(fenrir("king", "ageleia").damage.final).toBeCloseTo(1.18);
    const three = fenrir("king", "ageleia", "wuwan");
    expect(three.damage.final).toBeCloseTo(1.23);
    expect(new Set(three.rows.map(settingId)).size).toBe(2);
    const ji = trait("ji-yu", "ji-yu");
    expect(triggered(ji, "Flame").damage.elemental).toBeCloseTo(1.1);
    expect(calculate(ji, "me", "Flame", {}, db).damage.elemental).toBeCloseTo(1.14);
    expect(triggered(trait("ji-yu", "king"), "Flame").damage.elemental).toBe(1);
    const nan = trait("nan-yin", "nan-yin", "ageleia", "king");
    expect(calculate(nan, "me", "Frost", {}, db).damage.elemental).toBeCloseTo(1.16);
    expect(triggered(trait("nan-yin", "king", "nan-yin", "ageleia")).damage.elemental).toBe(1);
    expect(triggered(nan).damage.elemental).toBeCloseTo(1.16);
  });
  it("gates the ATK component of a matrix independently of the damage component", () => {
    const p = player("me", "Me");
    p.weapons = [
      { ...weapon("ene"), matrices: Array.from({ length: 4 }, () => piece("suit_SSR37", 3)) },
    ];
    const check = () =>
      triggered(collect(p, cat, db)).rows.filter((x) => x.rule.key.endsWith("SSR37/4pc/3"));
    expect(check().find((x) => x.rule.stat === "atk")?.state).toBe("missing");
    expect(check().find((x) => x.rule.stat === "final")?.state).toBe("active");
    const before = triggered(collect(p, cat, db)).attack.atk.matrices.sum;
    p.weapons[1] = weapon("ling-han");
    expect(triggered(collect(p, cat, db)).attack.atk.matrices.sum).toBeCloseTo(before + 12);
    expect(check().find((x) => x.rule.stat === "atk")).toMatchObject({
      state: "active",
      amount: 12,
    });
  });
  it("lets a single physical hit enable both parts of the same matrix", () => {
    const p = player("me", "Me");
    p.weapons = [
      {
        ...weapon("king"),
        matrices: [piece("suit_SSR23", 3), piece("suit_SSR23", 3), piece(), piece()],
      },
    ];
    const src = collect(p, cat, db);
    const trigger = src.find((x) => x.rule.sharedTrigger)!;
    const out = calculate(src, "me", "Physical", { [settingId(trigger)]: 1 }, db);
    expect(out.multiplier).toBeCloseTo(1.07 * 1.035);
    expect(new Set(out.rows.map((x) => x.id)).size).toBe(out.rows.length);
  });
  it("requires a chosen Scatter Technique and excludes the personal ATK term from team damage", () => {
    const ally = player("ally", "Fiona");
    ally.weapons = [
      { ...weapon("fiona"), matrices: Array.from({ length: 4 }, () => piece("suit_SSR29", 3)) },
      weapon("king"),
    ];
    const evaluate = () => triggered(collect(ally, cat, db));
    expect(evaluate().damage.final).toBe(1);
    ally.weapons[1] = weapon("kekelite");
    expect(evaluate().damage.final).toBe(1);
    ally.weapons[0].skills = ["GA_FPlayerQueenSkill_Skill1", ""];
    expect(evaluate().damage.final).toBeCloseTo(1.115);
    ally.weapons[0].id = "harly";
    expect(evaluate().damage.final).toBe(1);
  });
  it("counts either requested element once for a dual-element slot", () => {
    const me = player("me", "Me");
    me.weapons = [
      {
        ...weapon("harly"),
        matrices: [piece("suit_SSR34"), piece("suit_SSR34"), piece(), piece()],
      },
    ];
    const atk = () =>
      calculate(collect(me, cat, db), "me", "Physical", {}, db).rows.find(
        (x) => x.rule.stat === "atk",
      );
    expect(atk()).toMatchObject({ state: "active", amount: 14, equipped: 1 });
    me.weapons[0].id = "ene";
    expect(atk()?.state).toBe("composition");
  });
  it("excludes collection passives without removing active relic effects at four stars", () => {
    const p = player("me", "Me");
    p.relics = [piece("artifact_ssr_024", 4)];
    expect(triggered(collect(p, cat, db)).damage.final).toBeCloseTo(1.11);
    expect(
      Object.values(db.rules)
        .flat()
        .some((x) => /^relic\/.+\/star\/4$/.test(x.key) && /undeployed|not deployed/i.test(x.en)),
    ).toBe(false);
  });
  it("applies ignore and shred to raw RES, then converts it back to mitigation", () => {
    const impact = resistanceImpact(50, 30, 30);
    expect(impact.factor).toBeCloseTo(1.342281879, 8);
    expect(impact.effective).toBeCloseTo(32.885906, 5);
    expect(resistanceImpact(80, 30, 0).factor).toBeCloseTo(1.31578947);
    const first = resistanceImpact(85.01, 50, 0);
    const second = resistanceImpact(first.effective, 0, 18);
    expect(second.factor).toBeCloseTo(1.1534966);
    expect(second.effective).toBeCloseTo(69.92623);
    expect(resistanceImpact(85.01, 50, 18).factor).toBeCloseTo(first.factor * second.factor, 10);
    expect(resistanceImpact(0, 50, 30)).toEqual({ factor: 1, effective: 0 });
    expect(resistanceImpact(-20, 0, 0)).toEqual({ factor: 1, effective: -20 });
    expect(() => resistanceImpact(100, 50, 0)).toThrow();
  });
  it("includes the ally's resistance debuff in both damage and team gain", () => {
    const p = player("ally", "Lin");
    p.traitId = "lin";
    p.weapons[0] = weapon("lin");
    const sources = collect(p, cat, db);
    const result = calculate(
      sources,
      "me",
      "Frost",
      Object.fromEntries(sources.map((s) => [lineId(s), 1])),
      db,
      80,
    );
    expect(result.team).toBeCloseTo(1 / (1 - 0.8 * 0.07));
    expect(result.multiplier).toBeCloseTo(result.team!);
  });
  it("keeps Lan's umbrella ignore out of the build and stacks Huma once per rank", () => {
    const p = player("me", "Me");
    p.weapons = [weapon("lan", 5), weapon("ene"), weapon("aige")];
    p.weapons.forEach((w, i) => {
      w.matrices = Array.from({ length: 4 }, () => piece("suit_SSR10", i === 0 ? 0 : 1));
    });
    const result = triggered(collect(p, cat, db), "Flame");
    expect(result.ignore).toBe(0);
    expect(result.rows.find((r) => r.rule.stat === "hitIgnore")).toMatchObject({ amount: 60 });
    expect(
      result.rows
        .filter((r) => r.rule.stat === "enemyAtk" && r.source === "matrix/suit_SSR10")
        .map((x) => x.state),
    ).toEqual(["active", "active", "replaced"]);
    expect(result.damage.taken).toBeCloseTo(1.1);
    expect(result.multiplier).toBeCloseTo(1.1 * 1.012);
  });

  it("can trigger each Ene A6 effect independently, without stacking another copy", () => {
    const p = player("me", "Ene");
    p.weapons[0] = weapon("ene", 6);
    const sources = collect(p, cat, db);
    const defaults = calculate(sources, "me", "Frost", {}, db);
    expect(defaults.multiplier).toBeCloseTo(1.21);
    expect(defaults.breakdown.taken.filter(x => x.groups.length).map(x => [x.family, x.factor])).toEqual([
      ["finalDebuff", 1.1], ["elementalDebuff", 1.1],
    ]);
    expect(
      calculate(sources, "me", "Frost", { [defaults.rows[0].id]: 0 }, db).multiplier,
    ).toBeCloseTo(1.1);
    expect(
      triggered([...sources, ...collect({ ...p, id: "ally" }, cat, db)]).multiplier,
    ).toBeCloseTo(1.21);
    expect(triggered(sources, "Flame").multiplier).toBeCloseTo(1.1);
  });
  it("separates nearby targets, shielded hits and kills on KING", () => {
    const src = ally("me", "king", 6);
    const run = (settings: Record<string, number> = {}) =>
      calculate(src, "me", "Flame", settings, db);
    const key = (star: number) =>
      settingId(src.find((x) => x.rule.key === "weapon/king/A" + star)!);
    expect(run().damage.final).toBeCloseTo(1.3);
    expect(run().multiplier).toBeCloseTo(1.3 * 1.3);
    expect(run({ [key(3)]: 1, [key(6)]: 1 }).multiplier).toBeCloseTo(1.15 * 1.1);
    expect(run({ [key(5)]: 1, [key(6)]: 0 }).multiplier).toBeCloseTo(2.3);
    expect(calculate(ally("me", "king", 5), "me", "Flame", {}, db).damage.elemental).toBe(1);
    expect(calculate(ally("me", "king", 2), "me", "Flame", {}, db).multiplier).toBe(1);
  });
  it("uses one target and no kills in raids, with manual counts overriding the preset", () => {
    const p = player("me", "Me");
    p.weapons = [weapon("king", 6), weapon("aige", 3), weapon("wrenna", 6)];
    const run = (mode: "oow" | "raid", settings = {}) =>
      calculate(collect(p, cat, db, false, mode), p.id, "Volt", settings, db).rows;
    const raid = run("raid");
    const pack = run("oow");
    for (const [key, single, multiple] of [
      ["weapon/king/A3", 1, 2], ["weapon/king/A6", 0, 3],
      ["weapon/aige/A3", 1, 3], ["weapon/wrenna/A6", 0, 1],
    ] as const) {
      const matches = (x: BuffSource) => x.rule.key === key && !!x.rule.encounterCondition;
      expect(raid.find(matches)?.count).toBe(single);
      expect(pack.find(matches)?.count).toBe(multiple);
      const id = settingId(raid.find(matches)!);
      expect(run("raid", { [id]: multiple }).find(matches)?.count).toBe(multiple);
      expect(run("oow", { [id]: 0 }).find(matches)?.count).toBe(0);
    }
    expect(raid.find(x => x.rule.key === "weapon/wrenna/A6" && x.rule.pct === 28)?.state).toBe("active");
  });
  it("gates only the extra multi-target hits and the active weapon bonus", () => {
    const p = player("me", "Me");
    p.weapons = [weapon("lana", 6), weapon("lyncis", 5), weapon("salidy", 3)];
    const rows = (mode: "oow" | "raid", element: string) =>
      calculate(collect(p, cat, db, false, mode), p.id, element, {}, db).rows;
    const cube = (mode: "oow" | "raid") =>
      rows(mode, "Frost").find(x => x.rule.key === "weapon/lana/A6" && x.rule.pct === 20);
    expect(cube("oow")?.state).toBe("active");
    expect(cube("raid")?.count).toBe(0);
    const swish = () => rows("raid", "Frost").find(x => x.rule.key === "weapon/lyncis/A5" && x.rule.pct === 6);
    expect(swish()?.state).toBe("position");
    p.activeSlot = 1;
    expect(cube("oow")?.state).toBe("position");
    expect(swish()?.state).toBe("active");
    for (const mode of ["oow", "raid"] as const) {
      const salidy = rows(mode, "Flame").filter(x => x.rule.key === "weapon/salidy/A3");
      expect(salidy.find(x => x.rule.pct === 3)?.count).toBe(Number(mode === "oow"));
      expect(salidy.find(x => x.rule.pct === 25)?.state).toBe("active");
    }
  });
  it("uses the Global Pinnacle increase only at Liu Huo A6 and only for flame", () => {
    const effect = (rank: number) => ally("me", "liu-huo", rank).filter(x => x.rule.key === "weapon/liu-huo/A6");
    expect(triggered(effect(5), "Flame").damage.elemental).toBe(1);
    expect(triggered(effect(6), "Flame").damage.elemental).toBeCloseTo(1.14);
    expect(triggered(effect(6), "Volt").damage.elemental).toBe(1);
  });
  it("keeps off-hand and main-hand windows opt-in and owner only", () => {
    for (const [id, star, el, pct] of [
      ["umi", 3, "Physical", 25],
      ["brevey", 0, "Volt", 25],
      ["brevey", 0, "Frost", 10],
      ["brevey", 6, "Frost", 14],
      ["brevey", 6, "Volt", 35],
    ] as const) {
      const owner = player("me", "Main");
      owner.weapons = [weapon(id, star), weapon("king")];
      owner.activeSlot = el === "Volt" ? 0 : 1;
      const src = collect(owner, cat, db).filter(
        (x) => x.rule.defaultOff && x.source === "weapon/" + id,
      );
      const opt = calculate(src, "me", el, {}, db).rows.find((x) => x.rule.elements?.includes(el))!;
      const settings = { [settingId(opt)]: 1 };
      expect(calculate(src, "me", el, {}, db).damage.elemental).toBe(1);
      expect(calculate(src, "me", el, settings, db).damage.elemental).toBeCloseTo(1 + pct / 100);
      owner.activeSlot = 1 - owner.activeSlot;
      const swapped = collect(owner, cat, db).filter(
        (x) => x.rule.position && x.source === "weapon/" + id,
      );
      expect(calculate(swapped, "me", el, settings, db).damage.elemental).toBe(1);
      expect(calculate(src, "me", "Flame", settings, db).damage.elemental).toBe(1);
      expect(calculate(src, "other", el, settings, db).damage.elemental).toBe(1);
    }
  });
  it("replaces personal Power Scale on A6 and limits Ling Han to frost ATK", () => {
    const fox = (rank: number) => ally("me", "greyfox", rank);
    expect(calculate(fox(5), "me", "Frost", {}, db).damage.elemental).toBeCloseTo(1.12);
    expect(calculate(fox(6), "me", "Frost", {}, db).damage.elemental).toBeCloseTo(1.3);
    expect(triggered(fox(6)).damage.elemental).toBeCloseTo(1.025);
    expect(calculate(fox(6), "other", "Frost", {}, db).damage.elemental).toBe(1);
    const ling = ally("me", "ling-han", 1);
    expect(triggered(ling).atk).toBe(10);
    expect(triggered(ling, "Volt").atk).toBe(0);
    expect(calculate(ling, "other", "Frost", {}, db).atk).toBe(0);
    const yan = triggered(ally("me", "yanmiao", 6), "Physical");
    expect(yan.damage.final).toBe(1);
    expect(
      yan.rows
        .filter((row) => row.state === "conflict")
        .map((row) => row.rule.pct)
        .sort((a, b) => a - b),
    ).toEqual([8, 10]);
  });
  it.each(["suit_SSR11", "suit_SSR7", "suit_SSR5", "suit_SSR2", "suit_SSR9"])(
    "enables %s 2pc by default only while holding its carrier", id => {
      const me = player("me", "Me");
      me.weapons = [weapon("king"), { ...weapon("shiro"), matrices: [piece(id, 3), piece(id, 3), piece(), piece()] }];
      const run = (activeSlot: number) => calculate(collect({ ...me, activeSlot }, cat, db), "me", "Flame", {}, db)
        .rows.find(row => row.source === "matrix/" + id)!;
      expect(run(0).state).toBe("position");
      const held = run(1);
      expect(held.state).toBe("active");
      expect(held.count).toBe(held.limit);
    },
  );
  it("reads rank-dependent stack caps separately from the percent per hit", () => {
    const me = player("me", "Me");
    me.weapons = [
      {
        ...weapon("king"),
        matrices: [piece("suit_SSR9", 3), piece("suit_SSR9", 2), piece("suit_SSR9", 0), piece()],
      },
    ];
    const src = collect(me, cat, db);
    const initial = calculate(src, "me", "Flame", {}, db);
    const row = initial.rows.find((x) => x.rule.stat === "final")!;
    expect(row).toMatchObject({ limit: 16, count: 16, state: "active" });
    expect(calculate(src, "me", "Flame", { [row.id]: 0 }, db).multiplier).toBe(1);
    expect(calculate(src, "me", "Flame", { [row.id]: 20 }, db).multiplier).toBeCloseTo(1.16);
  });
  it("applies universal ATK once per winning Coco set and separately for Echo", () => {
    const p = player("ally", "Echo");
    p.weapons[0] = {
      ...weapon("aige", 1),
      matrices: [3, 3, 3, 3].map((n) => piece("suit_SSR3", n)),
    };
    const other = structuredClone(p);
    other.id = "other";
    other.weapons[0].matrices[2].stars = 0;
    const result = calculate([...collect(other, cat, db), ...collect(p, cat, db)], "me", "Frost", {}, db);
    expect(triggered(collect(p, cat, db)).common).toBe(35);
    const src = collect(p, cat, db);
    const full = calculate(src, "me", "Frost", {}, db);
    const comparison = slotBreakdown(full, "me", db).find((x) => x.kind === "matrix")!;
    expect(comparison.factor).toBeCloseTo(66500 / 58500);
    expect(comparison.baseGain).toBe(8000);
    expect(comparison.attackGain).toBe(20000);
    expect(result.common).toBe(50);
    expect(result.attack.common.allies.sum).toBe(50);
    expect(result.attack.atk.allies.sum).toBe(0);
    expect(result.multiplier).toBeCloseTo(72500 / 52500);
    expect(
      result.rows.find((r) => r.rule.group === "coco-4" && r.owner.id === "other"),
    ).toMatchObject({ state: "replaced", amount: 12.5 });
  });
  it("defaults to the highest Coco 4pc and counts each manually enabled rank once across all owners", () => {
    const sets = (id: string, ranks: number[]) => {
      const owner = player(id, id);
      owner.weapons = ranks.map((stars) => ({
        ...weapon("king"), matrices: Array.from({ length: 4 }, () => piece("suit_SSR3", stars)),
      }));
      return collect(owner, cat, db).filter((s) => s.rule.stat === "common");
    };
    const src = [...sets("me", [0, 2]), ...sets("ally", [1, 3]), ...sets("other", [1, 3])];
    const standard = calculate(src, "me", "Frost", {}, db);
    expect(standard.common).toBe(20);
    expect(standard.attack.common.allies.sum).toBe(2.5);
    const lower = { [settingId(src[0])]: 1 };
    expect(calculate(src, "me", "Frost", lower, db).common).toBe(32.5);
    const enabled = Object.fromEntries(src.map(row => [settingId(row), 1]));
    const stacked = calculate(src, "me", "Frost", enabled, db);
    expect(stacked.common).toBe(65);
    expect(stacked.attack.common.matrices.sum).toBe(30);
    expect(stacked.attack.common.allies.sum).toBe(35);
    expect(stacked.team).toBeCloseTo(78500 / 64500);
    expect(stacked.rows.filter(x => x.state === "active")).toHaveLength(4);
    const retained = calculate(src, "me", "Frost", { [settingId(src[1])]: 1 }, db);
    expect(retained.common).toBe(37.5);
    expect(retained.attack.common.allies.sum).toBe(20);
    expect(retained.solo.multiplier).toBe(standard.solo.multiplier);
    expect(calculate(src, "me", "Frost", { [settingId(src[3])]: 0, [settingId(src[5])]: 0 }, db).common).toBe(17.5);
  });

  it("adds both Echo trait ranks in a single factor for nearby allies, without self buffs", () => {
    const sources = [1200, 4000, 4000].flatMap((points, i) => {
      const owner = player(String(i), "Echo");
      owner.traitId = "aige";
      owner.traitPoints = points;
      return collect(owner, cat, db);
    });
    expect(triggered(sources).damage.final).toBeCloseTo(1.1);
    const settings = Object.fromEntries(sources.map((s) => [settingId(s), 1]));
    expect(calculate(sources, "0", "Frost", settings, db).damage.final).toBeCloseTo(1.06);
    expect(
      player("import", "Echo", { ...player("p", ""), traitId: "aige", traitPoints: 1200 })
        .traitPoints,
    ).toBe(1200);
  });
  it("accounts for each Echo's shield break and Moonchaser independently", () => {
    const sources = ["me", "ally"].flatMap((id) => {
      const owner = player(id, id);
      owner.weapons[0] = weapon("aige", 3);
      return collect(owner, cat, db);
    });
    const full = calculate(sources, "me", "Frost", {}, db);
    expect(full.attack.common.personal.sum).toBe(15);
    expect(full.attack.common.allies.sum).toBe(15);
    expect(full.atk).toBe(15);
    const debuffs = full.rows.filter((x) => x.rule.stat === "enemyAtk" && x.state === "active");
    expect(debuffs.map((x) => x.amount)).toEqual([15, 15]);
    const reduced = calculate(sources, "me", "Frost", { [settingId(debuffs[0])]: 1 }, db, 0, true);
    expect(reduced.rows.filter((x) => x.rule.stat === "enemyAtk").map((x) => x.amount)).toEqual([
      10, 30,
    ]);
    expect(reduced.atk).toBe(10);
    expect(reduced.multiplier).toBeCloseTo((64500 * 2.6) / (52500 * 2.5));
    expect(reduced.rows.find((x) => x.rule.stat === "atk")?.rule.links?.[0][2]).toContain("Physic");
  });
  it("activates Lin's trait by default only when its owner equips Lin", () => {
    const p = player("ally", "Lin");
    p.traitId = "lin";
    expect(triggered(collect(p, cat, db)).rows[0].state).toBe("missing");
    p.weapons[0] = weapon("lin");
    const rows = collect(p, cat, db);
    expect(calculate(rows, "me", "Frost", {}, db).shred).toBe(7);
    const trait = rows.find((x) => x.rule.stat === "shred")!;
    expect(calculate(rows, "me", "Frost", { [settingId(trait)]: 0 }, db).shred).toBe(0);
  });
  it("applies only the unconditional part of a set without its weapon", () => {
    const p = player("me", "Me");
    p.weapons[0] = {
      ...weapon("ene"),
      matrices: Array.from({ length: 4 }, () => piece("Suit_SSR65")),
    };
    const states = () =>
      triggered(collect(p, cat, db))
        .rows.filter((x) => x.rule.key === "matrix/Suit_SSR65/4pc/0")
        .map((x) => x.state);
    expect(states()).toEqual(["active", "missing"]);
    p.weapons[1] = weapon("ageleia");
    expect(states()).toEqual(["active", "active"]);
  });
  it("keeps alternative Crow backstabs distinct and links both electrified effects", () => {
    const source = ally("me", "wuwan", 1).filter((x) => x.rule.stat.startsWith("crit"));
    const rows = calculate(source, "me", "Volt", {}, db).rows;
    expect(rows.every((x) => x.rule.key === "weapon/wuwan/A1" && x.state === "pending")).toBe(true);
    expect(new Set(rows.map(lineId)).size).toBe(3);
    expect(new Set(rows.map(settingId)).size).toBe(2);
    const trigger = settingId(rows.find((s) => s.rule.stat === "critDamage")!);
    const result = calculate(rows, "me", "Volt", { [trigger]: 1 }, db);
    expect(
      result.rows
        .filter((x) => x.state === "active")
        .map((x) => x.amount)
        .sort((a, b) => a - b),
    ).toEqual([30, 100]);
    expect(result.multiplier).toBeCloseTo(1.8 / 1.375);
    expect(result.projection.excessCrit).toBe(75);
    const raid = calculate(source, "me", "Volt", { [trigger]: 1 }, db, 0, false, false, "general", { resistance: 80 });
    expect(raid.projection.critChance).toBeCloseTo(0.95);
    expect(raid.projection.excessCrit).toBe(0);
    expect(raid.multiplier).toBeCloseTo(1 + 0.95 * 0.8);
    expect(slotBreakdown(raid, "me", db)[0].factor).toBeCloseTo(raid.multiplier);
  });

  it("replaces the base Clover Cross crit stacks at A3", () => {
    const rates = (rank: number) =>
      calculate(
        ally("me", "annabella", rank).filter((x) => x.rule.stat === "critRate"),
        "me",
        "Flame",
        {},
        db,
      )
        .rows.filter((x) => x.state === "active")
        .map((x) => x.amount);
    expect(rates(2)).toEqual([15]);
    expect(rates(3)).toEqual([27]);
  });

  it("keeps archived boss evidence opt-in, personal, and restricted to the two scanned columns", () => {
    const source = (level: number) => ally("me", "asuka", level).filter((s) => s.rule.bossOnly);
    const row = source(3)[0]!;
    expect(row.rule.original).toBeUndefined();
    expect(row.rule.en).not.toContain("A.T. Field");
    expect(row.rule.links?.map(([m, a]) => m + "." + a).sort()).toEqual([
      "ModuleExtraType_WeaponActive.IceAtkExtraUpMult",
      "ModuleExtraType_WeaponActive.ThunderAtkExtraUpMult",
    ]);
    expect(calculate(source(3), "me", "Frost", {}, db).rows[0]?.state).toBe("pending");
    expect(triggered(source(2)).rows).toHaveLength(0);
    expect(triggered(source(3)).damage.elemental).toBeCloseTo(1.1);
    expect(triggered(source(3), "Volt").damage.elemental).toBeCloseTo(1.1);
    expect(triggered(source(3), "Physical").damage.elemental).toBe(1);
    expect(calculate(source(3), "other", "Volt", { [settingId(row)]: 1 }, db).rows).toHaveLength(0);
  });
  it("uses the A5 Mobius value once, only while wielded and manually activated", () => {
    const p = player("me", "Test");
    p.weapons = [weapon("umi", 5), weapon("claudia")];
    const get = () => collect(p, cat, db).filter((s) => s.rule.key === "weapon/umi/A5");
    expect(calculate(get(), "me", "Physical", {}, db).multiplier).toBe(1);
    expect(triggered(get(), "Physical").damage.elemental).toBeCloseTo(1.15);
    expect(triggered(get(), "Frost").multiplier).toBe(1);
    p.activeSlot = 1;
    expect(triggered(get(), "Physical").rows[0]?.state).toBe("position");
    p.weapons[0] = weapon("umi", 4);
    expect(triggered(get(), "Physical").rows).toHaveLength(0);
  });
  it("keeps Reverse Tide separate from RES, capped at five ticks and limited to Benediction", () => {
    const rows = (level: number, other?: string) =>
      ally("support", "greyfox", level, other).filter((s) => s.rule.stat === "critShred");
    const healer = rows(3, "kekelite");
    expect(triggered(rows(2, "kekelite")).rows).toHaveLength(0);
    expect(triggered(rows(3, "king")).rows[0]?.state).toBe("role");
    const result = calculate(healer, "me", "Volt", { [settingId(healer[0])]: 8 }, db, 85);
    expect(result.rows[0]).toMatchObject({ state: "active", count: 5, amount: 10 });
    expect(result.shred).toBe(0);
    expect(result.multiplier).toBe(1);
  });
  it("separates Fortitude crit effects for the wearer and nearby targets at every matrix rank", () => {
    for (let stars = 0; stars <= 3; stars++) {
      const p = player("tank", "Tank");
      p.weapons = [weapon("meryl-ironheart"), weapon("saki-fuwa")];
      p.weapons[0].matrices = Array.from({ length: 4 }, () => piece("suit_SSR49", stars));
      const stats = () =>
        collect(p, cat, db).filter(
          (s) => s.rule.key.includes("/4pc/") && s.rule.stat.startsWith("crit"),
        );
      const me = calculate(stats(), "tank", "Frost", {}, db);
      expect(me.rows.map((x) => [x.rule.stat, x.amount, x.state])).toEqual([
        ["critRate", 7, "active"],
        ["critShred", 8, "active"],
      ]);
      expect(me.multiplier).toBeCloseTo((1 + 0.82 * 0.5) / 1.375);
      expect(triggered(stats()).rows.map((x) => x.rule.stat)).toEqual(["critShred"]);
      p.weapons[1] = weapon("king");
      expect(triggered(stats()).rows[0]?.state).toBe("role");
    }
  });
  it("separates Lana A6 passive from the manual multi-enemy modifier", () => {
    const p = player("me", "Me");
    p.weapons = [weapon("lana", 6), weapon("king")];
    const src = () => collect(p, cat, db).filter((s) => s.rule.key === "weapon/lana/A6");
    const multi = src().find((s) => s.rule.pct === 20)!;
    expect(multi.rule.links?.map((l) => l[0])).toEqual(["ModuleExtraType_WeaponActive"]);
    const initial = calculate(src(), "me", "Frost", {}, db);
    expect(initial.damage.final).toBeCloseTo(1.21);
    expect(initial.damage.elemental).toBeCloseTo(1.08);
    expect(initial.rows.find((r) => r.rule.pct === 21)?.rule.links?.map((l) => l[0])).toEqual([
      "ModuleExtraType_WeaponPassive",
    ]);
    const settings = { [settingId(multi)]: 1 };
    expect(calculate(src(), "me", "Frost", settings, db).damage.final).toBeCloseTo(1.21 * 1.2);
    expect(calculate(src(), "ally", "Frost", settings, db).damage.final).toBe(1);
    p.activeSlot = 1;
    expect(calculate(src(), "me", "Frost", settings, db).damage.final).toBeCloseTo(1.21);
    p.weapons[0] = weapon("lana", 5);
    expect(calculate(src(), "me", "Frost", settings, db).rows).toHaveLength(0);
  });
  it("gates Lana's crit bonuses on the weapon without applying crit ignore to elemental RES", () => {
    const p = player("me", "Test");
    p.weapons = [weapon("king")];
    p.weapons[0].matrices = Array.from({ length: 4 }, () => piece("Suit_SSR63", 3));
    const src = () => collect(p, cat, db).filter((s) => s.rule.stat.startsWith("crit"));
    expect(triggered(src()).rows.map((x) => x.state)).toEqual(["missing", "missing"]);
    p.weapons.push(weapon("lana"));
    const result = triggered(src());
    expect(result.rows.map((x) => [x.rule.stat, x.amount])).toEqual([
      ["critIgnore", 15],
      ["critDamage", 19],
    ]);
    expect(result.ignore).toBe(0);
    expect(result.multiplier).toBeCloseTo((1 + 0.75 * 0.69) / 1.375);
  });
  it("keeps the selected matrix rank in both the base and conditional effect", () => {
    for (let stars = 0; stars <= 3; stars++) {
      const rules = db.rules["matrix/Suit_SSR63/4pc/" + stars];
      expect(rules.map((r) => r.stat).sort()).toEqual(["critDamage", "elemental", "final"]);
      for (const r of rules)
        expect([...new Set(r.links?.map((l) => l[2]))]).toEqual([
          "Buff_Matrix128_Lana_DmgUp_Lv" + (stars + 1) + ".json",
        ]);
    }
  });
  it("locks a link to one DD when switching targets, with a manual override", () => {
    const support = player("s", "Healer");
    support.weapons = [weapon("fiona"), weapon("kekelite")];
    const team = () => [
      ...collect(support, cat, db),
      ...ally("a", "king", 0, "claudia"),
      ...ally("b", "king", 0, "claudia"),
    ];
    const gain = (id: string) => calculate(team(), id, "Frost", {}, db).flatAtk;
    expect([gain("a"), gain("b")]).toEqual([20000, 0]);
    support.linkedId = "b";
    expect([gain("a"), gain("b")]).toEqual([0, 20000]);
  });
  it("allows Fiona to link a tank or healer without applying the damage dealer ATK transfer", () => {
    const team = presetTeam(PRESET_FROST_4P, cat);
    const caster = team.find((p) => p.weapons.some((w) => w.id === "fiona"))!;
    const sources = team.flatMap((p) => collect(p, cat, db));
    const teammates = new Map(
      sources.filter((s) => s.owner.id !== caster.id).map((s) => [s.owner.role, s.owner.id]),
    );
    expect(buffLinks(sources).get(caster.id)?.recipient).toBe(teammates.get("dps"));
    for (const role of ["tank", "healer"]) {
      const chosen = teammates.get(role)!;
      expect(chosen).toBeDefined();
      const linked = setLinkPartner(team, caster.id, chosen).flatMap((p) => collect(p, cat, db));
      expect(buffLinks(linked).get(caster.id)?.recipient).toBe(chosen);
      for (const id of teammates.values())
        expect(calculate(linked, id, "Frost", {}, db).flatAtk).toBe(0);
    }
  });
  it("restricts Scatter to selected techniques, enhanced Hydro replaces the base and Maelstrom adds on physical only", () => {
    const p = player("me", "Me");
    p.weapons = [weapon("fiona"), weapon("kekelite")];
    const run = (target = "me", el = "Physical") =>
      calculate(collect(p, cat, db), target, el, {}, db);
    p.weapons[0].skills = ["GA_FPlayerQueenSkill_Skill1", "GA_FPlayerQueenSkill_Skill4"];
    expect(run().damage.elemental).toBeCloseTo(1.06);
    expect(run("other").damage.elemental).toBe(1);
    p.traitId = "fiona";
    expect(run().damage.elemental).toBeCloseTo(1.12);
    expect(run().damage.final).toBeCloseTo(1.59 * 1.18);
    expect(run("me", "Volt").damage.final).toBeCloseTo(1.26 * 1.18);
    expect(run("other").shred).toBe(0);
    p.weapons[0].skills = ["GA_FPlayerQueenSkill_Skill6", "GA_FPlayerQueenSkill_Skill5"];
    p.maxHp = 1600000;
    expect(run().damage.elemental).toBeCloseTo(1.09);
    p.maxHp++;
    expect(run().damage.elemental).toBeCloseTo(1.16);
    expect(run("other").shred).toBe(10);
  });
  it("distinguishes the owner's Fiona bonus from Heartlight shared with teammates", () => {
    const p = player("me", "Me");
    p.weapons = [weapon("fiona"), weapon("kekelite")];
    p.weapons[0].skills = ["GA_FPlayerQueenSkill_Skill3", ""];
    const run = (id: string, target = "me") => {
      p.weapons[0].matrices = Array.from({ length: 4 }, () => piece(id, 3));
      return calculate(
        collect(p, cat, db).filter((x) => x.rule.key.includes("/4pc/")),
        target,
        "Frost",
        {},
        db,
      ).damage.final;
    };
    expect(run("suit_SSR29")).toBeCloseTo(1.165);
    expect(run("Suit_SSR59", "ally")).toBeCloseTo(1.3);
    p.baseAtk = 30000;
    expect(run("suit_SSR29")).toBeCloseTo(1.145);
    expect(run("suit_SSR29", "ally")).toBeCloseTo(1.115);
    p.baseAtk = 50000;
    expect(run("Suit_SSR59")).toBeCloseTo(1.25);
    expect(run("Suit_SSR59", "ally")).toBeCloseTo(1.25);
    p.baseAtk = 90000;
    expect(run("Suit_SSR59")).toBeCloseTo(1.3);
  });
  it("uses the same crit expectation for Gray Fox, solo damage and team gain", () => {
    const heal = player("support", "Support");
    heal.weapons = [weapon("greyfox"), weapon("kekelite")];
    heal.weapons[0].matrices = Array.from({ length: 4 }, () => piece("suit_SSR51", 3));
    const dd = player("me", "Me");
    dd.weapons = [weapon("lana")];
    dd.weapons[0].matrices = Array.from({ length: 4 }, () => piece("Suit_SSR63", 3));
    const src = [...collect(heal, cat, db), ...collect(dd, cat, db)].filter(
      (s) => s.rule.stat === "critDamage" || s.rule.stat === "critRate",
    );
    const full = calculate(src, "me", "Frost", {}, db);
    expect(full.multiplier).toBeCloseTo((1 + 0.95 * 0.81) / 1.375);
    expect(full.critRate).toBe(20);
    expect(full.critDamage).toBe(31);
    const slots = slotBreakdown(full, "me", db);
    expect(slots.find((s) => s.first.owner.id === "support")?.factor).toBeCloseTo(
      (1 + 0.95 * 0.81) / (1 + 0.75 * 0.69),
    );
    expect(slots.find((s) => s.first.owner.id === "me")?.factor).toBeCloseTo((1 + 0.95 * 0.81) / (1 + 0.95 * 0.62));
    expect(full.solo.multiplier).toBeCloseTo((1 + 0.75 * 0.69) / 1.375);
    expect(full.team).toBeCloseTo((1 + 0.95 * 0.81) / (1 + 0.75 * 0.69));
    heal.weapons[1] = weapon("king");
    const other = calculate(collect(heal, cat, db), "me", "Frost", {}, db);
    expect(other.critRate).toBe(0);
    expect(other.critDamage).toBe(0);
  });
  it("keeps the team Heartlight file out of the personal rank bonus", () => {
    const p = player("me", "Me");
    p.weapons = [weapon("lechesis"), weapon("kekelite")];
    for (const stars of [0, 1, 2, 3]) {
      p.weapons[0].matrices = Array.from({ length: 4 }, () => piece("Suit_SSR59", stars));
      const bonuses = collect(p, cat, db).filter(
        (s) => s.rule.key.includes("/4pc/") && s.rule.stat === "final",
      );
      const files = (team: boolean) =>
        bonuses
          .filter((s) => Boolean(s.rule.team) === team)
          .flatMap((s) => s.rule.links?.map((l) => l[2]));
      expect(files(true)).toEqual(["Buff_Matrix120_AssistFinDmgUp.json"]);
      expect(files(false)).toEqual(["Buff_Matrix120_Level" + (stars + 1) + ".json"]);
    }
  });
  it("keeps Painter's rank-specific base attack separate from percentage ATK", () => {
    const p = player("support", "Me");
    p.weapons = [weapon("harly"), weapon("fiona"), weapon("kekelite")];
    for (const stars of [0, 1, 2, 3]) {
      p.weapons[0].matrices = Array.from({ length: 4 }, () => piece("Suit_SSR72", stars));
      const src = collect(p, cat, db).filter((s) => s.source === "matrix/Suit_SSR72");
      const out = calculate(src, "me", "Frost", {}, db);
      expect(out.flatAtk).toBe((stars + 1) * 4000);
      expect(out.multiplier).toBeCloseTo(1 + out.flatAtk / 52500);
      expect(out.atk).toBe(0);
      expect(calculate(src, "me", "Altered", {}, db).flatAtk).toBe(0);
    }
  });
  it("switches Arctic Bite at A6 without tripling ignore, and uses the confirmed Unity value", () => {
    for (const level of [5, 6]) {
      const out = calculate(ally("me", "yanuo", level), "me", "Volt", {}, db);
      expect(out.ignore).toBe(15);
      expect(out.damage.elemental).toBeCloseTo(level === 5 ? 1.09 : 1.27);
    }
    expect(calculate(ally("me", "yulan", 0), "me", "Frost", {}, db).ignore).toBe(15);
  });
  it("uses 3% per kill instead of adding it to Battle Analyzer's original 2%", () => {
    const p = player("me", "Me");
    for (const [stars, factor] of [
      [2, 1.2],
      [3, 1.3],
      [5, 1.45],
    ]) {
      p.relics = [piece("artifact_ssr_029", stars)];
      expect(calculate(collect(p, cat, db), "me", "Frost", {}, db).damage.final).toBeCloseTo(
        factor,
      );
    }
  });
  it("adds Aqua Prison once per caster and substitutes the improved value only for the trait owner", () => {
    function prison(id: string, trait = false) {
      const p = player(id, id);
      p.weapons = [weapon("fiona"), weapon("kekelite")];
      p.weapons[0].skills = ["GA_FPlayerQueenSkill_Skill5", ""];
      if (trait) {
        p.traitId = "fiona";
        p.traitPoints = 4000;
      }
      return collect(p, cat, db).filter((s) => s.rule.group === "aqua-prison");
    }
    const sources = [...prison("a"), ...prison("b")];
    expect(triggered(sources).shred).toBe(16);
    expect(triggered([...sources, ...prison("c", true)]).shred).toBe(26);
    expect(triggered([...sources, ...prison("c"), ...prison("d")])).toMatchObject({
      shred: 30,
      excessShred: 2,
    });
  });
  it.each([[2, 3], [3, 2]])("uses just the higher Fiona 2pc ATK for %i★ and %i★ on separate weapons", (a, b) => {
    const owner = player("me", "Me");
    owner.weapons = [weapon("fiona"), weapon("kekelite")];
    [a, b].forEach((stars, index) => {
      owner.weapons[index].matrices = [piece("suit_SSR29", stars), piece("suit_SSR29", stars), piece(), piece()];
    });
    const sets = collect(owner, cat, db).filter(s => s.source === "matrix/suit_SSR29");
    const result = triggered(sets);
    expect(result.rows.filter(row => row.state === "active").map(row => row.level)).toEqual([3]);
    expect(result.attack.atk.matrices.sum).toBeCloseTo(22);
  });
  it("counts the highest active Fiona 4pc rank once regardless of party order", () => {
    const sets = [2, 3, 3].map((stars, i) => {
      const owner = player(String(i), "Support");
      owner.weapons = [weapon("fiona"), weapon("kekelite")];
      owner.weapons[0].skills = ["GA_FPlayerQueenSkill_Skill3", ""];
      owner.weapons[0].matrices = Array.from({ length: 4 }, () => piece("suit_SSR29", stars));
      return collect(owner, cat, db).filter(s => s.source === "matrix/suit_SSR29" && s.rule.team);
    });
    for (const order of [sets, [...sets].reverse()]) {
      const result = triggered(order.flat());
      expect(result.damage.final).toBeCloseTo(1.115);
      expect(result.rows.filter(row => row.state === "active").map(row => row.level)).toEqual([3]);
    }
  });
  it("credits only the first eligible Icefrost pair even when a later set has more stars", () => {
    const pairs = [0, 1, 2, 3].map(stars => {
      const owner = player(String(stars), "Support");
      owner.weapons = [weapon("greyfox"), weapon("kekelite")];
      owner.weapons[0].matrices = [piece("suit_SSR17", stars), piece("suit_SSR17", stars), piece(), piece()];
      return collect(owner, cat, db).filter(s => s.source === "matrix/suit_SSR17");
    });
    for (const first of pairs) {
      const result = triggered([first, ...pairs.filter(pair => pair !== first)].flat());
      expect(result.damage.taken).toBeCloseTo(1.05);
      expect(result.rows.filter(row => row.state === "active").map(row => row.owner.id)).toEqual([first[0].owner.id]);
      expect(result.rows.filter(row => row.state === "replaced")).toHaveLength(3);
    }
  });
  it("applies Icefrost to the team only with the wearer's resonance and keeps Flashfreeze personal", () => {
    const p = player("ally", "Ally");
    p.weapons = [weapon("greyfox"), weapon("kekelite")];
    p.weapons[1].matrices = Array.from({ length: 4 }, () => piece("suit_SSR17", 3));
    const set = () => collect(p, cat, db).filter((x) => x.source === "matrix/suit_SSR17");
    expect(triggered(set()).damage).toMatchObject({ taken: 1.05, elemental: 1 });
    expect(calculate(set(), "ally", "Frost", {}, db).damage.elemental).toBeCloseTo(1.17);
    expect(triggered(set(), "Volt").damage.taken).toBe(1);
    p.weapons[0] = weapon("king");
    expect(triggered(set()).rows[0].state).toBe("composition");
  });
  it("adds Ene, Saki and one Force Impact in the Frost preset without duplicating resonance", () => {
    const players = presetTeam(PRESET_FROST_4P, cat);
    const target = players.find((p) => p.weapons.some((w) => w.id === "ageleia"))!;
    const result = calculate(
      players.flatMap((p) => collect(p, cat, db)),
      target.id,
      "Frost",
      {},
      db,
    );
    const group = result.groups.find((g) => g.key === "taken/NoModule::IceAtkBeExtraUpMult")!;
    expect(group.lines.map((l) => l.amount).sort((a, b) => a - b)).toEqual([5, 10, 25]);
    expect(group.factor).toBeCloseTo(1.4);
    for (const mode of ["slot", "requirement", "character"] as const) {
      const groups = slotBreakdown(result, target.id, db, mode, cat);
      const resonance = groups.find(slot => slot.kind === "resonance" && slot.first.owner.id === target.id)!;
      expect(resonance.factor).toBeGreaterThan(1);
      expect(groups.filter(slot => slot.kind === "weapon").flatMap(slot => slot.rows)
        .some(row => row.slot === "resonance" || row.slot === "role")).toBe(false);
      expect(groups.at(-1)?.kind).toBe("reaction");
      expect(groups.at(-1)?.factor).toBeCloseTo(1.4 / 1.15);
      expect(groups.slice(0, -1).flatMap((slot) => slot.rows).some((row) => row.rule.reaction)).toBe(false);
    }
    expect(
      result.rows.some(
        (x) => x.rule.key.includes("GreyFoxSp_Ice_Resonance") && x.state === "unknown",
      ),
    ).toBe(false);
    const active = result.rows.filter(
      (x) => x.slot === "resonance" && x.state === "active" && x.rule.elements?.includes("Frost"),
    );
    expect(active).toHaveLength(1);
    expect(active[0]).toMatchObject({ amount: 15, rule: { stat: "atk" } });
  });
  it("shares charged reactions across allies and both orders, including Hipper", () => {
    const p = player("me", "Me");
    p.weapons = [weapon("harly"), weapon("zoey"), weapon("ciper")];
    const solo = collect(p, cat, db).filter((x) => x.rule.reaction);
    for (const element of ["Flame", "Physical", "Volt", "Frost"]) {
      const self = triggered(solo, element);
      expect(self.rows).toHaveLength(1);
      expect(self.damage.taken).toBeCloseTo(1.1);
      const allies = collect({ ...p, id: "ally" }, cat, db).filter((x) => x.rule.reaction);
      expect(triggered(allies, element).damage.taken).toBeCloseTo(1.25);
      const team = triggered([...allies, ...solo], element);
      expect(team.rows).toHaveLength(1);
      expect(team.team).toBeCloseTo(1.25 / 1.1);
      expect(
        calculate([...allies, ...solo], "me", element, { [team.rows[0].id]: 0 }, db).damage.taken,
      ).toBe(1);
    }
    const ene = collect({ ...p, weapons: [weapon("ene", 6)] }, cat, db);
    const ally = collect({ ...p, id: "ally", weapons: [weapon("gefion")] }, cat, db).filter(
      (x) => x.rule.reaction,
    );
    expect(triggered([...ene, ...ally]).damage.taken).toBeCloseTo(1.1 * 1.35);
    expect(calculate([...ene, ...ally], "me", "Frost", {}, db, 0, true).damage.taken).toBeCloseTo(
      1.1 * 1.35,
    );
  });
  it("limits Dawnshade's enemy ATK penalty to its physical skill while in hand", () => {
    const p = player("me", "Me");
    p.weapons = [{ ...weapon("nemesisbs", 0), element: "Physical" }, weapon("king", 0)];
    const get = () => collect(p, cat, db).filter(x => x.rule.stat === "enemyAtk");
    const settings = { [settingId(get()[0])]: 1 };
    const effect = () => calculate(get(), p.id, "Physical", settings, db).rows[0];
    expect(effect().state).toBe("active");
    p.activeSlot = 1;
    expect(effect().state).toBe("position");
    p.weapons[0].element = "Frost";
    expect(get()).toHaveLength(0);
  });
  it("keeps Dawnshade's Frost and Volt ATK resonance when switching forms", () => {
    const p = player("me", "Me");
    for (const element of ["Frost", "Volt"]) {
      p.weapons = [{ ...weapon("nemesisbs", 0), element }, weapon("wrenna", 0)];
      const resonance = collect(p, cat, db).filter((x) => x.slot === "resonance");
      expect(resonance).toHaveLength(1);
      expect(resonance[0]).toMatchObject({
        source: "weapon/nemesisbs",
        rule: { elements: [element], pct: 15, stat: "atk" },
      });
      p.weapons.pop();
      expect(collect(p, cat, db).some((x) => x.slot === "resonance")).toBe(false);
    }
  });
  it("adds party copies to each A3 owner's own final damage column, counting the owner once", () => {
    const me = player("me", "Me");
    me.weapons[0] = weapon("nemesisbs", 3);
    const raid = Array.from({ length: 9 }, (_, i) =>
      collect({ ...me, id: String(i) }, cat, db));
    const calc = (size: number, id = "0") => calculate(raid.slice(0, size).flat(), id, "Frost", {}, db);
    expect(calc(1).multiplier).toBeCloseTo(1.1 * 1.02);
    for (const id of ["0", "1", "2"]) {
      const trio = calc(3, id);
      expect(trio.multiplier).toBeCloseTo(1.1 * 1.08);
      expect(trio.rows.filter(x => x.rule.previewCopies)).toHaveLength(1);
      expect(trio.team).toBeCloseTo(1.08 / 1.02);
    }
    const result = calc(8);
    expect(result.rows.find((row) => row.rule.previewCopies)).toMatchObject({
      state: "active",
      count: 8,
      amount: 16,
    });
    expect(result.ignore).toBe(30);
    expect(result.multiplier).toBeCloseTo(1.1 * 1.18);
    expect(calc(9).multiplier).toBeCloseTo(result.multiplier);
    const ally = player("ally", "Ally");
    ally.weapons[0] = weapon("nemesisbs", 0);
    const mixed = [...raid[0]!, ...collect(ally, cat, db), ...collect(player("outsider", "Other"), cat, db)];
    expect(calculate(mixed, "0", "Frost", {}, db).damage.final).toBeCloseTo(1.1 * 1.06);
    for (const target of ["ally", "outsider"]) {
      expect(calculate(mixed, target, "Frost", {}, db).rows.some(x => x.rule.previewCopies)).toBe(false);
    }
    const copies = result.rows.find(row => row.rule.previewCopies)!;
    expect(calculate(raid.flat(), "0", "Frost", {[settingId(copies)]: 0}, db).multiplier).toBeCloseTo(1.1 * 1.02);
    me.weapons[0] = weapon("nemesisbs", 6);
    expect(
      triggered(collect(me, cat, db)).rows.find((x) => x.rule.stat === "shieldIgnore")?.amount,
    ).toBe(70);
  });
  it("adds passive advancements by attribute and keeps hit coefficients out", () => {
    const me = player("me", "Me");
    me.weapons[0] = weapon("ageleia", 6);
    const src = collect(me, cat, db);
    expect(triggered(src).multiplier).toBeCloseTo(1.3 * 1.27 * 1.1);
    expect(triggered(src, "Volt").multiplier).toBeCloseTo(1.3 * 1.1);
    me.weapons[0] = weapon("ageleia", 1);
    expect(triggered(collect(me, cat, db)).multiplier).toBeCloseTo(1.09 * 1.1);
    me.weapons[0] = weapon("berry", 6);
    expect(triggered(collect(me, cat, db), "Physical").multiplier).toBeCloseTo(1.31 * 1.2 * 1.1);
  });
  it("counts each matching weapon once and distinguishes thresholds from scaling", () => {
    const me = player("me", "Me");
    me.traitId = "ling-han";
    me.weapons = [weapon("yulan"), weapon("ling-han"), weapon("antoria")];
    expect(triggered(collect(me, cat, db)).damage.elemental).toBeCloseTo(1.075);
    me.traitId = "yulan";
    expect(triggered(collect(me, cat, db)).damage.elemental).toBeCloseTo(1.08);
    me.weapons[2] = weapon("king");
    expect(triggered(collect(me, cat, db)).damage.elemental).toBe(1);
    me.traitId = "icarus";
    // Isolate Ling Han’s discharge and trait from the separate Attack resonance.
    const withoutRole = () => triggered(collect(me, cat, db).filter((s) => s.slot !== "role"));
    expect(withoutRole().damage.final).toBeCloseTo(1.08);
    me.weapons[2] = weapon("icarus");
    // Elementalist adds one distinct element to the same passive column as Ling Han.
    expect(withoutRole().damage.final).toBeCloseTo((1.08 + 0.015) * 1.15);
  });
  it("gives the selected player one independent class column in solo and team play", () => {
    const run = (...names: string[]) => {
      const p = player("me", "Me");
      p.weapons = names.map((id) => weapon(id, 0));
      return collect(p, cat, db).filter((s) => s.slot === "role");
    };
    const attack = run("king", "ruby"),
      balance = run("king", "ene", "kekelite");
    expect(run("king", "ene")).toHaveLength(0);
    for (const [src, base, group] of [
      [attack, 1.1, 1.5],
      [balance, 1.05, 1.4],
    ] as const) {
      expect(src).toHaveLength(1);
      const out = calculate(src, "me", "Frost", {}, db, 0, false, true);
      expect(out.damage.final).toBeCloseTo(group);
      expect(out.solo.final).toBeCloseTo(base);
      expect(out.rows[0]?.damageColumn).toBe(
        "ModuleExtraType_ProfessionPassive::FinalDamageExtraUpMult",
      );
      expect(
        calculate(src, "me", "Frost", { [settingId(src[0]!)]: 0 }, db, 0, false, true).damage.final,
      ).toBe(1);
    }
  });
  it("gates the separate R5 Normal bonus by Micro Attack and grievous", () => {
    const p = player("me", "Me");
    p.relics = [piece("artifact_ssr_016", 5)];
    const src = collect(p, cat, db);
    const out = calculate(src, "me", "Frost", {}, db);
    expect(out.damage.final).toBeCloseTo(1.19);
    const burst = src.find((s) => s.rule.pct === 15)!;
    expect(calculate(src, "me", "Frost", { [settingId(burst)]: 0 }, db).damage.final).toBeCloseTo(
      1.04,
    );
    const wound = calculate(src, "me", "Frost", {}, db, 0, true);
    expect(wound.damage.final).toBeCloseTo(1.19 * 1.04);
    const micro = wound.rows.find((x) => x.rule.requiresWound)!;
    expect(micro.rule.links?.[0]?.[0]).toBe("NoModule");
    expect(
      calculate(src, "me", "Frost", { [settingId(micro)]: 0 }, db, 0, true).damage.final,
    ).toBeCloseTo(1.15);
    const charged = [...src, ...ally("other", "claudia", 1).filter((x) => x.rule.reaction)];
    expect(calculate(charged, "me", "Frost", {}, db).damage.final).toBeCloseTo(1.19 * 1.04);
    for (const grouped of [false, true]) {
      const fusion = ally(grouped ? "other2" : "me", "gefion", 1).filter((x) => x.rule.reaction);
      const sources = [...(grouped ? charged : src), ...fusion];
      const run = (settings = {}) =>
        calculate(sources, "me", "Frost", settings, db, 0, true);
      expect(run().damage.taken).toBeCloseTo(grouped ? 1.25 : 1.1);
      expect(run().damage.final).toBeCloseTo(1.19);
      expect(run({ [settingId(burst)]: 0 }).damage.final).toBeCloseTo(1.04);
      expect(run({ [settingId(fusion[0]!)]: 0 }).damage.final).toBeCloseTo(1.19 * 1.04);
    }
    p.relics = [piece("artifact_ssr_016", 4)];
    expect(calculate(collect(p, cat, db), "me", "Frost", {}, db, 0, true).damage.final).toBeCloseTo(
      1.19,
    );
  });
  it("uses the matrix rank and requires enough matching weapons", () => {
    const me = player("me", "Me");
    me.weapons[0] = {
      ...weapon("king"),
      matrices: [3, 3, 3, 1].map((n) => piece("suit_SSR21", n)),
    };
    const run = () => calculate(collect(me, cat, db), "me", "Flame", {}, db);
    // Two 4.2% stacks from the strongest pair, then the 1-star four-piece bonus.
    expect(run().multiplier).toBeCloseTo(1.084 * (1 + 0.798 * 0.5) / 1.375);
    me.weapons[1] = weapon("salidy");
    // The second DPS weapon also activates the independent solo Attack multiplier.
    expect(run().damage.final).toBeCloseTo(1.164 * 1.1);
    expect(run().atk).toBe(15);
    expect(run().multiplier).toBeCloseTo(1.164 * 1.1 * 1.1 * (2.65 / 2.5) * (1 + 0.798 * 0.64) / 1.375);
  });
  it("adds Coco, Buff Dealer and one shield in Normal, then multiplies Battle Eye", () => {
    const me = player("me", "Me");
    me.relics = [piece("artifact_ssr_024", 5), piece("artifact_ssr_025", 5)];
    const ally = player("ally", "Support");
    ally.weapons = [weapon("kekelite", 3)];
    ally.relics = [piece("artifact_ssr_002", 5), piece("artifact_ssr_005", 5)];
    const second = player("second", "Shield");
    second.relics = [piece("artifact_ssr_002", 5), piece("artifact_ssr_026", 5)];
    const src = [me, ally, second].flatMap((p) => collect(p, cat, db));
    const result = calculate(src, "me", "Frost", {}, db);
    const total = (family: string) =>
      result.breakdown.final.find((p) => p.family === family)!.groups.map((g) => g.sum);
    expect(total("normal")).toEqual([81]);
    expect(total("relic")).toEqual([15]);
    expect(result.damage.final).toBeCloseTo(1.81 * 1.15);
    expect(result.damage.taken).toBeCloseTo(1.2 * 1.08);
    expect(result.team).toBeCloseTo((1.81 * 1.2 * 1.08) / 1.16);
  });
  it("splits weapon gains by activation and keeps rounded contributions equal to the slot total", () => {
    const { players, target, element } = presetLineup(PRESET_FROST_4P, cat, db);
    const sources = players.flatMap(p => collect(p, cat, db, p.id === target, "oow", p.id === target));
    const run = (settings: Record<string, number>) => {
      const result = calculate(sources, target, element, settings, db, 80, false, true);
      return slotBreakdown(result, target, db).find(slot => slot.source === "weapon/kekelite")!;
    };
    const slot = run({});
    const skill = slot.contributions.find(c => c.row.rule.activation === "skill")!;
    const discharge = slot.contributions.find(c => c.row.rule.activation === "discharge")!;
    expect(skill.gain).toBeGreaterThan(0);
    expect(discharge.gain).toBeGreaterThan(0);
    expect(slot.contributions.reduce((sum, c) => sum + c.gain!, 0)).toBeCloseTo(parseFloat(impactText(slot.factor)), 8);
    const disabled = run({ [settingId(skill.row)]: 0 });
    expect(disabled.contributions.some(c => c.row.rule.activation === "skill")).toBe(false);
    expect(disabled.contributions.some(c => c.row.rule.activation === "discharge")).toBe(true);
    expect(disabled.factor).toBeLessThan(slot.factor!);
  });
  it("attributes matrix, trait and relic effects without losing capped bonuses or double counting", () => {
    const { players, target, element } = presetLineup(PRESET_PHYSICAL_4P, cat, db);
    const sources = players.flatMap(p => collect(p, cat, db));
    const result = calculate(sources, target, element, {}, db, 80, false, true);
    const slots = slotBreakdown(result, target, db);
    for (const kind of ["matrix", "trait", "relic"]) {
      const active = slots.filter(s => s.kind === kind && s.factor! > 1);
      expect(active.length).toBeGreaterThan(0);
      for (const s of active) {
        expect(s.contributions.reduce((sum, c) => sum + c.gain!, 0)).toBeCloseTo(parseFloat(impactText(s.factor)), 8);
      }
    }
    const ignored = slots.flatMap(s => s.contributions).find(c => c.row.rule.stat === "critIgnore");
    expect(ignored?.gain).toBe(0);
  });
  it("credits raid shred in Comp order, trait before weapons, without losing excess sources", () => {
    const team = presetTeam(PRESET_PHYSICAL_8P, cat);
    const run = (players: typeof team) =>
      calculate(players.flatMap(p => collect(p, cat, db)), team[7].id, "Physical", {}, db, 80);
    const full = run(team);
    expect(full.shred).toBe(30);
    expect(full.excessShred).toBe(11);
    expect([...full.shredShares.values()]).toEqual([10, 8, 7, 5, 0]);
    const slots = slotBreakdown(full, team[7].id, db);
    const credited = slots.filter(slot => slot.shredGain > 0);
    expect(credited.reduce((sum, slot) => sum + slot.shredGain, 0)).toBe(30);
    expect(credited.every(slot => slot.factor! > 1)).toBe(true);
    const moved = run([team[3], ...team.slice(0, 3), ...team.slice(4)]);
    expect(moved.multiplier).toBeCloseTo(full.multiplier, 9);
    expect([...moved.shredShares.values()]).toEqual([8, 10, 8, 4, 0]);
    expect([...moved.shredShares.keys()][0]).toBe([...full.shredShares.keys()][4]);
    team[7].content = { custom: { 1: { stat: "shred", value: -15 } } };
    for (const players of [team, [team[7], ...team.slice(0, 7)]]) {
      const penalized = run(players);
      expect(penalized.shred).toBe(26);
      expect([...penalized.shredShares.values()].filter(x => x > 0).reduce((sum, n) => sum + n, 0)).toBe(41);
      expect([...penalized.shredShares.values()].reduce((sum, n) => sum + n, 0)).toBe(26);
    }
  });

  it("shows Agleia's damage gain after the ignore cap and the remaining RES reduction", () => {
    const team = presetTeam(PRESET_FROST_4P, cat);
    const dd = team.find((p) => p.traitId === "gefion")!;
    const src = team.flatMap((p) => collect(p, cat, db));
    const full = calculate(src, dd.id, "Frost", {}, db, 85.01);
    const a3 = full.rows.find(
      (row) => row.rule.key === "weapon/ageleia/A3" && row.rule.stat === "ignore",
    )!;
    expect(a3.amount).toBe(25);
    expect(full.ignore).toBe(50);
    const off = calculate(src, dd.id, "Frost", { [settingId(a3)]: 0 }, db, 85.01);
    expect(off.ignore).toBe(30);
    const gain = effectImpact(full, [a3], db);
    expect(gain.ignoreGain).toBe(20);
    const lana = full.rows.find(row => row.rule.key === "weapon/lana/A5" && row.rule.stat === "ignore")!;
    expect(lana.amount).toBe(30);
    const noLana = calculate(src, dd.id, "Frost", { [settingId(lana)]: 0 }, db, 85.01);
    expect(noLana.ignore).toBe(25);
    const lanaGain = effectImpact(full, [lana], db);
    expect(lanaGain.ignoreGain).toBe(25);
    expect(lanaGain.factor).toBeCloseTo(full.multiplier / noLana.multiplier, 9);
    const lanaSlot = (out: typeof full) =>
      slotBreakdown(out, dd.id, db).find(slot => slot.source === lana.source)!;
    expect(lanaSlot(full).ignoreGain).toBe(25);
    expect(lanaSlot(full).factor! / lanaGain.factor!).toBeCloseTo(lanaSlot(noLana).factor!, 9);
    expect(gain.factor).toBeCloseTo(full.multiplier / off.multiplier, 9);
    const weaponFactor = (out: typeof full) =>
      slotBreakdown(out, dd.id, db).find((slot) => slot.first.source === a3.source)!.factor;
    expect(weaponFactor(full)! / gain.factor!).toBeCloseTo(weaponFactor(off)!, 9);
    const zero = calculate(src, dd.id, "Frost", {}, db, 0);
    expect(
      effectImpact(
        zero,
        zero.rows.filter((row) => row.id === a3.id),
        db,
      ).factor,
    ).toBeCloseTo(1);
  });
  it("separates required effects from matching gear and recomputes their combined value", () => {
    const team = presetTeam(PRESET_FROST_4P, cat);
    const dd = team.find((p) => p.traitId === "gefion")!;
    const src = team.flatMap((p) => collect(p, cat, db));
    const full = calculate(src, dd.id, "Frost", {}, db, 85.01);
    const byRequirement = slotBreakdown(full, dd.id, db, "requirement", cat);
    const byCharacter = slotBreakdown(full, dd.id, db, "character", cat);
    for (const slots of [byRequirement, byCharacter]) {
      const rows = slots.flatMap((slot) => slot.rows);
      expect(rows).toHaveLength(full.rows.length);
      expect(new Set(rows)).toEqual(new Set(full.rows));
    }
    const brevey = byRequirement.find((s) => s.source === "weapon/brevey")!;
    expect(brevey.parts.map((part) => part.kind)).toEqual(["weapon", "trait"]);
    expect(brevey.atk).toBe(0);
    const bundle = byCharacter.find((s) => s.source === "weapon/brevey")!;
    expect(bundle.parts.map((part) => part.kind)).toEqual(["weapon", "trait", "matrix"]);
    expect(bundle.atk).toBe(20);
    const off = calculate(
      src,
      dd.id,
      "Frost",
      Object.fromEntries(bundle.rows.map((row) => [settingId(row), 0])),
      db,
      85.01,
    );
    expect(bundle.factor).toBeCloseTo(full.multiplier / off.multiplier, 9);
    expect(
      byRequirement
        .find((s) => s.source === "trait/gefion")!
        .rows.every((x) => !x.rule.requires?.length),
    ).toBe(true);
  });
  it("follows the required weapon rather than the matrix host and leaves independent lines in place", () => {
    const owner = player("p", "test");
    owner.weapons = [weapon("kekelite"), weapon("brevey", 6)];
    owner.weapons[0].matrices = Array.from({ length: 4 }, () => piece("suit_SSR40", 3));
    const result = calculate(collect(owner, cat, db), "p", "Frost", {}, db);
    const slots = slotBreakdown(result, "p", db, "requirement", cat);
    const dependent = slots
      .find((s) => s.source === "weapon/brevey")!
      .rows.filter((r) => r.source.startsWith("matrix/"));
    expect(dependent.map((r) => r.rule.stat)).toEqual(["final"]);
    const independent = slots.find((s) => s.kind === "matrix")!;
    expect(independent.index).toBe(0);
    expect(independent.rows.some((r) => r.rule.stat === "atk" && r.rule.team)).toBe(true);
  });
  it("sums trait contributions and passive weapon contributions by module across owners", () => {
    const team = presetTeam(PRESET_FROST_4P, cat);
    const dd = team.find((p) => p.traitId === "gefion")!;
    const src = team.flatMap((p) => collect(p, cat, db));
    const result = calculate(src, dd.id, "Frost", {}, db);
    const parts = result.breakdown.final;
    expect(parts.find((p) => p.family === "trait")?.factor).toBeCloseTo(1.4);
    // Four personal passives including Lana A6, Aster's four stacks, Gray Fox and Metz Halo.
    expect(parts.find((p) => p.family === "passive")?.factor).toBeCloseTo(
      1 + (51 + 21 + 20 + 25 + 20) / 100,
    );
  });
  it("adds the relic rank increment once per stack and preserves both descriptions", () => {
    const me = player("me", "Me");
    me.relics = [piece("artifact_ssr_020", 5), piece("artifact_ssr_021", 5)];
    const result = calculate(collect(me, cat, db), "me", "Flame", {}, db);
    expect(result.damage.final).toBeCloseTo(1.12);
    expect(result.damage.elemental).toBeCloseTo(1.12);
    const active = result.rows.filter((r) => r.state === "active");
    expect(active).toHaveLength(2);
    for (const row of active) {
      expect(row.rule.original?.en).toMatch(/R2 .*\nR5 /);
      expect(row.rule.original?.ru).toMatch(/R2 .*\nR5 /);
    }
    expect(calculate(collect(me, cat, db), "me", "Altered", {}, db).damage.elemental).toBe(1);
  });
  it("keeps relic triggers optional and replaces earlier tiers", () => {
    const me = player("me", "Me");
    me.relics = [piece("artifact_ssr_024", 5), piece("artifact_ssr_025", 5)];
    const src = collect(me, cat, db);
    expect(calculate(src, "me", "Frost", {}, db).multiplier).toBeCloseTo(1.16 * 1.15);
    const disabled = Object.fromEntries(src.map((s) => [settingId(s), 0]));
    expect(calculate(src, "me", "Frost", disabled, db).multiplier).toBe(1);
    expect(triggered(src).multiplier).toBeCloseTo(1.16 * 1.15);
    const ally = player("ally", "Other");
    ally.relics = [piece("artifact_ssr_018", 3)];
    expect(triggered(collect(ally, cat, db)).team).toBeCloseTo(1.095);
    me.relics = [piece("artifact_ssr_018", 2)];
    expect(
      triggered([...collect(me, cat, db), ...collect(ally, cat, db)]).damage.taken,
    ).toBeCloseTo(1.095);
  });
  it("keeps Painter's two trait files and Imperial Staff condition distinct", () => {
    const p = player("me", "Painter");
    p.traitId = "harly";
    function trait(id: string) {
      p.weapons = [weapon(id, 0)];
      return collect(p, cat, db).filter((s) => s.slot === "trait");
    }
    const staff = trait("harly");
    expect(staff.map((s) => s.rule.links?.length)).toEqual([1, 1]);
    expect(staff.find((s) => s.rule.team)?.rule.links?.[0][2]).toContain("UsingPainter");
    expect(calculate(staff, "me", "Volt", {}, db).damage.final).toBeCloseTo(1.28);
    expect(calculate(staff, "ally", "Volt", {}, db).damage.final).toBeCloseTo(1.1);
    const other = trait("king");
    expect(calculate(other, "me", "Volt", {}, db).damage.final).toBeCloseTo(1.18);
    expect(calculate(other, "ally", "Volt", {}, db).damage.final).toBe(1);
  });
  it("separates the personal flame passive from the nearby healer buff", () => {
    const me = player("me", "Me");
    me.weapons = [weapon("harly", 5), weapon("kekelite")];
    expect(triggered(collect(me, cat, db), "Flame").damage.elemental).toBeCloseTo(1.22);
    me.id = "ally";
    expect(triggered(collect(me, cat, db)).damage.elemental).toBeCloseTo(1.25);
    expect(triggered(collect(me, cat, db), "Altered").damage.elemental).toBe(1);
    me.weapons[1] = weapon("king");
    expect(triggered(collect(me, cat, db)).damage.elemental).toBe(1);
  });
  it("separates personal and enemy limits, element selection and excluded conflicts", () => {
    const sample = collect({ ...player("me", "Me"), weapons: [weapon("ene")] }, cat, db)[0];
    const src = (group: string, stat: "ignore" | "shred", pct: number): BuffSource => ({
      ...sample,
      rule: { group, key: group, stat, pct, elements: ["Frost"], en: "", ru: "" },
    });
    const blocked = src("test", "shred", 60);
    blocked.rule.conflict = true;
    const sources = [
      src("a", "ignore", 40),
      src("b", "ignore", 20),
      src("c", "shred", 35),
      blocked,
    ];
    expect(triggered(sources)).toMatchObject({
      ignore: 50,
      excessIgnore: 10,
      shred: 30,
      excessShred: 5,
    });
    expect(triggered(sources, "Volt")).toMatchObject({ ignore: 0, shred: 0 });
  });
});

it("prefers Comp's primary weapon, falls back with the correct rank and keeps both matrix pairs", () => {
  const preset = structuredClone(PRESET_FROST_4P);
  const slot = preset.players[0].weapons[2];
  slot.stars = 5;
  slot.stars2 = 2;
  const [a, b] = cat.matrices;
  slot.matrix = { id: a.id, count: 2, stars: 1, id2: b.id, stars2: 3 };
  const imported = () => presetTeam(preset, cat)[0].weapons[2];
  const w = imported();
  expect(w).toMatchObject({ id: slot.id, stars: 5 });
  expect(MATRIX_DISPLAY_ORDER.map((i) => w.matrices[i])).toEqual([
    piece(a.id, 1),
    piece(a.id, 1),
    piece(b.id, 3),
    piece(b.id, 3),
  ]);
  slot.id = null;
  expect(imported()).toMatchObject({ id: slot.id2, stars: 2 });
});
