import type { BuffCatalog } from "@tof-hub/game-domain";
import type { BuildCatalog } from "../build/types";
import { latestBrowserBuild } from "../build/ranking-build";
import { buildWeaponElements, mainWeaponResonance } from "../build/weapon-resonances";
import { applyDefaultConsumables, matchPresetElement, type ImpactMode, type Player } from "./model";
import type { OtherEncounter } from "./content";

export type Squad = {
  other?: OtherEncounter;
  grievous?: boolean;
  enemy: string;
  manualRes?: boolean;
  critEnemy?: string;
  customCrit?: string;
  custom: string;
  players: Player[];
  target: string;
  element: string;
  settings: Record<string, number>;
};
export type SavedBoard = {
  squad: Squad;
  impactMode: ImpactMode;
  view: "category" | "type" | "slot";
  hit: "general" | "skill" | "discharge";
};

// The encounter belongs to the calculation. Imported stats, food and Titan
// bonuses belong to the character, including a deliberate empty food slot.
export function focusPlayer(squad: Squad, id: string, cat: BuildCatalog, db: BuffCatalog,
  order = squad.players, manualElement?: string): Squad {
  const previous = squad.players.find(p => p.id === squad.target)!;
  const selected = order.find(p => p.id === id);
  if (!selected) return squad;
  const element = manualElement || selected.build?.element ||
    mainWeaponResonance(selected, cat)?.element || buildWeaponElements(selected, cat).flat()[0] || squad.element;
  const { consumables, autoFood, ...encounter } = previous.content ?? {};
  const main = { ...selected, content: {
    ...encounter, consumables: selected.content?.consumables, autoFood: selected.content?.autoFood,
  } };
  matchPresetElement(main, squad.element, element, db);
  if (!main.build || main.content.consumables) applyDefaultConsumables(main, element, cat);
  const players = order.map(p => p.id === id ? main :
    p.id === previous.id ? { ...p, content: { consumables, autoFood } } : p);

  // Encounter toggles are keyed by recipient. Reassign them without moving
  // toggles for gear or food, or resurrecting stale overrides on the new main.
  const settings: Squad["settings"] = {};
  for (const [key, value] of Object.entries(squad.settings)) {
    const parts = key.startsWith("[") ? JSON.parse(key) : undefined;
    if (parts?.[1] === "encounter" && typeof parts[2] === "string" &&
        !/^encounter\/(?:food|attack|titan)\//.test(parts[2])) {
      if (parts[0] !== previous.id) continue;
      parts[0] = id;
      settings[JSON.stringify(parts)] = value;
    } else settings[key] = value;
  }
  return { ...squad, target: id, element, players, settings };
}

const key = "tof-multiplier-v1";

function validPlayer(p: Player) {
  return typeof p.id === "string" && !!p.id && typeof p.name === "string" &&
    (p.markWeaponId === undefined || typeof p.markWeaponId === "string") &&
    (p.bygoneStars === undefined || !!p.bygoneStars && typeof p.bygoneStars === "object" &&
      Object.values(p.bygoneStars).every(n => Number.isInteger(n) && n >= 0 && n <= 3)) &&
    Array.isArray(p.weapons) && p.weapons.length === 3 &&
    p.weapons.every(w => typeof w.id === "string" && Number.isInteger(w.stars) &&
      (!w.skills || Array.isArray(w.skills)) && Array.isArray(w.matrices) &&
      w.matrices.length === 4 && w.matrices.every(m => typeof m.id === "string" && Number.isInteger(m.stars))) &&
    Array.isArray(p.relics) && p.relics.length === 2 && p.relics.every(r => typeof r.id === "string") &&
    Array.isArray(p.synthesis) && p.synthesis.every(s => typeof s.id === "string") &&
    (p.build?.weakPointLevel === undefined || (Number.isInteger(p.build.weakPointLevel) && p.build.weakPointLevel >= 0)) &&
    (p.build?.damageBoostLevel === undefined || (Number.isInteger(p.build.damageBoostLevel) && p.build.damageBoostLevel >= 0)) &&
    typeof p.traitId === "string" && (!p.build || Object.values(p.build.profiles).every(profiles =>
      Array.isArray(profiles) && profiles.length && profiles.every(f =>
        [f.flatAttack, f.attackPercent, f.critChance, f.critDamageBonus].every(Number.isFinite) &&
        (f.buildDamage == null || (Number.isFinite(f.buildDamage) && f.buildDamage >= 0)) &&
        (f.ownDamage === undefined || (Number.isFinite(f.ownDamage) && f.ownDamage >= 0 && f.buildDamage != null && f.ownDamage < f.buildDamage)) &&
        (f.universalAttack === null || Number.isFinite(f.universalAttack)))));
}

export function readBoard(cat: BuildCatalog, db: BuffCatalog): SavedBoard | undefined {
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
    // Migrate old provider selections to incoming effects on the main fighter.
    const legacy = saved.squad as Squad & { mentorship?: string[] };
    const pair = legacy.mentorship;
    const main = players.find(p => p.id === target)!;
    if (Array.isArray(pair) && pair.length === 2 && pair[0] !== pair[1] &&
        pair.includes(target) && pair.every(id => players.some(p => p.id === id))) {
      main.content = { ...main.content, mentor: true };
    }
    delete legacy.mentorship;
    for (const { slot, rule } of db.content?.drops ?? []) {
      if (!rule.team && rule.pct > 0) continue;
      for (const p of players) {
        if (p.content?.oow?.[slot] !== rule.key) continue;
        delete p.content.oow[slot];
        if (p !== main && rule.team && rule.pct > 0) {
          main.content = { ...main.content, support: [...new Set([...(main.content?.support ?? []), rule.key])] };
        }
      }
    }
    // Fill presets saved before automatic serum without undoing an explicit removal.
    if (main.content?.mentor && main.content.mentorGift === undefined &&
        (saved.squad.enemy === "comp4" || saved.squad.enemy === "comp8")) main.content.mentorGift = true;
    // Older imports with only a shot dropped the preset meal. A missing
    // consumables map on legacy captures can mean food is already in the stats.
    if (main.content?.mentor && (main.content.oow || main.build || saved.squad.enemy === "comp8") &&
        (!main.build || main.content.consumables)) {
      applyDefaultConsumables(main, element, cat);
    }
    if (players.some(p => p.browserImport)) {
      const revision = latestBrowserBuild()?.revision;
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
