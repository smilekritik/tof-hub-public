import type { BuildCatalog } from "../build/types";
import { DRAFT_KEY } from "../build/draft-key";
import type { ImpactMode, Player } from "./model";

export type Squad = {
  grievous?: boolean;
  enemy: string;
  critEnemy?: string;
  customCrit?: string;
  custom: string;
  players: Player[];
  target: string;
  element: string;
  settings: Record<string, number>;
};
type SavedBoard = {
  squad: Squad;
  impactMode: ImpactMode;
  view: "category" | "type" | "slot";
  hit: "general" | "skill" | "discharge";
};

const key = "tof-multiplier-v1";

export function buildRevision(raw: string | null) {
  if (!raw) return null;
  const draft = JSON.parse(raw);
  return draft ? JSON.stringify([draft.updatedAt, draft.captureSource?.digest]) : null;
}

function validPlayer(p: Player) {
  return typeof p.id === "string" && !!p.id && typeof p.name === "string" &&
    Array.isArray(p.weapons) && p.weapons.length === 3 &&
    p.weapons.every(w => typeof w.id === "string" && Number.isInteger(w.stars) &&
      (!w.skills || Array.isArray(w.skills)) && Array.isArray(w.matrices) &&
      w.matrices.length === 4 && w.matrices.every(m => typeof m.id === "string" && Number.isInteger(m.stars))) &&
    Array.isArray(p.relics) && p.relics.length === 2 && p.relics.every(r => typeof r.id === "string") &&
    Array.isArray(p.synthesis) && p.synthesis.every(s => typeof s.id === "string") &&
    typeof p.traitId === "string" && (!p.build || Object.values(p.build.profiles).every(profiles =>
      Array.isArray(profiles) && profiles.length && profiles.every(f =>
        [f.flatAttack, f.attackPercent, f.critChance, f.critDamageBonus].every(Number.isFinite) &&
        (f.buildDamage == null || (Number.isFinite(f.buildDamage) && f.buildDamage >= 0)) &&
        (f.ownDamage === undefined || (Number.isFinite(f.ownDamage) && f.ownDamage >= 0 && f.buildDamage != null && f.ownDamage < f.buildDamage)) &&
        (f.universalAttack === null || Number.isFinite(f.universalAttack)))));
}

export function readBoard(cat: BuildCatalog): SavedBoard | undefined {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return;
    const saved: SavedBoard = JSON.parse(raw);
    const { players, target, element, settings, custom, customCrit } = saved.squad;
    if (!Array.isArray(players) || !players.every(validPlayer) || !players.some(p => p.id === target) ||
        new Set(players.map(p => p.id)).size !== players.length || !Object.hasOwn(cat.elementIcons, element) ||
        typeof custom !== "string" || (customCrit !== undefined && typeof customCrit !== "string") ||
        !["category", "type", "slot"].includes(saved.view) || !["slot", "requirement", "character"].includes(saved.impactMode) ||
        !["general", "skill", "discharge"].includes(saved.hit) ||
        !Object.entries(settings).every(([id, value]) => Number.isFinite(value) &&
          (!id.startsWith("[") || Array.isArray(JSON.parse(id))))) return;
    if (players.some(p => p.browserImport)) {
      const revision = buildRevision(localStorage.getItem(DRAFT_KEY));
      for (const player of players) {
        if (player.browserImport?.revision !== revision) delete player.browserImport;
      }
    }
    return saved;
  } catch {
    return;
  }
}

export function saveBoard(board: SavedBoard) {
  try {
    localStorage.setItem(key, JSON.stringify(board));
    return true;
  } catch {
    return false;
  }
}
