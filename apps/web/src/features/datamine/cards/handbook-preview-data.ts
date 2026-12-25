import type { Locale } from "@tof-hub/i18n";
import { localizedUi } from "@tof-hub/i18n";
import { loadServerGameData } from "@/lib/game-data-server";
import type {
  HandbookBrainfieldData,
  HandbookEnhancementData,
  HandbookItem,
  HandbookMode,
  HandbookRandomStatsData,
  HandbookRandomStatsMode,
  Localized,
} from "../contracts/handbook";
import { brainfieldLayout } from "../handbook/brainfield-domain";
import { selectSuppressorMode, type SuppressorModeFile } from "../handbook/handbook-domain";

const file = <T>(id: string) =>
  loadServerGameData<T | null>("handbook", id, { throwOnNotFound: false });
const text = (value: Localized | null | undefined, locale: Locale, fallback = "") =>
  localizedUi(value, locale) || value?.en || fallback;
const item = (id: string, value: HandbookItem | undefined, locale: Locale) => ({
  id,
  name: text(value?.name, locale, id),
  icon: value?.icon,
});

export async function gearOdds(locale: Locale, server: HandbookMode) {
  type Raw = Pick<HandbookRandomStatsData, "slotNames" | "slotIcons"> & {
    modes: Record<string, HandbookRandomStatsMode>;
  };
  const src = await file<Raw>("random-stats");
  const mode = src?.modes[server === "mmo" ? "mmo" : "global"];
  const slots = mode?.slots.helmet?.orange;
  const pool = slots?.find((entry) => entry.primary) ?? slots?.[0];
  if (!src || !mode || !pool) return null;
  const valid = pool.weights
    .filter((w) => w.weight > 0 && mode.stats[w.stat]?.ranges.orange)
    .sort((a, b) => b.chance - a.chance);
  return {
    name: text(src.slotNames.helmet, locale, "Helmet"),
    icon: src.slotIcons.helmet?.normal,
    variant: [pool.selection?.variant?.name, pool.selection?.variant?.variant]
      .map((v) => text(v, locale))
      .filter(Boolean)
      .join(" · "),
    total: valid.length,
    rows: valid.slice(0, 5).map((w) => {
      const stat = mode.stats[w.stat]!,
        range = stat.ranges.orange!;
      return {
        id: w.stat,
        name: text(stat.name, locale, w.stat),
        icon: stat.icon,
        type: stat.type,
        chance: w.chance,
        min: range.min,
        max: range.max,
        percent: stat.percent,
      };
    }),
  };
}

export async function suppressorPreview(locale: Locale, server: HandbookMode) {
  const src = await file<SuppressorModeFile>("suppressor");
  const data = src && selectSuppressorMode(src, server);
  if (!data?.levels.length) return null;
  return data.levels.slice(-6).map((row) => {
    const prev = data.levels[data.levels.indexOf(row) - 1];
    return {
      version: row.version,
      previous: prev?.version,
      icon: row.icon,
      needLevel: row.needPlayerLevel,
      needScore: row.needScore,
      materials: [...new Set([...Object.keys(row.items), ...Object.keys(row.cumulative)])].map(
        (id) => ({
          ...item(id, data.items[id], locale),
          step: row.items[id] ?? 0,
          total: row.cumulative[id] ?? 0,
        }),
      ),
      stats: row.stats?.map((stat) => {
        const old = prev?.stats?.find((s) => s.type === stat.type);
        return {
          key: stat.type,
          name: text(data.statNames[stat.type], locale, stat.type),
          icon: data.statIcons[stat.type],
          value: stat.value,
          delta: old ? stat.value - old.value : null,
        };
      }),
      effects: row.effects,
    };
  });
}

export async function enhancementPreview(locale: Locale) {
  type Raw = Pick<HandbookEnhancementData, "items"> & {
    modes: { global?: Pick<HandbookEnhancementData, "families"> };
  };
  const src = await file<Raw>("enhancement");
  const family = src?.modes.global?.families.Equip_strengthen_cost;
  if (!src || !family?.levels.length) return null;
  const ids = [...new Set(family.levels.flatMap((row) => Object.keys(row.cumulative)))].filter(
    (id) => id !== "Gold",
  );
  return {
    count: family.slots?.length,
    materials: ids.map((id) => item(id, src.items[id], locale)),
    levels: [
      { level: 0, needPlayerLevel: 0, cumulative: {} },
      ...family.levels.map(({ level, needPlayerLevel, cumulative }) => ({
        level,
        needPlayerLevel,
        cumulative,
      })),
    ],
  };
}

export async function brainfieldPreview(locale: Locale) {
  const src = await file<HandbookBrainfieldData>("mmo-brainfield");
  if (!src?.groups.length) return null;
  const materials: Record<string, { name: string; icon: string | null }> = {};
  const chains = src.groups
    .map((group) => {
      const { positions } = brainfieldLayout(group);
      const nodes = group.nodes
        .filter((n) => n.kind === "attribute" && positions.has(n.id))
        .map((n) => ({
          id: n.id,
          name: text(n.name, locale, n.id),
          icon: n.icons.activated,
          max: n.maxLevel,
          ...positions.get(n.id)!,
          levels: n.levels
            .filter(
              (l) =>
                !l.attribute.isTag &&
                l.attribute.modifierOp === "MODIFY_MODOP_ADDITIVE" &&
                l.attribute.propValue != null &&
                Number.isFinite(l.attribute.propValue),
            )
            .map((l) => ({
              level: l.level,
              value: l.attribute.propValue!,
              materials: l.materials.map((m) => {
                materials[m.id] ??= { name: text(m.name, locale, m.id), icon: m.icon };
                return { id: m.id, count: m.count };
              }),
            })),
        }))
        .filter((n) => n.levels.length);
      const ids = new Set(nodes.map((n) => n.id)),
        xs = nodes.map((n) => n.x),
        ys = nodes.map((n) => n.y),
        minX = Math.min(...xs),
        minY = Math.min(...ys);
      return {
        index: group.index,
        name: text(group.name, locale, String(group.index + 1)),
        total: group.nodes.length,
        nodes: nodes.map((n) => ({
          ...n,
          x: ((n.x - minX) / (Math.max(...xs) - minX || 1)) * 100,
          y: ((n.y - minY) / (Math.max(...ys) - minY || 1)) * 100,
        })),
        edges: group.connections.flatMap((e) =>
          e.from && e.to && ids.has(e.from) && ids.has(e.to) ? [{ from: e.from, to: e.to }] : [],
        ),
      };
    })
    .filter((group) => group.nodes.length);
  return { chains, materials };
}

export type GearOdds = NonNullable<Awaited<ReturnType<typeof gearOdds>>>;
export type SuppressorPreview = NonNullable<Awaited<ReturnType<typeof suppressorPreview>>>;
export type EnhancementPreview = NonNullable<Awaited<ReturnType<typeof enhancementPreview>>>;
export type BrainfieldPreview = NonNullable<Awaited<ReturnType<typeof brainfieldPreview>>>;
