import type { SimulacraDatasetItemRaw } from "@tof-hub/contracts";
import stages from "./generated/synesthesia.json";

export function synesthesiaStages(character: SimulacraDatasetItemRaw) {
  if (character.server_mode === "mmo" || character.edition === "mmo") return [];
  return Object.hasOwn(stages, character.id) ? stages[character.id as keyof typeof stages] : [];
}
