import { orderedMatrixEffectPieceCount } from "../../../packages/game-domain/src/entities/matrix";
import { resolveValueRename } from "../../../packages/game-domain/src/build/multype-renames";
type Kind = "weapon" | "trait" | "matrix" | "relic";
type Owner = { kind: string; id: string; slot: string; depth: number; name?: string; ru?: string };
export type Snapshot = {
  scan: { gameVersion: string; generatedAt: string };
  mapping: Record<string, Record<string, string[]>>;
  owners: Record<string, Owner[]>;
  benediction?: Record<string, number>;
};
type Named = { id: string; name: string };
type Description = { description: string; name?: string; multipliers?: Record<string, number> };
type Character = Named & {
  weapon_id: string;
  weapon_name: string;
  element: string;
  element_secondary?: string | null;
  role: string;
  advancements: (Description & { star: number })[];
  traits: (Description & { affinity: number })[];
  weapon: {
    skills: Record<
      string,
      (Named &
        Description & {
          desc_display_en?: string;
          icon?: string | { resolved?: boolean; full?: string };
          desc_display_ru?: string;
          desc_en?: string;
          parameters?: {
            source?: string;
            rowName?: string;
            curveTable?: string;
            key: string;
            levels: Record<string, number>;
          }[];
          provenance?: Record<string, unknown>;
        })[]
    >;
  };
};
type Matrix = Named & {
  carriers: { weapon_name: string; weapon_id: string; char_name: string }[];
  effects: {
    piece_count: number;
    stars: { star: number; text: string; buff_id: string; is_global: boolean }[];
  }[];
};
type Relic = Named & { description: string; stars: (Description & { star: number })[] };
export type Catalog = { simulacra: Character[]; matrices: Matrix[]; relics: Relic[] };
export type Labels = {
  mainRenames: Record<string, string>;
  subRenames: Record<string, string>;
  valueRenames: Record<string, string>;
  groupRenames?: Record<string, string>;
};
const unique = <T>(a: T[]) => [...new Set(a)];

