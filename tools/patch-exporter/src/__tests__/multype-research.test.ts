import assert from "node:assert/strict";
import { it } from "node:test";
import { evidence, passages, rankText, research } from "../multype-research";
import { analyze } from "../multype-analysis";
import { matchesBuffAttribute, matrixRankLinks } from "../multype-calculator";
import {
  checkEquipment,
  conditionIndex,
  elementEvidence,
  elementRequirement,
} from "../multype-conditions";

it("does not use charge, incoming damage or another element as evidence of RES reduction", () => {
  const attributes = ["WhipCharge", "PhyAtkBeExtraUpMult", "IceDefMult", "PhyDefMult", "PhyDefIgnoreMult"];
  const forStat = (stat: "shred" | "taken" | "ignore") =>
    attributes.filter((key) => matchesBuffAttribute(stat, key, ["Physical"]));
  assert.deepEqual(forStat("shred"), ["PhyDefMult"]);
  assert.deepEqual(forStat("taken"), ["PhyAtkBeExtraUpMult"]);
  assert.deepEqual(forStat("ignore"), ["PhyDefIgnoreMult"]);
});

it("keeps generated fusion copy separate from evidence of resonance activation", () => {
  const text = "Boost frost ATK. Activated by equipping 2 or more frost weapons.";
  const report: ReturnType<typeof research> = {
    schemaVersion: 1,
    server: "gacha",
    scan: { gameVersion: "fixture", generatedAt: "" },
    items: [
      {
        kind: "weapon",
        key: "weapon/a",
        id: "a",
        weaponId: "blade",
        name: "Blade",
        ru: "",
        element: "Volt",
        elementSecondary: "Frost",
      },
    ],
    slots: [
      {
        key: "weapon/a/skill/res",
        item: "weapon/a",
        slot: "skill/res",
        text,
        ru: "",
        links: [],
        lines: passages(text),
      },
      {
        key: "weapon/a/skill/pair",
        item: "weapon/a",
        slot: "skill/pair",
        text: "",
        ru: "",
        links: [],
        lines: [],
        tip: { template: "", origin: { source: "DualElementFusion" }, params: [] },
      },
    ],
  };
  const [weapon] = elementEvidence(report);
  assert.equal(weapon?.secondaryCounting, "unverified");
  assert.deepEqual(weapon?.generatedFusionSlots, ["weapon/a/skill/pair"]);
  const [first, reversed, other] = elementEvidence(
    {
      ...report,
      items: [
        ...report.items,
        {
          ...report.items[0]!,
          key: "weapon/b",
          id: "b",
          weaponId: "bow",
          element: "Frost",
          elementSecondary: "Volt",
        },
        {
          ...report.items[0]!,
          key: "weapon/c",
          id: "c",
          weaponId: "wand",
          element: "Physical",
          elementSecondary: "Flame",
        },
      ],
    },
    {
      source: "fixture",
      scope: "enemy",
      duplicates: "refresh",
      pairs: [
        ["Volt", "Frost"],
        ["Physical", "Flame"],
      ],
    },
  );
  assert.equal(first?.fusion?.duplicates, "refresh");
  assert.deepEqual(reversed?.fusion, first?.fusion);
  assert.notEqual(other?.fusion?.stackGroup, first?.fusion?.stackGroup);
  assert.deepEqual(reversed?.generatedFusionSlots, []);
  const [effect] = conditionIndex(
    report,
    {
      version: "fixture",
      matrix: {},
      trait: {},
      alternatives: {},
      splitBefore: [],
      bothWeapons: [],
    },
    { nonGlobal: [], locationOnly: [], utility: [] },
  );
  assert.equal(effect?.parts[0]?.composition?.minimum, 2);
  assert.equal(effect?.parts[1]?.composition, undefined);
});

it("keeps abbreviations intact and distinguishes per-weapon and minimum conditions", () => {
  assert.equal(passages("After activating A.T. Field, shatter increases. Then dodge.").length, 2);
  assert.deepEqual(elementRequirement("When at least 1 physical or flame weapon is equipped"), {
    minimum: 1,
    elements: ["physical", "flame"],
    perWeapon: false,
  });
  assert.equal(elementRequirement("For every 1 frost weapon equipped")?.perWeapon, true);
  assert.equal(elementRequirement("When 3 frost weapons are equipped")?.minimum, 3);
  assert.equal(elementRequirement("When switching between frost weapons")?.minimum, 2);
  assert.equal(elementRequirement("Hit targets with 3 flame weapon attacks"), undefined);
  assert.equal(elementRequirement("Activated by equipping 25%2 or more Flame Weapons."), undefined);
  const split = elementRequirement(
    "Increase flame/frost damage for every flame/frost weapon equipped.",
  );
  assert.equal(split?.separateElements, true);
  assert.deepEqual(split?.elements, ["flame", "frost"]);
});

