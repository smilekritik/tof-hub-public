import type { Locale } from "@tof-hub/i18n";
type MultypeMappingDataset = Record<string, Record<string, string[]>>;
import { loadServerGameData } from "@/lib/game-data-server";
import { loadServerMultype } from "../data/loaders";
import { CATEGORY_LABELS_RU } from "../multype/multype-copy";
import {
  canonicalizeValueBaseKey,
  resolveValueRename,
  stripJsonExtension,
} from "../multype/multype-domain";

export const attributes = [
  [
    "FinalDamageExtraUpMult",
    "Final damage",
    "Итоговый урон",
    "",
    "ModuleExtraType_Talent",
    "ModuleExtraType_WeaponPassive",
  ],
  ["FireAtkExtraUpMult", "Flame", "Огонь", "Flame", "NoModule", "ModuleExtraType_WeaponPassive"],
  ["IceAtkExtraUpMult", "Frost", "Лёд", "Frost", "NoModule", "ModuleExtraType_WeaponActive"],
  ["ThunderAtkExtraUpMult", "Volt", "Электро", "Volt", "NoModule", "ModuleExtraType_WeaponActive"],
  [
    "PhyAtkExtraUpMult",
    "Physical",
    "Физ.",
    "Physical",
    "NoModule",
    "ModuleExtraType_WeaponPassive",
  ],
  [
    "SuperpowerAtkExtraUpMult",
    "Altered",
    "Аберрация",
    "Altered",
    "NoModule",
    "ModuleExtraType_WeaponPassive",
  ],
] as const;
export async function multypePreview(locale: Locale) {
  const [data, icons] = await Promise.all([
    loadServerMultype(locale, { throwOnNotFound: false }),
    loadServerGameData<{ elements: Record<string, { icon?: string }> } | null>(
      "",
      "build-stat-icons",
      { throwOnNotFound: false },
    ),
  ]);
  const mapping = data?.mapping as MultypeMappingDataset | undefined;
  if (!mapping) return null;
  const groups = Object.entries(mapping).flatMap(([main, cols]) =>
    Object.entries(cols).map(([sub, files]) => ({
      main,
      sub,
      files,
      count: files.length,
      label:
        (locale === "ru" && CATEGORY_LABELS_RU[main]) ||
        (main === "NoModule" ? "No category" : data.mainRenames?.[main]) ||
        main,
      subLabel: data.subRenames?.[main + "::" + sub] || sub,
    })),
  );
  const brief = ({ main, sub, count, label, subLabel }: (typeof groups)[number]) => ({
    main,
    sub,
    count,
    label,
    subLabel,
  });
  const examples = (g: (typeof groups)[number]) => {
    const pool = g.files
      .map((id) => {
        const { rename, renameSource } = resolveValueRename(data, g.main, g.sub, id);
        return { id, name: rename, rank: renameSource === "exact" ? 0 : renameSource === "group" ? 1 : 2 };
      })
      .sort((a, b) => a.rank - b.rank || a.id.length - b.id.length || a.id.localeCompare(b.id, "en"));
    const unique: typeof pool = [];
    for (const v of pool) {
      if (
        !unique.some(
          (x) =>
            (x.name && x.name === v.name) ||
            canonicalizeValueBaseKey(stripJsonExtension(x.id)) ===
              canonicalizeValueBaseKey(stripJsonExtension(v.id)),
        )
      )
        unique.push(v);
      if (unique.length === 2) break;
    }
    return unique.map(({ id, name }) => ({ id, name }));
  };
  // Rebuild membership from the currently published scan, not from demo IDs.
  // Prefer existing reviewed names, then cover distinct groups/attributes; the
  // bounded examples automatically follow fresh scans and never imply a buff's strength.
  const membershipById = new Map<string, (typeof groups)[number][]>();
  for (const group of groups) for (const file of group.files) {
    const membership = membershipById.get(file);
    if (membership) { if (!membership.includes(group)) membership.push(group); }
    else membershipById.set(file, [group]);
  }
  const reviewedOrder = new Map(Object.keys(data.valueRenames ?? {}).map((id, index) => [id, index]));
  const candidates = [...membershipById].map(([id, membership]) => {
    const names = new Set(membership.map((group) => resolveValueRename(data, group.main, group.sub, id).rename).filter(Boolean));
    const name = data.valueRenames?.[id] || (names.size === 1 ? [...names][0] : null) || id;
    return { id, name, membership, reviewed: name !== id, order: reviewedOrder.get(id) ?? Number.MAX_SAFE_INTEGER };
  });
  const sample: typeof candidates = [], families = new Set<string>(), usedNames = new Set<string>();
  const coveredGroups = new Set<string>(), coveredAttributes = new Set<string>();
  const familyOf = (id: string) => canonicalizeValueBaseKey(stripJsonExtension(id));
  const score = (candidate: (typeof candidates)[number]) => {
    const groups = new Set(candidate.membership.map((group) => group.main));
    const attrs = new Set(candidate.membership.map((group) => group.sub));
    return [...groups].filter((group) => !coveredGroups.has(group)).length * 2 +
      [...attrs].filter((attr) => !coveredAttributes.has(attr)).length;
  };
  const tie = (a: (typeof candidates)[number], b: (typeof candidates)[number]) =>
    a.order - b.order || a.id.length - b.id.length || a.id.localeCompare(b.id, "en");
  while (sample.length < 6) {
    const remaining = candidates.filter((row) => !families.has(familyOf(row.id)) && !usedNames.has(row.name));
    const reviewed = remaining.filter((row) => row.reviewed);
    const pool = reviewed.length ? reviewed : remaining;
    if (!pool.length) break;
    pool.sort((a, b) => (sample.length ? score(b) - score(a) : 0) || tie(a, b));
    const chosen = pool[0]!;
    sample.push(chosen);
    families.add(familyOf(chosen.id));
    usedNames.add(chosen.name);
    for (const group of chosen.membership) {
      coveredGroups.add(group.main);
      coveredAttributes.add(group.sub);
    }
  }
  return {
    scan: data.scan,
    counts: {
      groups: Object.keys(mapping).length,
      columns: groups.length,
      entries: groups.reduce((sum, g) => sum + g.count, 0),
      files: membershipById.size,
    },
    attributes: attributes
      .map(([sub, en, ru, element, left, right]) => ({
        id: sub,
        label: locale === "ru" ? ru : en,
        icon: icons?.elements[element]?.icon,
        left,
        right,
        groups: groups
          .filter((g) => g.sub === sub)
          .map((g) => ({ ...brief(g), examples: examples(g) })),
      }))
      .filter((a) => a.groups.length > 1),
    buffs: sample.map(({ id, name, membership }) => ({ id, name, groups: membership.map(brief) })),
  };
}
export type MultypePreview = NonNullable<Awaited<ReturnType<typeof multypePreview>>>;
