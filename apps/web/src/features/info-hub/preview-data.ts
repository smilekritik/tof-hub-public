import type { SimulacraDatasetItemRaw } from "@tof-hub/contracts";
import type { Locale } from "@tof-hub/i18n";
import type { MatrixItem } from "@/features/info-sections/matrices/types";
import type { RelicItem } from "@/features/info-sections/relics/types";
import type { PetItem, PetModuleFamily } from "@/features/info-sections/pets/types";
import type { FoodDishItem } from "@/features/info-sections/food/types";
import type { ArtworkItem } from "@/features/info-sections/arts/types";
import type { CosmeticsPreview } from "./gallery-showcase";

export type PreviewMode = "gacha" | "mmo";
/** This is deliberately not a full native catalog, and must never seed the catalog cache. */
export type PreviewGroup<T> = {
  rows: T[];
  total: number;
  unavailable: string[];
};
export type PreviewModes<T> = Record<PreviewMode, PreviewGroup<T>>;
export type InfoHubPreview = {
  locale: Locale;
  simulacra: PreviewModes<SimulacraDatasetItemRaw> | null;
  matrices: PreviewGroup<MatrixItem> | null;
  relics: PreviewModes<RelicItem> | null;
  pets: { modes: PreviewModes<PetItem>; modules: PetModuleFamily[] } | null;
  food: { dishes: PreviewGroup<FoodDishItem>; ingredients?: number; potions?: number } | null;
  cosmetics: CosmeticsPreview | null;
  arts: PreviewGroup<ArtworkItem> | null;
};

export function availableItem<T extends { id: string }>(group: PreviewGroup<T> | null | undefined, id: string | undefined) {
  return group && id && !group.unavailable.includes(id) ? group.rows.find(row => row.id === id) ?? null : null;
}
