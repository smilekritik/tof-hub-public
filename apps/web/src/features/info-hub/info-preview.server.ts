import "server-only";
import { stat } from "node:fs/promises";
import type { SimulacraDataset, SimulacraDatasetItemRaw } from "@tof-hub/contracts";
import { FALLBACK_LOCALE, type Locale } from "@tof-hub/i18n";
import { loadServerGameData, getServerGameDataRoot, resolveServerManifestPath, resolveServerDatasetPath, resolveServerChangelogPath } from "@/lib/game-data-server";
import { loadHubSummary } from "@/lib/hub-summary/server";
import type { HubSummaryPreview } from "@/lib/hub-summary";
import { matchesRuntimeEntity, runtimeDetailPath } from "@/lib/game-data-runtime";
import { compareArtsByAdded } from "@/features/info-sections/arts/constants";
import { compareSimulacraRelease, getSuitNumber } from "@/features/info-sections/common/catalog-release-order";
import type { MatrixItem } from "@/features/info-sections/matrices/types";
import type { RelicItem } from "@/features/info-sections/relics/types";
import type { PetItem, PetModuleFamily } from "@/features/info-sections/pets/types";
import type { FoodDishItem } from "@/features/info-sections/food/types";
import type { ArtworkItem } from "@/features/info-sections/arts/types";
import { loadCosmeticsPreview } from "./cosmetics-preview.server";
import type { InfoHubPreview, PreviewGroup, PreviewMode, PreviewModes } from "./preview-data";

const modes = ["gacha", "mmo"] as const;
const modePair = <T>(gacha: T, mmo: T) => ({ gacha, mmo });
const latest = <T extends { id: string }>(items: readonly T[]) =>
  [...items].sort((a,b) => b.id.localeCompare(a.id, undefined, { numeric: true })).slice(0, 3);

/** An older summary must not hide a newly exported entity in the runtime list. */
function currentRows<T extends { id: string }>(generated: readonly T[], current: readonly T[]) {
  return generated.length === current.length && generated.every((row, i) => row.id === current[i]?.id)
    ? generated : current;
}
function curated<T extends { id: string }>(items: readonly T[], preview: HubSummaryPreview | undefined, current: readonly T[]) {
  const selected = (preview?.strip ?? []).slice(0, 3).flatMap(entry => {
    const item = items.find(row => matchesRuntimeEntity(row, entry.id));
    return item ? [item] : [];
  });
  return currentRows(selected, current);
}

function latestSimulacra(all: readonly SimulacraDatasetItemRaw[], mode: PreviewMode) {
  const ssr = all.filter(item => item.rarity?.toUpperCase() === "SSR");
  const released = [...(ssr.length ? ssr : all)].sort((a,b) => compareSimulacraRelease(a,b,mode === "mmo"));
  const slots = released.slice(0, 2);
  const altered = released.find(row => row.element?.toLowerCase() === "altered");
  if (altered && !slots.includes(altered)) slots.push(altered);
  else if (released[2]) slots.push(released[2]);
  return slots;
}
function latestMatrices(all: MatrixItem[]) {
  const ssr = all.filter(item => item.quality === "SSR" && (item.icon_thumb || item.icon));
  return [...(ssr.length ? ssr : all)].sort((a,b) => getSuitNumber(b) - getSuitNumber(a) || a.id.localeCompare(b.id)).slice(0,3);
}
function recentRecipes(all: FoodDishItem[]) {
  const recent = all.filter(item => item.icon).slice(-4).filter(item => item.recipe?.ingredients?.length).slice(-3);
  return recent.length ? recent : all.filter(item => item.recipe?.ingredients?.length).slice(-3);
}
function pick<T extends object>(record: T, fields: readonly string[]): T {
  const value = record as Record<string, unknown>;
  return Object.fromEntries(fields.filter(key => Object.prototype.hasOwnProperty.call(value, key)).map(key => [key, value[key]])) as T;
}

