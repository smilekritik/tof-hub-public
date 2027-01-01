import { expect, it } from "vitest";
import { calculationHash, calculationPrefix, readCalculation } from "./calculation-link";
import { player } from "./model";
import type { SavedBoard } from "./saved-squad";

it("round-trips an editable calculation without exposing local build metadata", () => {
  const main = player("p1", "Лёд");
  main.build = { element: "Frost", partialCrit: true, profiles: {}, weakPointLevel: 18, damageBoostLevel: 3 };
  main.content = { mentor: true, custom: { 3: { stat: "critDamage", value: -7.5 } } };
  const board: SavedBoard = {
    squad: {
      target: main.id, players: [main, player("p2", "Tank")], element: "Frost", enemy: "", custom: "50",
      other: { mode: "fce", weakElement: "Frost", wave: 2, crew: 1, weak: true },
      settings: { '["p1","encounter","encounter/mentor"]': 0 },
    },
    view: "type", impactMode: "requirement", hit: "skill",
  };
  const hash = calculationHash(board);
  main.browserImport = { loadout: "local", revision: "private" };
  expect(calculationHash(board)).toBe(hash);
  delete main.browserImport;
  expect(readCalculation(hash)).toEqual(board);
  board.squad.players[1].id = main.id;
  expect(readCalculation(calculationHash(board))).toBeUndefined();
  expect(readCalculation(calculationPrefix + "garbage")).toBeUndefined();
  expect(readCalculation(calculationPrefix + "0".repeat(33000))).toBeUndefined();
});
