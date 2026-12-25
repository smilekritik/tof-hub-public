import type { CompCatalogView } from '@tof-hub/game-domain';
import type { Locale } from '@tof-hub/i18n';
import { PRESET_LIST } from '@/features/comp/presets';

export const previewCompPresets = PRESET_LIST.filter(p => p.server === 'standard' &&
  PRESET_LIST.some(other => other.server === p.server && other.mode !== p.mode && other.name_en === p.name_en));

export type CompPreviewCatalog = { locale: Locale; catalog: CompCatalogView };

/** Only the rows referenced by the selectable native presets are needed in this read-only preview. */
export function projectCompPreviewCatalog(catalog: CompCatalogView | null, locale: Locale): CompPreviewCatalog | null {
  if (!catalog) return null;
  const traits = new Set<string>(), weapons = new Set<string>(), matrices = new Set<string>(), relics = new Set<string>();
  const add = (set: Set<string>, id?: string | null) => { if (id) set.add(id); };
  for (const preset of previewCompPresets) for (const player of preset.players) {
    add(traits, player.trait);
    for (const slot of player.weapons) {
      add(weapons, slot.id); add(weapons, slot.id2);
      add(matrices, slot.matrix?.id); add(matrices, slot.matrix?.id2);
    }
    for (const slot of player.relics) add(relics, slot.id);
  }
  return { locale, catalog: {
    generatedAt: catalog.generatedAt,
    roles: catalog.roles,
    simulacra: catalog.simulacra.filter(row => traits.has(row.id)),
    weapons: (catalog.weapons ?? []).filter(row => weapons.has(row.id)),
    matrices: catalog.matrices.filter(row => matrices.has(row.id)),
    relics: catalog.relics.filter(row => relics.has(row.id)),
    pets: [],
  }};
}