/** Preserve the fields the native hero and advancement excerpt use; do not send skills, coefficients or raw sources. */
const heroFields = [
  "id", "slug", "canonical_id", "imitation_id", "name", "name_en", "name_ru",
  "weapon_name", "weapon_name_en", "weapon_name_ru", "rarity", "element", "element_secondary",
  "element_combo_icon", "role", "role_icon", "resonance", "server_mode", "edition", "season", "season_badge", "season_tag",
  "portrait", "detail_art", "portrait_thumb", "detail_art_thumb", "card", "avatar", "icon",
  "base_stats", "max_stats", "growth", "advancements",
] as const;
const relicFields = [
  "id", "canonical_id", "server_mode", "edition", "quality", "property", "card_image", "attack_icon", "item_icon",
  "drawing", "cooldown", "stars", "name", "name_en", "name_ru", "desc", "desc_en", "desc_ru", "description",
] as const;
const matrixFields = ["id", "name", "name_en", "name_ru", "icon", "piece_icon", "suit_portrait", "quality", "pieces", "carriers", "effects"] as const;
const petFields = [
  "id", "source_edition", "category", "quality", "element", "element_norm", "property", "role", "role_norm", "icon", "photo",
  "stats_progression", "skills", "name", "name_en", "name_ru", "desc", "description", "desc_en", "desc_ru",
] as const;

function projectPet(row: PetItem): PetItem {
  const item = pick(row, petFields);
  const progression = item.stats_progression;
  const level = item.source_edition === "mmo" || item.id.toLowerCase().startsWith("mmo_") ? 1 : progression?.max_level;
  if (!progression?.levels || level == null) return item;
  const key = String(level), stats = progression.levels[key];
  return { ...item, stats_progression: { max_level: progression.max_level, levels: stats ? { [key]: stats } : {} } };
}

async function group<T extends { id: string }>(
  locale: Locale, total: number, selected: readonly T[], project: (row: T) => T = row => row,
): Promise<PreviewGroup<T>> {
  const unavailable: string[] = [];
  const rows = await Promise.all(selected.map(async summary => {
    const file = runtimeDetailPath(summary);
    if (!file) return project(summary);
    const detail = await loadServerGameData<T | null>(locale, file, { throwOnNotFound: false });
    if (!detail || detail.id !== summary.id) { unavailable.push(summary.id); return project(summary); }
    return project({ ...summary, ...detail });
  }));
  return { rows, total, unavailable: unavailable.sort() };
}
async function twoModes<T extends { id: string }>(
  locale: Locale, all: (mode: PreviewMode) => readonly T[], choose: (rows: readonly T[], mode: PreviewMode) => readonly T[],
  project: (row: T) => T,
): Promise<PreviewModes<T>> {
  const result = await Promise.all(modes.map(mode => {
    const rows = all(mode);
    return group(locale, rows.length, choose(rows, mode), project);
  }));
  return modePair(result[0]!, result[1]!);
}

function validRows(rows: unknown): rows is { id: string }[] {
  return Array.isArray(rows) && rows.every(row => row && typeof row === "object" && typeof row.id === "string");
}
async function tryPreview<T>(project: () => T | Promise<T>): Promise<T | null> {
  try { return await project(); } catch { return null; }
}

const verifiedGroup = (group: { unavailable: readonly string[] } | null | undefined) =>
  Boolean(group && !group.unavailable.length);
function verifiedSection<K extends keyof Omit<InfoHubPreview, "locale">>(preview: InfoHubPreview | undefined, key: K): boolean {
  if (!preview) return false;
  switch (key) {
    case "simulacra": return verifiedGroup(preview.simulacra?.gacha) && verifiedGroup(preview.simulacra?.mmo);
    case "matrices": return verifiedGroup(preview.matrices);
    case "relics": return verifiedGroup(preview.relics?.gacha) && verifiedGroup(preview.relics?.mmo);
    case "pets": return verifiedGroup(preview.pets?.modes.gacha) && verifiedGroup(preview.pets?.modes.mmo);
    case "food": return verifiedGroup(preview.food?.dishes);
    case "cosmetics": return preview.cosmetics !== null;
    case "arts": return verifiedGroup(preview.arts);
  }
}

