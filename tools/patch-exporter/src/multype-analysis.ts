import { passages, type Slot, type Link, type Snapshot, type Labels } from "./multype-research";

// Candidates for manual review. There is deliberately no "active" default here.
const families = {
  ignore: /DefIgnore(?:Mult)?$/,
  shred: /^(?:Fire|Ice|Thunder|Phy|Superpower|Element)DefMult$/,
  shield: /ArmorDamage|ATField/,
  critRes: /CritDef/,
  crit: /Crit/,
  atk: /Atk(?:Added|Mult|Base)$/,
  attack: /Atk(?:Added|Mult|Base)$/,
  final: /FinalDamage(?:Be)?Extra(?:Up|Down)Mult$/,
  damage: /(?:Atk|FinalDamage)(?:Be)?Extra(?:Up|Down)Mult$/,
  taken: /(?:Atk|FinalDamage)BeExtra(?:Up|Down)Mult|SufferInjury/,
};
const scopes = {
  team: /\b(?:teammates?|allies|ally|other wanderers|across the team)\b/i,
  enemy: /\b(?:targets?|enemies|enemy|opponents?)\b/i,
  self: /\b(?:yourself|self|the wanderer|caster|user)\b/i,
  shield: /\bshield/i,
  boss: /\bboss/i,
  benediction: /benediction/i,
  fortitude: /fortitude/i,
  zone: /\b(?:nearby|area|radius|within \d+ met|in the zone)\b/i,
  swap: /\b(?:switching|swapping|switch to)/i,
  kill: /\b(?:kill|defeat)/i,
  equipped: /\bequipp/i,
  offhand: /off[- ]hand|background|not deployed/i,
  skill: /\bskill/i,
  discharge: /discharge/i,
  hit: /\bhit/i,
  dodge: /dodge/i,
  normal: /normal attack/i,
  crit: /\bcrit/i,
  cooldown: /cooldown/i,
};
const elements = {
  Fire: /\b(?:flame|fire)\b/i,
  Ice: /\b(?:ice|frost)\b/i,
  Thunder: /\b(?:volt|thunder)\b/i,
  Phy: /\bphysical\b/i,
  Superpower: /\baltered\b/i,
};
export function analyze(slots: Slot[], mapping: Snapshot["mapping"]) {
  const byFile = new Map<string, { module: string; attribute: string; file: string }[]>();
  for (const [module, attrs] of Object.entries(mapping))
    for (const [attribute, files] of Object.entries(attrs))
      for (const file of files) {
        if (!byFile.has(file)) byFile.set(file, []);
        byFile.get(file)!.push({ module, attribute, file });
      }
  const byItem = new Map<string, Slot[]>();
  for (const s of slots) {
    if (!byItem.has(s.item)) byItem.set(s.item, []);
    byItem.get(s.item)!.push(s);
  }
  return slots.flatMap((s) => {
    const sameItem = byItem.get(s.item)!;
    const lines = s.rankCandidate ? passages(s.rankCandidate) : s.lines;
    return lines.flatMap((line) => {
      const { quote, tags } = line;
      const facets = tags.filter((k): k is keyof typeof families => Object.hasOwn(families, k));
      if (
        !facets.length &&
        !tags.some((t) => ["highest", "exclude", "team", "refresh", "stacks"].includes(t))
      )
        return [];
      const conditions = Object.entries(scopes)
        .filter(([, re]) => re.test(quote))
        .map(([k]) => k);
      const elementHints = Object.entries(elements)
        .filter(([, re]) => re.test(quote))
        .map(([k]) => k);
      const fits = (l: Pick<Link, "attribute">) =>
        facets.some((k) => families[k].test(l.attribute)) &&
        (!elementHints.length ||
          !Object.keys(elements).some((k) => l.attribute.startsWith(k)) ||
          elementHints.some((k) => l.attribute.startsWith(k)));
      const direct = s.links.filter(fits);
      const id = s.buffId ?? (s.slot.startsWith("skill/") ? s.slot.slice(6) : null);
      const nameCandidates = id
        ? (byFile.get(id + ".json") ?? []).filter(
            (l) => fits(l) && !direct.some((d) => d.file === l.file),
          )
        : [];
      // Only put forward a neighbouring slot if the file stem equals the tip ID exactly.
      const tip = s.slot.startsWith("skill/") ? s.slot.slice(6) + ".json" : null;
      const related = tip
        ? sameItem
            .filter((t) => t !== s && t.links.some((l) => l.file === tip && fits(l)))
            .map((t) => t.key)
        : [];
      const parameterHits = Object.entries(s.parameters ?? {})
        .filter(([, v]) => line.percentages.some((p) => Math.abs(p - v * 100) < 1e-7))
        .map(([k]) => k);
      const refs = (s.tip?.params ?? [])
        .filter((p) => line.percentages.includes(p.levels?.["1"]!))
        .map((p) => p.rowName ?? p.key);
      const repeats = sameItem
        .filter((t) => t !== s && t.lines.some((x) => x.quote === quote))
        .map((t) => t.key);
      return [
        {
          key: s.key,
          index: line.index,
          quote,
          facets,
          conditions,
          elementHints,
          parameterHits,
          refs,
          related,
          repeats,
          rules: tags.filter((k) =>
            ["highest", "exclude", "refresh", "stacks", "offhand"].includes(k),
          ),
          limits: line.stackLimits,
          matches: direct.map((l) => s.links.indexOf(l)),
          nameCandidates,
          status: direct.length
            ? "slot_attribute"
            : related.length
              ? "tip_file"
              : s.links.length
                ? "other_attribute"
                : "no_link",
        },
      ];
    });
  });
}
type Supplement = {
  id: string;
  name: string;
  name_ru?: string;
  description_en?: string;
  description_ru?: string;
  effect_text?: string;
  formatted_effects?: string[];
  description?: string;
  category?: string;
  source_edition?: string;
  skills?: { name: string; description: string }[];
  stars?: { star: number; description: string }[];
};
type Pets = {
  items: Supplement[];
  modules: {
    levels: { id: string; name_en: string; name_ru: string; desc_en: string; desc_ru: string }[];
  }[];
};
type Modes = Record<
  string,
  {
    id: string;
    name: { en: string; ru: string };
    description: { en: string; ru: string };
    source: { asset: string };
  }[]