// These are search facets on a passage, never an assertion about all its modifiers.
const patterns = {
  exclude:
    /\b(?:cannot|can['’]t|does not|do not|doesn['’]t|will not|won['’]t|not|unable to)\s+(?:be\s+)?stack|unstackable|non[- ]stack|mutually exclusive/i,
  highest:
    /only (?:the )?(?:\w+ ){0,5}(?:with the )?highest (?:star|level|bonus|effect|value|amount|damage)|(?:takes?|taking) precedence/i,
  refresh:
    /refresh(?:ed|es|ing)?|reset(?:s|ting)? (?:the )?(?:duration|timer)|extend(?:s|ed)? (?:the )?duration/i,
  stacks: /\bstack(?:s|ing|able|ed)?\b/i,
  team: /\b(?:teammates?|allies|ally|(?<!graffiti )party|team|squad|other wanderers)\b/i,
  offhand: /off[- ]hand|background|not deployed|without deploying/i,
  ignore: /ignor\w*\s*.{0,55}(?<!crit )\b(?:resistances?|res)\b/i,
  shred:
    /(?:reduc\w*|lower(?! than)\w*|decreas\w*) [^.;,]{0,48}(?<!crit )\b(?:resistances?|res)\b|(?<!crit )\bresistances? (?:is |are )?(?:reduc|decreas|lower)|resistance-reducing/i,
  critRes: /crit resistance/i,
  shield: /ignor\w*.{0,48}shield/i,
  atk: /\b(?:increas\w*|boost\w*|gain\w*|raise\w*)\s+(?:(?:all|elemental|base|physical|fire|flame|volt|frost|altered|ice|thunder|the wanderer['’]s|your|own|and)\s+){0,5}atk\b|\batk (?:boost|by|increas|is increased)|\badds? [\d.]+% atk\b/i,
  crit: /\bcrit(?:ical)? (?:damage|rate|chance|dmg)/i,
  attack:
    /\b(?:all|base|flame|volt|physical|frost|altered) attack (?:by|increases?|is increased)|\b(?:increase|boost|gain) (?:base |all )?attack by/i,
  growth: /base (?:atk|attack|hp) growth/i,
  final: /final (?:damage|dmg)/i,
  taken:
    /damage (?:received|taken)|damage dealt to|take(?:s)? (?:an )?(?:extra|additional|increased|more)/i,
  damage:
    /\b(?:increas\w*|boost\w*|raise\w*) [^.;]{0,38}\b(?:damage|dmg)\b|(?:damage|dmg) (?:bonus|boost|increas)|bonus damage/i,
  scaling: /\b(?:per|for each|for every|based on (?:the )?number of)\b/i,
  coefficient:
    /damage multiplier (?:of |to )|bonus damage equal to|damage equal to [\d.,]+% of atk/i,
};
export function evidence(text: string) {
  const limits = [
    ...text.matchAll(
      /\b(?:(?:up to|maximum of|maximum|at most)\s+(\d+)\s+(?:stacks?|times)\b|(?:max(?:imum)? stacks? (?:to|of)|stack(?:s|ing)? (?:up to )?)\s*(\d+)\s*(?:times|stacks?|\.(?!\d)|$))/gi,
    ),
  ];
  return {
    tags: Object.entries(patterns)
      .filter(([tag, re]) =>
        re.test(
          tag === "damage"
            ? text.replace(
                /damage multiplier|bonus damage equal to|damage equal to [\d.,]+% of atk/gi,
                "coefficient",
              )
            : text,
        ),
      )
      .map(([tag]) => tag),
    stackLimits: unique(
      limits
        .filter((m) => !/^\s+(?:per|every)\b/i.test(text.slice(m.index + m[0].length)))
        .filter((m) => /stack/i.test(m[0]) || /stack(?:s|ing)?\s+$/i.test(text.slice(0, m.index)))
        .map((m) => Number(m[1] ?? m[2])),
    ),
    percentages: unique(
      [...text.matchAll(/([+-]?\d+(?:,\d{3})*(?:\.\d+)?)\s*%/g)].map((m) =>
        Number(m[1]!.replaceAll(",", "")),
      ),
    ),
    seconds: unique(
      [...text.matchAll(/(\d+(?:\.\d+)?)\s*(?:s|sec|seconds?)\b/gi)].map((m) => Number(m[1])),
    ),
  };
}

// A list of percentages is a rank candidate only when it uses one entry per consecutive star.
export function rankText(text: string, star: number, stars: number[]) {
  if (!stars.every((v, i) => v === i)) return text;
  return text.replace(/(?:\d+(?:\.\d+)?%\s*\/\s*)+\d+(?:\.\d+)?%/g, (list) => {
    const values = list.split(/\s*\/\s*/);
    return values.length === stars.length ? (values[star] ?? list) : list;
  });
}
export function passages(text: string) {
  return text
    .split(/(?<=[.!?])(?<!\b(?:[a-z]\.){2})\s+|\n+|;\s+(?=in addition,)/i)
    .map((t) => t.trim())
    .filter(Boolean)
    .map((quote, index) => ({ index, quote, ...evidence(quote) }));
}
export type Link = {
  file: string;
  module: string;
  attribute: string;
  depth?: number;
  reviewed?: boolean;
  category?: string;
  label?: string;
  note?: string;
};
type Item = {
  key: string;
  kind: Kind;
  id: string;
  name: string;
  ru: string;
  character?: string;
  weaponId?: string;
  set?: string;
  role?: string;
  element?: string;
  elementSecondary?: string;
  material?: boolean;
};
export type Slot = {
  key: string;
  item: string;
  slot: string;
  name?: string;
  skillName?: { en: string; ru: string };
  skillIcon?: string;
  text: string;
  ru: string;
  rankCandidate?: string;
  parameters?: Record<string, number>;
  tip?: {
    template?: string;
    origin?: Record<string, unknown>;
    params: NonNullable<Character["weapon"]["skills"][string][number]["parameters"]>;
  };
  buffId?: string;
  global?: boolean;
  lines: ReturnType<typeof passages>;
  links: Link[];
};

export function research(
  en: Catalog,
  ru: Catalog,
  snapshot: Snapshot,
  labels: Labels,
  server: "gacha" | "mmo" = "gacha",
) {
  const items: Item[] = [];
  const slots = new Map<string, Slot>();
  function add(
    item: Item,
    slot: string,
    text = "",
    translation = "",
    extra: Partial<
      Pick<Slot, "name" | "skillName" | "skillIcon" | "parameters" | "buffId" | "global" | "rankCandidate">
    > = {},
  ) {
    const key = item.key + "/" + slot;
    if (slots.has(key)) throw Error("Duplicate slot " + key);
    const value = {
      key,
      item: item.key,
      slot,
      text,
      ru: translation,
      ...extra,
      lines: passages(text),
      links: [],
    };
    slots.set(key, value);
    return slots.get(key)!;
  }
  function item(kind: Kind, id: string, data: Omit<Item, "kind" | "key" | "id">) {
    const value = { key: (server === "mmo" ? "mmo/" : "") + kind + "/" + id, kind, id, ...data };
    items.push(value);
    return value;
  }
  for (const x of en.simulacra) {
    const y = ru.simulacra.find((t) => t.id === x.id);
    const w = item("weapon", x.id, {
      name: x.weapon_name,
      ru: y?.weapon_name ?? "",
      character: x.name,
      weaponId: x.weapon_id,
      element: x.element,
      elementSecondary: x.element_secondary ?? undefined,
      role: x.role,
    });
    add(w, "A0");
    for (const a of x.advancements)
      add(
        w,
        "A" + a.star,
        a.description,
        y?.advancements.find((t) => t.star === a.star)?.description,
        { parameters: a.multipliers },
      );
    for (const [category, list] of Object.entries(x.weapon.skills))
      for (const a of list) {
        // Only exact IDs may share an owner. No guessed parent based on a common prefix.
        const skill = add(
          w,
          "skill/" + a.id,
          a.desc_display_en || a.description,
          a.desc_display_ru,
          {
            name: category + " / " + a.name,
            skillIcon: typeof a.icon === "string" ? a.icon : a.icon?.resolved ? a.icon.full : undefined,
            skillName: {
              en: a.name,
              ru: y?.weapon.skills[category]?.find((t) => t.id === a.id)?.name || a.name,
            },
          },
        );
        skill.tip = {
          template: a.desc_en,
          origin: a.provenance,
          params: (a.parameters ?? []).filter((p) => p.source === "DescParam"),
        };
      }
    if (!x.traits.length) continue;
    const tr = item("trait", x.id, { name: x.name, ru: y?.name ?? "", character: x.name });
    for (const a of x.traits)
      add(
        tr,
        "trait/" + a.affinity,
        a.description,
        y?.traits.find((t) => t.affinity === a.affinity)?.description,
        { name: a.name },
      );
  }
  const counts = new Map<string, Set<string>>();
  for (const o of Object.values(snapshot.owners).flat())
    if (o.kind === "matrices") {
      const set = counts.get(o.id) ?? new Set<string>();
      set.add(o.slot.split("/")[0]!);
      counts.set(o.id, set);
    }
  for (const x of en.matrices) {
    const y = ru.matrices.find((t) => t.id === x.id);
    const m = item("matrix", x.id, {
      name: x.carriers.map((t) => t.weapon_name).join(", ") || x.name,
      ru: y?.carriers.map((t) => t.weapon_name).join(", ") || y?.name || "",
      set: x.name,
      character: x.carriers.map((t) => t.char_name).join(", "),
      weaponId: x.carriers.length === 1 ? x.carriers[0]?.weapon_id : undefined,
    });
    for (const [index, e] of x.effects.entries())
      for (const a of e.stars) {
        const t = y?.effects[index]?.stars.find((t) => t.star === a.star);
        if (t && t.buff_id !== a.buff_id) throw Error("Mismatched translation " + a.buff_id);
        // Older public catalogs default missing counts to 2, even for single 3-piece effects.
        const known = counts.get(x.id);
        const pieces =
          x.effects.length === 1
            ? known?.size === 1
              ? [...known][0]
              : "?pc"
            : orderedMatrixEffectPieceCount(e, index) + "pc";
        const candidate = rankText(
          a.text,
          a.star,
          e.stars.map((v) => v.star),
        );
        add(m, pieces + "/" + a.star, a.text, t?.text, {
          buffId: a.buff_id,
          global: a.is_global,
          rankCandidate: candidate !== a.text ? candidate : undefined,
        });
      }
  }
  for (const x of en.relics) {
    const y = ru.relics.find((t) => t.id === x.id);
    const r = item("relic", x.id, {
      name: x.name,
      ru: y?.name ?? "",
      material: /increase its grade|EXP for upgrading Relics/i.test(x.description),
    });
    add(r, "initial", x.description, y?.description);
    for (const a of x.stars)
      add(r, "star/" + a.star, a.description, y?.stars.find((t) => t.star === a.star)?.description);
  }
  const byKey = new Map(items.map((t) => [t.key, t]));
  if (byKey.size !== items.length) throw Error("Duplicate catalog ID");
  for (const [module, attrs] of Object.entries(snapshot.mapping))
    for (const [attribute, files] of Object.entries(attrs))
      for (const file of files) {
        for (const o of snapshot.owners[file] ?? []) {
          const kind =
            o.kind === "simulacra/" + server
              ? o.slot.startsWith("trait/")
                ? "trait"
                : "weapon"
              : o.kind === "matrices" && server === "gacha"
                ? "matrix"
                : o.kind === "relics/" + server
                  ? "relic"
                  : null;
          if (!kind) continue;
          const owner = byKey.get((server === "mmo" ? "mmo/" : "") + kind + "/" + o.id);
          if (!owner) throw Error("Unknown source " + o.id);
          const slot = slots.get(owner.key + "/" + o.slot) ?? add(owner, o.slot);
          slot.links.push({
            file,
            module,
            attribute,
            depth: o.depth,
            category: labels.mainRenames[module],
            label: labels.subRenames[module + "::" + attribute],
            note: resolveValueRename(labels, module, attribute, file).rename || undefined,
          });
        }
      }
  return {
    schemaVersion: 1,
    server,
    scan: snapshot.scan,
    items,
    slots: [...slots.values()],
  };
}