async function makePreview(locale: Locale, previous?: InfoHubPreview): Promise<InfoHubPreview> {
  const keep = (key: keyof Omit<InfoHubPreview, "locale">) => verifiedSection(previous, key);
  // The hub always consumes generated runtime lists, never the large raw source catalogs.
  const read = <T>(dataset: string) => loadServerGameData<T | null>(locale, "runtime/" + dataset, { throwOnNotFound: false });
  const [summary, sim, matrix, relic, pet, food, arts, cosmetics] = await Promise.all([
    (["simulacra", "matrices", "food"] as const).some(key => !keep(key)) ? loadHubSummary() : null,
    keep("simulacra") ? null : read<SimulacraDataset>("simulacra"),
    keep("matrices") ? null : read<{items: MatrixItem[]}>("matrices"),
    keep("relics") ? null : read<{gacha: RelicItem[]; mmo: RelicItem[]}>("relics"),
    keep("pets") ? null : read<{items: PetItem[]; module_families: PetModuleFamily[]}>("pets"),
    keep("food") ? null : read<{items: FoodDishItem[]; ingredients: unknown[]; potions: unknown[]}>("food"),
    keep("arts") ? null : read<{items: ArtworkItem[]; total?: number}>("arts"),
    keep("cosmetics") ? previous!.cosmetics : loadCosmeticsPreview(locale).catch(() => null),
  ]);
  const [simPreview, matrixPreview, relicPreview, petModes, dishes] = await Promise.all([
    tryPreview(() => sim && validRows(sim.gacha) && validRows(sim.mmo) ? twoModes<SimulacraDatasetItemRaw>(locale, mode => sim[mode] ?? [], (all, mode) => {
      const records = (summary?.info?.simulacra?.[mode] ?? []).flatMap(slot => {
        const row = all.find(item => item.slug === slot.slug);
        return row ? [row] : [];
      });
      return currentRows(records, latestSimulacra(all, mode));
    }, item => pick(item, heroFields)) : null),
    tryPreview(() => matrix && validRows(matrix.items) ? group(locale, matrix.items.length, curated(matrix.items, summary?.info?.matrices, latestMatrices(matrix.items)), item => pick(item, matrixFields)) : null),
    tryPreview(() => relic && validRows(relic.gacha) && validRows(relic.mmo) ? twoModes<RelicItem>(locale, mode => relic[mode], all =>
      [...all].sort((a,b) => (parseInt(b.id.replace(/\D/g, ""),10)||0) - (parseInt(a.id.replace(/\D/g, ""),10)||0) || b.id.localeCompare(a.id)).slice(0,3),
      item => pick(item, relicFields)) : null),
    tryPreview(() => pet && validRows(pet.items) ? twoModes<PetItem>(locale, mode => pet.items.filter(row =>
      row.category === "combat" && (row.source_edition === "mmo" || row.id.toLowerCase().startsWith("mmo_")) === (mode === "mmo")),
      rows => latest(rows), projectPet) : null),
    tryPreview(() => food && validRows(food.items) ? group(locale, food.items.length, curated(food.items.filter(item => item.recipe?.ingredients?.length), summary?.info?.food, recentRecipes(food.items))) : null),
  ]);

  const keys = (value: readonly unknown[]) => value.filter(Boolean).map(v => String(v).toLowerCase().trim());
  const ownerKeys = (module: PetModuleFamily) => keys([module.owner_id, module.owner, module.owner_en, module.owner_ru]);
  const petKeys = new Set((petModes?.gacha.rows ?? []).flatMap(row => keys([row.id,row.name,row.name_en,row.name_ru])));
  const families = pet && validRows(pet.module_families) ? pet.module_families : [];
  const universal = families.find(row => row.family_id === "ssr_1" && !ownerKeys(row).length) ?? families.find(row => !ownerKeys(row).length);
  const modules = families.filter(row => row === universal || ownerKeys(row).some(key => petKeys.has(key)));
  return {
    locale,
    simulacra: keep("simulacra") ? previous!.simulacra : simPreview,
    matrices: keep("matrices") ? previous!.matrices : matrixPreview,
    relics: keep("relics") ? previous!.relics : relicPreview,
    pets: keep("pets") ? previous!.pets : petModes ? { modes: petModes, modules } : null,
    food: keep("food") ? previous!.food : dishes && food ? { dishes, ingredients: Array.isArray(food.ingredients) ? food.ingredients.length : undefined,
      potions: Array.isArray(food.potions) ? food.potions.length : undefined } : null,
    cosmetics: cosmetics && cosmetics.newCount > 0 && !cosmetics.records.length ? null : cosmetics,
    arts: keep("arts") ? previous!.arts : await tryPreview(() => arts && validRows(arts.items) ? { rows: [...arts.items].sort((a,b) => compareArtsByAdded(b,a)).filter(row => row.webpUrl || row.url).slice(0,5),
      total: arts.total ?? arts.items.length, unavailable: [] } : null),
  };
}