>;
type Other = {
  key: string;
  kind: string;
  name: string;
  ru?: string;
  text: string;
  translation?: string;
  asset?: string;
  slots: Slot[];
};
export function supplement(
  snapshot: Snapshot,
  labels: Labels,
  read: (key: string, lang?: string) => unknown,
) {
  const items = new Map<string, Other>();
  function create(
    kind: string,
    id: string,
    name: string,
    text: string,
    ru?: string,
    translation?: string,
    asset?: string,
  ) {
    const key = kind + "/" + id;
    if (items.has(key)) throw Error("duplicate item " + key);
    const a: Other = {
      key,
      kind,
      name: name || id,
      ru,
      text: text || "",
      translation,
      asset,
      slots: [],
    };
    items.set(key, a);
    return a;
  }
  function slot(a: Other, id: string, text = "", ru = "") {
    const s: Slot = {
      key: a.key + "/" + id,
      item: a.key,
      slot: id,
      text,
      ru,
      lines: passages(text.replace(/<[^>]+>/g, "")),
      links: [],
    };
    a.slots.push(s);
    return s;
  }
  for (const kind of ["food", "food-mmo", "items", "items-mmo"]) {
    const list = (locale: string) => {
      if (kind.startsWith("items"))
        return Object.values(read(kind, locale) as Record<string, Supplement>);
      const data = read(kind, locale) as { items: Supplement[]; potions: Supplement[] };
      return [...data.items, ...data.potions];
    };
    const ru = new Map(list("ru").map((x) => [x.id, x]));
    for (const x of list("en")) {
      const y = ru.get(x.id);
      const a = create(
        kind,
        x.id,
        x.name,
        x.description_en || x.description || "",
        y?.name,
        x.description_ru ?? y?.description,
      );
      if (kind.startsWith("food"))
        slot(
          a,
          "use",
          x.effect_text || x.formatted_effects?.join("\n"),
          y?.effect_text || y?.formatted_effects?.join("\n"),
        );
      else if (a.text) slot(a, "description", a.text, a.translation);
    }
  }
  const pets = read("pets") as Pets;
  for (const x of pets.items.filter((x) => x.category === "combat")) {
    const a = create("pets", x.id, x.name, x.description ?? "", x.name_ru, x.description_ru);
    for (const [j, t] of (x.skills ?? []).entries())
      slot(a, "skill/" + j, t.description).name = t.name;
    for (const t of x.stars ?? []) slot(a, "star/" + t.star, t.description);
  }
  for (const group of pets.modules)
    for (const x of group.levels ?? [])
      slot(create("pet-modules", x.id, x.name_en, "", x.name_ru), "module", x.desc_en, x.desc_ru);
  for (const [mode, entries] of Object.entries((read("oow/effects") as { modes: Modes }).modes))
    for (const x of entries)
      slot(
        create("oow/" + mode, x.id, x.name.en, "", x.name.ru, undefined, x.source.asset),
        "effect",
        x.description.en,
        x.description.ru,
      );
  const unresolved: string[] = [];
  for (const [module, attrs] of Object.entries(snapshot.mapping))
    for (const [attribute, files] of Object.entries(attrs))
      for (const file of files) {
        if (!snapshot.owners[file]?.length) unresolved.push(file);
        for (const o of snapshot.owners[file] ?? []) {
          if (/^(?:simulacra\/|relics\/|matrices$)/.test(o.kind)) continue;
          const a = items.get(o.kind + "/" + o.id);
          if (!a) throw Error("missing " + o.kind + "/" + o.id);
          const s = a.slots.find((s) => s.slot === o.slot) ?? slot(a, o.slot);
          s.links.push({
            module,
            attribute,
            file,
            depth: o.depth,
            category: labels.mainRenames[module],
            label: labels.subRenames[module + "::" + attribute],
            note: labels.valueRenames[file],
          });
        }
      }
  const catalog = [...items.values()];
  const details = catalog.filter(
    (i) =>
      i.slots.some((s) => s.links.length || s.lines.some((l) => l.tags.length)) ||
      !i.kind.startsWith("items"),
  );
  return {
    inventory: catalog.map((i) => ({
      key: i.key,
      name: i.name,
      kind: i.kind,
      linked: i.slots.some((s) => s.links.length),
      text: !!i.text || i.slots.some((s) => s.text),
    })),
    details,
    analysis: analyze(
      details.flatMap((i) => i.slots),
      snapshot.mapping,
    ),
    unassigned: [...new Set(unresolved)],
  };
}
