import { strict as assert } from "node:assert";
import { test } from "node:test";
import { displayLinks } from "../multype-display";
import type { Catalog, Snapshot } from "../multype-research";

test("inherited relic paths retain only the unlock with the matching stat", () => {
  const relic = { kind: "relics/gacha", id: "item", depth: 1 };
  const scan: Snapshot = {
    scan: { gameVersion: "test", generatedAt: "" },
    owners: { shared: ["initial", "star/3", "star/4"].map(slot => ({ ...relic, slot })) },
    mapping: { NoModule: { BreakDefMult: ["shared"], ElementDefMult: ["shared"] } },
  };
  const en: Catalog = {
    matrices: [], simulacra: [],
    relics: [{
      id: "item", name: "Item", description: "Increases speed by 20%.",
      stars: [
        { star: 3, description: "Increases Shatter by 25% and All Resistances by 15% upon use." },
        { star: 4, description: "Reduce flame damage received by 2%." },
      ],
    }],
  };
  const review = { links: [], aliases: [], localization: [] };
  const { rules } = displayLinks(scan, en, review, () => undefined);
  assert.deepEqual(rules.map(r => [r.key, r.links[0]?.[1], r.values]), [
    ["relic/item/star/3", "BreakDefMult", [25]],
    ["relic/item/star/3", "ElementDefMult", [15]],
  ]);
  const link = { id: "item", slot: "star/3", module: "NoModule", sub: "BreakDefMult",
    file: "shared", match: "Shatter by 30%" };
  assert.throws(() => displayLinks(scan, en, { ...review, links: [link] }, () => undefined), /Recheck/);
});

test("only the matrix rank pointing at this file supplies its healing amount", () => {
  const scan: Snapshot = {
    scan: { gameVersion: "test", generatedAt: "" },
    owners: { "second.json": [0, 1].map(n => ({ kind: "matrices", id: "set", depth: 0, slot: "2pc/" + n })) },
    mapping: { NoModule: { HealUpMult: ["second.json"] } },
  };
  const en: Catalog = {
    simulacra: [], relics: [],
    matrices: [{ id: "set", name: "Set", carriers: [], effects: [{ piece_count: 2,
      stars: ["first", "second"].map((buff_id, star) => ({
        star, buff_id, is_global: true, text: "Increase healing capability and healing received by 10%/12%.",
      })),
    }] }],
  };
  const { rules } = displayLinks(scan, en, { links: [], aliases: [], localization: [] }, () => undefined);
  assert.deepEqual(rules.map(r => [r.key, r.values]), [["matrix/set/2pc/1", [12]]]);
});
