/** Keep the current selection available while excluding weapons used in the other slots. */
export function availableWeapons<T extends { id: string; weaponId?: string }>(
  catalog: readonly T[], equipped: readonly { id: string }[], index: number, mode: "gacha" | "mmo",
) {
  const used = new Set(equipped.filter((slot, i) => i !== index && slot.id).map(slot =>
    catalog.find(item => item.id === slot.id)?.weaponId || slot.id));
  return catalog.filter(item => (mode !== "gacha" || !item.id.endsWith("-mmo")) &&
    !used.has(item.weaponId || item.id));
}
