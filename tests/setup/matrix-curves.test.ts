import { expect, it } from "vitest";
import { evaluateCurveValue, interpolateSegments } from "../../scripts/game-processors/processors/build-matrices";

it("follows the curve named by a matrix parameter even when regional row names collide", () => {
  const tables = {
    sample: { Bonus: { Keys: [{ Value: 0.115 }] } },
    sample_oversea: { Bonus: { Keys: [{ Value: 0.2 }] } },
  };
  const read = (name: string) =>
    evaluateCurveValue(tables, { CurveTable: { ObjectName: `CurveTable'${name}'` }, RowName: "Bonus" });
  expect(read("Sample")).toBe(11.5);
  expect(read("Sample_Oversea")).toBe(20);
  expect(read("Sample_OS")).toBeNull();
  expect(interpolateSegments([{ t: "text", s: "{0}%" }], [read("Sample_OS")])).toEqual([
    { t: "text", s: "—" },
  ]);
});