const TTL = 120_000, PARTIAL_RETRY_MS = 10_000, MAX_LOCALES = 4;
type PreviewEntry = {fullAt: number; expiresAt: number; promise: Promise<InfoHubPreview>; data?: InfoHubPreview};
const projections = new Map<string, PreviewEntry>();
async function stamp(file: string) {
  try { const s = await stat(file); return s.mtimeMs + ":" + s.size; } catch { return "missing"; }
}
function complete(preview: InfoHubPreview) {
  return (["simulacra", "matrices", "relics", "pets", "food", "cosmetics", "arts"] as const).every(key => verifiedSection(preview, key));
}

/** In-flight deduplication and a small cross-request cache of compact projections, keyed to the published data. */
export async function loadInfoHubPreview(locale: Locale): Promise<InfoHubPreview> {
  const root = getServerGameDataRoot();
  const runtimeStamp = async (dataset: string) => {
    const local = await stamp(resolveServerDatasetPath(locale, "runtime/" + dataset, root));
    if (local !== "missing" || locale === FALLBACK_LOCALE) return local;
    return "fallback:" + await stamp(resolveServerDatasetPath(FALLBACK_LOCALE, "runtime/" + dataset, root));
  };
  const revision = (await Promise.all([
    stamp(resolveServerManifestPath(root)), stamp(resolveServerDatasetPath("", "hub-summary", root)),
    stamp(resolveServerChangelogPath("cosmetics", root)),
    // The usual release manifest changes on publication; runtime list stamps also
    // cover local/partial regenerations and locale-specific fallback data.
    ...["simulacra","matrices","relics","pets","food","cosmetics","arts"].map(runtimeStamp),
  ])).join("|");
  const key = root + "|" + revision + "|" + locale;
  const now = Date.now();
  const existing = projections.get(key);
  if (existing && now < existing.expiresAt) {
    projections.delete(key); projections.set(key, existing);
    return existing.promise;
  }
  projections.delete(key);
  while (projections.size >= MAX_LOCALES) projections.delete(projections.keys().next().value!);
  // A missing section must not force every other verified catalog to be read again.
  // Retry only incomplete sections for the same release and locale, with a short
  // backoff. A changed source stamp bypasses the backoff; periodic full revalidation
  // still covers detail-only edits not reflected in the runtime list stamps.
  const previous = existing?.data && now - existing.fullAt < TTL ? existing.data : undefined;
  const promise = makePreview(locale, previous);
  const entry: PreviewEntry = { fullAt: previous ? existing!.fullAt : now, expiresAt: Infinity, promise };
  projections.set(key, entry);
  void promise.then(result => {
    entry.data = result;
    const settledAt = Date.now();
    if (!previous) entry.fullAt = settledAt;
    entry.expiresAt = Math.min(entry.fullAt + TTL, settledAt + (complete(result) ? TTL : PARTIAL_RETRY_MS));
  }, () => {
    if (projections.get(key) === entry) projections.delete(key);
  });
  return promise;
}