it("gates only the dependent part of a bonus and requires both weapons for a pair", () => {
  const text = "Gain attack and ignore shields when Blade is equipped. Use Blade and Bow.";
  const report: ReturnType<typeof research> = {
    schemaVersion: 1,
    server: "gacha",
    scan: { gameVersion: "fixture", generatedAt: "" },
    items: [
      { kind: "weapon", key: "weapon/a", id: "a", weaponId: "blade", name: "Blade", ru: "" },
      { kind: "weapon", key: "weapon/b", id: "b", weaponId: "bow", name: "Bow", ru: "" },
      { kind: "matrix", key: "matrix/m", id: "m", weaponId: "blade", name: "Set", ru: "" },
    ],
    slots: [
      {
        key: "matrix/m/2pc/0",
        item: "matrix/m",
        slot: "2pc/0",
        text,
        ru: "",
        links: [],
        lines: passages(text),
      },
    ],
  };
  const [record] = conditionIndex(
    report,
    {
      version: "fixture",
      matrix: {},
      trait: {},
      alternatives: {},
      splitBefore: ["and ignore"],
      bothWeapons: [{ key: "matrix/m/2pc/0", contains: "Blade and Bow", require: ["a", "b"] }],
    },
    { nonGlobal: [], locationOnly: [], utility: [] },
  );
  assert.deepEqual(
    record!.parts.map((p) => p.required),
    [[], ["blade"], ["blade", "bow"]],
  );
  const pair = record!.parts[2]!.required;
  assert.equal(checkEquipment(pair), "unknown");
  assert.equal(checkEquipment(pair, ["blade", "blade"]), "missing");
  assert.equal(checkEquipment(pair, ["blade", "bow"]), "present");
});
it("does not turn a skill coefficient into a generic damage buff", () => {
  assert.deepEqual(evidence("Increases discharge damage multiplier to 700%.").tags, [
    "coefficient",
  ]);
  const mixed = evidence("Increases Frost Attack by 26% and a skill's damage multiplier to 1000%.");
  assert.ok(mixed.tags.includes("attack"));
  assert.ok(!mixed.tags.includes("damage"));
});

it("separates frequency from stack caps and critical from elemental resistance", () => {
  assert.deepEqual(evidence("Up to 1 stack per second.").stackLimits, []);
  assert.deepEqual(evidence("Ignores 15% of the target's Crit Resistance.").tags, ["critRes"]);
});

it("keeps a tip match separate from a real link and respects element filters", () => {
  const text = "Ignore 15% of frost resistance.";
  const slots = [
    {
      key: "one/skill/Tip",
      item: "one",
      slot: "skill/Tip",
      ru: "",
      text,
      links: [],
      lines: [{ index: 0, quote: text, ...evidence(text) }],
    },
  ];
  const [row] = analyze(slots, {
    mod: { IceDefIgnoreMult: ["Tip.json"], FireDefIgnoreMult: ["Tip.json"] },
  });
  assert.deepEqual(
    row?.nameCandidates.map((t) => t.attribute),
    ["IceDefIgnoreMult"],
  );
  assert.deepEqual(row?.matches, []);
  assert.equal(row?.status, "no_link");
});

it("keeps stack limits separate from cast counts, triggers and defensive resistance", () => {
  assert.deepEqual(evidence("Stacking up to 10 times.").stackLimits, [10]);
  assert.deepEqual(evidence("Increases Max Stacks to 15.").stackLimits, [15]);
  assert.deepEqual(evidence("Cast up to 8 times.").stackLimits, []);
  assert.equal(
    evidence("When HP is lower than 70%, increase all resistance.").tags.includes("shred"),
    false,
  );
  assert.equal(
    evidence("Reduce crit resistance by 2% for 10 seconds, up to 5 stacks.").tags.includes("shred"),
    false,
  );
  assert.equal(evidence("After casting Graffiti Party.").tags.includes("team"), false);
  assert.ok(evidence("This effect does not stack.").tags.includes("exclude"));
});
it("keeps the active matrix level and shared files without substituting a sibling series", () => {
  const links = [
    "Attack_Lv1.json",
    "Attack_Lv4.json",
    "Extra_level1_OS.json",
    "Extra_level4_OS.json",
    "Shared_Level1.json",
    "Shared.json",
  ].map((file) => ({ file, module: "m", attribute: "a" }));
  assert.deepEqual(
    matrixRankLinks({ buffId: "Buff_Level4", links }).map((l) => l.file),
    ["Attack_Lv4.json", "Extra_level4_OS.json", "Shared_Level1.json", "Shared.json"],
  );
  assert.deepEqual(matrixRankLinks({ links }), links);
  const fixed = { file: "Attack_Lv1.json", module: "m", attribute: "CritDamAdded" };
  assert.deepEqual(matrixRankLinks({ buffId: "Attack_Lv4", links: [...links.slice(0, 2), fixed] }), [links[1], fixed]);
});
it("retains the source when a rank series is ambiguous", () => {
  assert.equal(rankText("15%/20% and 4%", 1, [0, 1]), "20% and 4%");
  assert.equal(rankText("15%/20% and 4%", 1, [0, 1, 2]), "15%/20% and 4%");
});
it("joins the right ordered bonus when legacy counts repeat, without assigning files to the other bonus", () => {
  const catalog = {
    simulacra: [],
    relics: [],
    matrices: [
      {
        id: "m",
        name: "Set",
        carriers: [],
        effects: ["a", "b"].map((id) => ({
          piece_count: 2,
          stars: [{ star: 0, text: id, buff_id: id, is_global: true }],
        })),
      },
    ],
  };
  const result = research(
    catalog,
    catalog,
    {
      scan: { gameVersion: "test", generatedAt: "" },
      mapping: { mod: { attr: ["a/b.json"] } },
      owners: { "a/b.json": [{ id: "m", slot: "4pc/0", kind: "matrices", depth: 1 }] },
    },
    { mainRenames: {}, subRenames: {}, valueRenames: {} },
  );
  assert.deepEqual(
    result.slots.map((s) => [s.slot, s.ru, s.links.length]),
    [
      ["2pc/0", "a", 0],
      ["4pc/0", "b", 1],
    ],
  );
});
