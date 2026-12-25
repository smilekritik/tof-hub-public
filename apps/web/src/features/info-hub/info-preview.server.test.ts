// @vitest-environment node
import {beforeEach, afterEach, describe, expect, it, vi} from "vitest";
const fixture = vi.hoisted(() => {
  const reads = vi.fn();
  const summary = vi.fn();
  const cosmetics = vi.fn();
  const state = {revision: 1, root: "/fixture"};
  return {reads, summary, cosmetics, state};
});
vi.mock("server-only", () => ({}));
vi.mock("node:fs/promises", () => ({
  stat: vi.fn(async () => ({mtimeMs: fixture.state.revision, size:1})),
}));
vi.mock("@/lib/game-data-server", () => ({
  loadServerGameData: fixture.reads,
  getServerGameDataRoot: () => fixture.state.root,
  resolveServerManifestPath: () => "manifest",
  resolveServerDatasetPath: (_locale: string, name: string) => name,
  resolveServerChangelogPath: () => "journal",
}));
vi.mock("@/lib/hub-summary/server", () => ({loadHubSummary: fixture.summary}));
vi.mock("./cosmetics-preview.server", () => ({loadCosmeticsPreview: fixture.cosmetics}));

import {loadInfoHubPreview} from "./info-preview.server";

const runtime = {
  "runtime/simulacra": {gacha:[], mmo:[]},
  "runtime/matrices": {items:[]},
  "runtime/relics": {gacha:[], mmo:[]},
  "runtime/pets": {items:[], module_families:[]},
  "runtime/food": {items:[],ingredients:[],potions:[]},
  "runtime/arts": {items:[]},
} as Record<string,unknown>;
const cosmeticData = {records:[], total:123, newCount:0, versions:[]};

describe("Info hub projection cache", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
    fixture.state.revision++;
    fixture.reads.mockReset().mockImplementation(async (_locale:string, dataset:string) => runtime[dataset] ?? null);
    fixture.summary.mockReset().mockResolvedValue(null);
    fixture.cosmetics.mockReset().mockResolvedValue(null);
  });
  afterEach(() => vi.useRealTimers());
  it("coalesces cold reads and keeps verified sections when the cosmetics journal is unavailable", async () => {
    const [a,b] = await Promise.all([loadInfoHubPreview("en"),loadInfoHubPreview("en")]);
    expect(a).toBe(b);
    expect(a.cosmetics).toBeNull();
    expect(a.relics).not.toBeNull();
    expect(fixture.reads).toHaveBeenCalledTimes(6);
    expect(fixture.summary).toHaveBeenCalledTimes(1);
    expect(fixture.cosmetics).toHaveBeenCalledTimes(1);
    vi.setSystemTime(1_009_999);
    expect(await loadInfoHubPreview("en")).toBe(a);
    expect(fixture.reads).toHaveBeenCalledTimes(6);
    fixture.cosmetics.mockResolvedValue(cosmeticData);
    vi.setSystemTime(1_010_001);
    const [c,d] = await Promise.all([loadInfoHubPreview("en"),loadInfoHubPreview("en")]);
    expect(c).toBe(d);
    expect(c.cosmetics).toEqual(cosmeticData);
    expect(c.simulacra).toBe(a.simulacra);
    expect(fixture.reads).toHaveBeenCalledTimes(6);
    expect(fixture.cosmetics).toHaveBeenCalledTimes(2);
    expect(fixture.summary).toHaveBeenCalledTimes(1);
    vi.setSystemTime(1_120_001);
    await loadInfoHubPreview("en");
    expect(fixture.reads).toHaveBeenCalledTimes(12);
  });
  it("reads only a missing runtime detail group after backoff and reuses the verified cosmetics", async () => {
    const detail = "runtime/details/matrices/0123456789abcdef01234567";
    fixture.cosmetics.mockResolvedValue(cosmeticData);
    fixture.reads.mockImplementation(async (_locale:string,dataset:string) =>
      dataset === "runtime/matrices" ? {items:[{id:"matrix_1",quality:"SSR",icon:"a",_detail:detail}]} : runtime[dataset] ?? null);
    const first = await loadInfoHubPreview("en");
    expect(first.matrices?.unavailable).toEqual(["matrix_1"]);
    const readCount = fixture.reads.mock.calls.length;
    fixture.reads.mockImplementation(async (_locale:string,dataset:string) =>
      dataset === "runtime/matrices" ? {items:[{id:"matrix_1",quality:"SSR",icon:"a",_detail:detail}]} :
      dataset === detail ? {id:"matrix_1",name:"Verified matrix"} : runtime[dataset] ?? null);
    vi.setSystemTime(1_010_001);
    const recovered=await loadInfoHubPreview("en");
    expect(recovered.matrices?.unavailable).toEqual([]);
    expect(recovered.matrices?.rows[0]?.name).toEqual("Verified matrix");
    expect(fixture.reads.mock.calls.slice(readCount).map(call=>call[1])).toEqual(["runtime/matrices",detail]);
    expect(fixture.cosmetics).toHaveBeenCalledTimes(1);
    expect(recovered.food).toBe(first.food);
  });
  it("never carries a projection across a changed source stamp, locale or data root", async () => {
    const first=await loadInfoHubPreview("en");
    fixture.state.revision++;
    fixture.reads.mockResolvedValue(null);
    const changed=await loadInfoHubPreview("en");
    expect(changed.simulacra).toBeNull();
    expect(changed.relics).toBeNull();
    fixture.reads.mockImplementation(async (_locale:string,dataset:string)=>runtime[dataset] ?? null);
    const localized = await loadInfoHubPreview("ru");
    expect(localized.locale).toBe("ru");
    expect(localized.simulacra).not.toBe(first.simulacra);
    fixture.state.root="/another-fixture";
    expect((await loadInfoHubPreview("en")).simulacra).not.toBe(changed.simulacra);
    fixture.state.root="/fixture";
    expect(fixture.reads).toHaveBeenCalledTimes(24);
  });
});
