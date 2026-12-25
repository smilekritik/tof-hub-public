import "server-only";

import { readFile } from "node:fs/promises";
import { newCosmeticKeys, observeCosmetics, type CosmeticJournal } from "@tof-hub/game-domain/src/cosmetic-discoveries";
import { loadServerGameData } from "@/lib/game-data-server";
import { resolveServerChangelogPath } from "@/lib/game-data-server/config";
import { getItemCategory, idTail } from "@/features/info-sections/cosmetics/constants";
import type { CosmeticItem } from "@/features/info-sections/cosmetics/types";
import type { CosmeticsPreview, CosmeticPreviewRow } from "./gallery-showcase";

/** Only current verified discoveries; do not pass the full gallery to the hub. */
export async function loadCosmeticsPreview(locale: string): Promise<CosmeticsPreview | null> {
  const data = await loadServerGameData<{ items?: CosmeticItem[] } | null>(locale, "runtime/cosmetics", { throwOnNotFound: false });
  if (!data || !Array.isArray(data.items)) return null;
  const items = data.items;
  const inventory = items.map(row => ({ id: row.id, category: row.category ?? "" }));
  try {
    const journal = JSON.parse(
      await readFile(resolveServerChangelogPath("cosmetics"), "utf8"),
    ) as CosmeticJournal;
    // Only a journal for this exact inventory can prove recent additions or their absence.
    if (journal.schemaVersion !== 1 || !journal.batches?.length || journal.snapshot !== observeCosmetics(inventory, null).snapshot) return null;
    const keys = new Set(newCosmeticKeys(inventory, journal));
    const byKey = new Map(items.map((item) => [`${item.category}:${item.id}`, item]));
    const records: CosmeticPreviewRow[] = [];
    for (const batch of journal.batches.slice(1).reverse()) {
      const rows = batch.keys
        .filter((key) => keys.has(key))
        .flatMap((key) => {
          const row = byKey.get(key);
          return row ? [row] : [];
        })
        .sort((a, b) => idTail(b.id) - idTail(a.id) || b.id.localeCompare(a.id, "en"));
      const groups = new Map<string, CosmeticItem[]>();
      for (const row of rows) {
        const type = getItemCategory(row),
          list = groups.get(type) ?? [];
        list.push(row);
        groups.set(type, list);
      }
      // Items discovered together are grouped by category for the preview, not by an invented release order.
      for (let index = 0; [...groups.values()].some((list) => index < list.length); index++)
        for (const [category, list] of groups) {
          const row = list[index],
            image = row?.photo || row?.icon;
          if (!row || !image) continue;
          records.push({
            id: row.id,
            category: category as CosmeticPreviewRow["category"],
            name: row.name,
            name_en: row.name_en,
            name_ru: row.name_ru,
            rarity: row.rarity,
            quality: row.quality,
            image,
            version: batch.version,
          });
        }
    }
    const named = (row: CosmeticPreviewRow) =>
      [row.name_en, row.name_ru].every((v) => v && v !== row.id && v !== "DNT");
    if (records.length && !named(records[0]!)) {
      // Keep the readable cover from the approved gallery unless it would displace
      // a latest-version discovery from the first page on small screens (four tiles).
      const newestVersion = records[0]!.version;
      const newestCount = records.filter(row => row.version === newestVersion).length;
      const index = records.findIndex(row => named(row) && (newestCount < 4 || row.version === newestVersion));
      if (index > 0) {
        const matching = records.findIndex(
          (row) =>
            row.version === records[index]!.version &&
            row.category === records[0]!.category &&
            named(row),
        );
        const [lead] = records.splice(matching < 0 ? index : matching, 1);
        if (lead) records.unshift(lead);
      }
    }
    return {
      records,
      total: items.length,
      newCount: keys.size,
      versions: [
        ...new Set(records.map((row) => row.version).filter((v): v is string => Boolean(v))),
      ].sort((a, b) => a.localeCompare(b, "en", { numeric: true })),
    };
  } catch {
    return null;
  }
}
