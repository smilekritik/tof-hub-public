import type { BuffCatalog, BuffRule, TeamProtectionRule } from "@tof-hub/game-domain";
import type { research, Slot, Snapshot, Catalog } from "./multype-research";

import type { conditionIndex } from "./multype-conditions";
type Notes = {
  teamProtection?: {
    key: string;
    match: string;
    stat: TeamProtectionRule["stat"];
    elements?: string[];
    role?: string;
    ru?: string;
    conflict?: boolean;
  }[];
  caps: BuffCatalog["caps"];
  fusion: {
    pairs: string[][];
    wound?: { id: string; file: string; element: string; general: string; specific: string };
    reactions: Record<string, { id: string; file: string; attributes: string[] }>;
  };
  exclude: { nonGlobal: string[]; locationOnly: string[]; utility: string[] };
  cases: {
    key: string;
    match: string;
    calc?: Partial<BuffRule> & {
      stat: BuffRule["stat"];
      allRanks?: boolean;
      rankSeries?: boolean;
      flatSeries?: boolean;
      percentIndex?: number;
      stackSeries?: boolean;
      perTargetSeries?: boolean;
    };
    pct?: number;
    limit?: number;
    condition: string;
    status?: string;
    file?: string;
    grievousFile?: string;
    includesBase?: string;
    modifier?: import("./multype-weapon-audit").ModifierConstraint;
    activations?: NonNullable<BuffRule["activation"]>[];
    attribute?: string;
    reviewedFile?: string;
    reviewedModule?: string;
    sharesBaseModifier?: boolean;
    rankFile?: string;
    rankFiles?: (string | null)[];
    source?: string;
    reported?: { en: string; ru: string };
    rename?: { file: string; module: string; label: string };
    duplicates?: string;
    excluded?: string;
    documentOnly?: boolean;
  }[];
};
const passiveElements = {
  frost: "Ice",
  flame: "Fire",
  physical: "Phy",
  volt: "Thunder",
  altered: "Superpower",
};

// A source slot can also link to healing, movement, charge or a defensive buff.
// Such a file is not evidence for the percentage on a damage or ATK line.
export function matchesBuffAttribute(
  stat: BuffRule["stat"],
  attribute: string,
  elements?: string[],
) {
  const suffix = {
    flatAtk: "AtkAdded",
    atk: "AtkMult",
    enemyAtk: "AtkMult",
    ignore: "DefIgnoreMult",
    hitIgnore: "DefIgnoreMult",
    elemental: "AtkExtraUpMult",
    shred: "DefMult",
    taken: "AtkBeExtraUpMult",
  };
  // Build supplies food's fixed post-percent ATK separately from equipment attributes.
  if (stat === "postAtk") return false;
  if (stat === "final") return attribute === "FinalDamageExtraUpMult";
  if (stat === "common") return attribute === "CommonAtkMult";
  if (stat === "enemyAtk" && !elements?.length && attribute === "CommonAtkMult") return true;
  if (stat === "flatAtk" && !elements?.length) return attribute === "CommonAtkAdded";
  if (stat === "shieldIgnore") return attribute === "ArmorDamageExtraDownMultMult";
  if (stat === "critRate" || stat === "critIgnore") return attribute === "FinalCrit";
  if (stat === "critShred") return attribute === "FinalCritDef";
  if (stat === "critDamage") return attribute === "CritDam" || attribute === "CritDamAdded";
  if (stat === "unknown") return true;
  if (stat === "taken" && !elements?.length) return attribute === "FinalDamageBeExtraUpMult";
  return Object.entries(passiveElements).some(
    ([el, prefix]) =>
      (!elements?.length || elements.some((e) => e.toLowerCase() === el)) &&
      attribute === prefix + suffix[stat],
  );
}

// Require a complete unconditional statement and a unique passive binding per attribute.
// A second, named attack coefficient is not a second global bonus.
function weaponPassives(
  text: string,
  links: ReturnType<typeof research>["slots"][number]["links"],
) {
  const opening = text.split(/(?<=[.!?])\s+/)[0]!;
  const parts = opening
    .replace(/^increases? /i, "")
    .replace(/\.$/, "")
    .split(/,? and |, /i);
  if (!/^increases? /i.test(opening)) return [];
  const result: Pick<BuffRule, "stat" | "pct" | "elements" | "links" | "en">[] = [];
  for (const [index, part] of parts.entries()) {
    const m =
      /^(final|frost|flame|physical|volt|all element(?:al)?) (?:damage|dmg) (?:boosted )?by (\d+(?:\.\d+)?)%$/i.exec(
        part,
      );
    if (!m) {
      if (!index || !/^(?:triggers |advances |.+?'s .+? to [\d,]+%)/i.test(part)) return [];
      break;
    }
    const type = m[1]!.toLowerCase();
    const stat = type === "final" ? "final" : "elemental";
    const attrs =
      stat === "final"
        ? ["FinalDamageExtraUpMult"]
        : (type.startsWith("all ")
            ? Object.values(passiveElements)
            : [passiveElements[type as keyof typeof passiveElements]]
          ).map((v) => v + "AtkExtraUpMult");
    const refs = links.filter((l) => attrs.includes(l.attribute));
    if (
      attrs.some((a) => refs.filter((l) => l.attribute === a).length !== 1) ||
      refs.some((l) => l.module !== "ModuleExtraType_WeaponPassive")
    )
      continue;
    result.push({
      stat,
      pct: Number(m[2]),
      en: opening,
      elements: type in passiveElements ? [type[0]!.toUpperCase() + type.slice(1)] : undefined,
      links: refs.map((l) => [l.module, l.attribute, l.file]),
    });
  }
  return result;
}

// A buff can reference the other ranks of its own series. Only narrow a family
// if the selected buff_id has a matching file. Shared sub-effects may use Lv1
// on every rank and must not disappear.
export function matrixRankLinks({ buffId, links }: Pick<Slot, "buffId" | "links">) {
  const marker = /_(?:lv|level)(\d+)(?=_|\.|$)/i;
  const level = buffId?.match(marker)?.[1];
  if (!level) return links;
  // A fixed subeffect can live on level 1 while the damage column scales.
  // Compare only siblings in the same Multype column.
  const family = (link: Slot["links"][number]) =>
    JSON.stringify([link.module, link.attribute, link.file.replace(marker, "_#")]);
  const selected = new Set(links.filter((l) => l.file.match(marker)?.[1] === level).map(family));
  return links.filter(
    (link) => !selected.has(family(link)) || link.file.match(marker)?.[1] === level,
  );
}

// Trait assets can link back to the previous level and vice versa. Only drop a
// previous-level *column* when both directions establish the nearer file.
function traitRankLinks(slot: Slot, previous?: Slot) {
  if (!previous) return slot.links;
  return slot.links.filter((link) => {
    const higher = link.file.replace(/_level1(?=_|\.)/i, (level) => level.slice(0, -1) + "2");
    if (link.reviewed || higher === link.file || link.depth === undefined) return true;
    const depth = (source: Slot, file: string) =>
      source.links.find(
        (other) =>
          other.file === file &&
          other.module === link.module &&
          other.attribute === link.attribute &&
          !other.reviewed,
      )?.depth;
    const current = depth(slot, higher);
    const low = depth(previous, link.file);
    const back = depth(previous, higher);
    return !(
      current !== undefined &&
      current < link.depth &&
      low !== undefined &&
      back !== undefined &&
      low < back
    );
  });
}

function reactionRules(
  { pairs, reactions }: Notes["fusion"],
  snapshot: Snapshot,
  en: Catalog,
  ru: Catalog,
): BuffRule[] {
  const passives = (catalog: Catalog) =>
    catalog.simulacra.flatMap((x) => x.weapon.skills.passives ?? []);
  return pairs.map((elements) => {
    const config = reactions[elements.join("+")];
    if (!config) throw Error("Missing reaction for " + elements.join("+"));
    const { id, file, attributes } = config;
    const skill = passives(en).find((x) => x.id === id);
    const translation = passives(ru).find((x) => x.id === id);
    const amounts =
      /damage taken by (\d+(?:\.\d+)?)% \(and an additional (\d+(?:\.\d+)?)% in team play\)/i;
    const match = skill?.description.match(amounts);
    if (!skill || !translation || !match || attributes.length !== elements.length)
      throw Error("Review reaction " + id);
    // The same reaction can appear on multiple weapons and in reversed element order.
    // A changed charge bonus must not silently inherit the first weapon's values.
    const reverse = "reaction_" + [...elements].reverse().join("_").toLowerCase();
    for (const variant of passives(en).filter((x) => x.id === id || x.id === reverse)) {
      const values = variant.description.match(amounts);
      if (!values || values[1] !== match[1] || values[2] !== match[2])
        throw Error("Divergent reaction bonus " + variant.id);
    }
    const links: NonNullable<BuffRule["links"]> = attributes.map((attr) => {
      if (!snapshot.mapping.NoModule?.[attr]?.includes(file))
        throw Error("Missing reaction binding " + file + "/" + attr);
      return ["NoModule", attr, file];
    });
    return {
      key: id,
      group: id,
      stat: "taken",
      elements,
      links,
      team: true,
      event: true,
      pct: Number(match[1]),
      skillIcon: typeof skill.icon === "string" ? skill.icon : undefined,
      reaction: { en: skill.name, ru: translation.name, teamBonus: Number(match[2]) },
      en: skill.description,
      ru: translation.description,
    };
  });
}

// Only weapons with this exact charge passive can provide the wound.
// Its two modifiers use different Multype columns, but share one activation.
function woundRules(
  config: Notes["fusion"]["wound"],
  snapshot: Snapshot,
  en: Catalog,
  ru: Catalog,
) {
  const result = new Map<string, BuffRule[]>();
  if (!config) return result;
  const { id, file, general, specific, element } = config;
  if (![general, specific].every((attr) => snapshot.mapping.NoModule?.[attr]?.includes(file)))
    throw Error("Review wound columns for " + file);
  for (const weapon of en.simulacra) {
    const skill = weapon.weapon.skills.passives?.find((x) => x.id === id);
    if (!skill) continue;
    const localized = ru.simulacra
      .find((x) => x.id === weapon.id)
      ?.weapon.skills.passives?.find((x) => x.id === id);
    const match = skill.description.match(
      /grievous for [\d.]+ seconds, increasing their damage received by ([\d.]+)%.*?When in team play, physical damage dealt to grievous targets is increased by an additional ([\d.]+)%/i,
    );
    if (!match || !localized) throw Error("Check charged attack " + weapon.id);
    const key = "weapon/" + weapon.id + "/skill/" + id;
    const reaction = { en: skill.name, ru: localized.name, teamBonus: 0, wound: true };
    result.set(
      key,
      [general, specific].map((attribute, i) => ({
        key,
        group: i === 0 ? id : id + "/" + element,
        stat: "taken",
        pct: Number(match[i + 1]),
        team: true,
        event: true,
        sharedTrigger: true,
        reaction,
        skillIcon: typeof skill.icon === "string" ? skill.icon : undefined,
        elements: i === 0 ? undefined : [element],
        links: [["NoModule", attribute, file]],
        en: skill.description,
        ru: localized.description,
      })),
    );
  }
  if (!result.size) throw Error("Missing charge passive " + id);
  return result;
}

export function calculatorCatalog(
  data: ReturnType<typeof research>,
  notes: Notes,
  equipment: ReturnType<typeof conditionIndex>,
  snapshot: Snapshot,
  en: Catalog,
  ru: Catalog,
): BuffCatalog {
  const rules: BuffCatalog["rules"] = {};
  for (const [file, pct] of Object.entries(snapshot.benediction ?? {})) {
    const owners = snapshot.owners[file]?.filter((o) => o.kind === "simulacra/gacha" && o.slot === "A0");
    const attributes = snapshot.mapping.NoModule;
    const pair = Object.entries(passiveElements).find(([, prefix]) =>
      attributes?.[prefix + "AtkMult"]?.includes(file),
    );
    if (!pair || owners?.length !== 1) throw Error("Review team ATK source " + file);
    const [element, prefix] = pair;
    const owner = "weapon/" + owners[0]!.id;
    const key = owner + "/A0";
    (rules[owner] ??= []).push({
      key, from: 0, group: key + "/benediction", stat: "atk", pct, role: "healer", team: true,
      elements: [element[0]!.toUpperCase() + element.slice(1)],
      links: [["NoModule", prefix + "AtkMult", file]],
      en: "While Benediction Resonance is active, the team gains " + pct + "% " + element + " ATK.",
      ru: "При резонансе исцеления " +
        ({Ice: "ледяная", Fire: "огненная", Phy: "физическая", Thunder: "электрическая"} as Record<string,string>)[prefix] +
        " АТК всей команды повышается на " + pct + "%.",
    });
  }
  const wounds = woundRules(notes.fusion.wound, snapshot, en, ru);
  const matrixEffectRanks: Record<string, number> = {};
  const matrixAttackLinks: NonNullable<BuffCatalog["matrixAttackLinks"]> = {};
  const lowerTraits = new Map(
    data.slots.filter((s) => s.slot === "trait/1200").map((s) => [s.item, s]),
  );
  const bySlot = new Map(equipment.map((e) => [e.key, e]));
  const weapons = new Map(
    data.items.filter((i) => i.kind === "weapon").map((w) => [w.weaponId, w.id]),
  );
  const excluded = [
    ...notes.exclude.nonGlobal,
    ...notes.exclude.locationOnly,
    ...data.items.filter((i) => i.material).map((i) => i.key),
  ];
  const ids = new Set(data.items.map((i) => i.key));
  for (const n of notes.cases) {
    if (n.calc?.useWeaponElements && !n.calc.requires?.includes(n.calc.useWeaponElements))
      throw Error("Missing form requirement " + n.key);
    const alternative = n.calc?.distinct?.orWeapon;
    const weapons = alternative
      ? [...(n.calc?.requires ?? []), alternative]
      : (n.calc?.requires ?? []);
    for (const id of weapons) if (!ids.has("weapon/" + id)) throw Error("Missing weapon " + id);
    if (
      n.calc?.stackTotals &&
      (n.calc.stackTotals[0] !== n.pct ||
        n.calc.stackTotals.some((value) => !n.match.includes(String(value) + "%")))
    )
      throw Error("Check stack totals " + n.key);
  }
  for (const s of data.slots) {
    if (excluded.includes(s.item) || notes.exclude.utility.includes(s.item)) continue;
    // Collection passives apply without equipping the relic and are outside this model.
    if (
      s.item.startsWith("relic/") &&
      s.slot === "star/4" &&
      /even (?:if|when) (?:not deployed|undeployed)/i.test(s.text)
    )
      continue;
    const matrix = s.item.startsWith("matrix/"),
      trait = s.item.startsWith("trait/");
    const key = matrix || trait ? s.key : s.item;
    const wound = wounds.get(s.key);
    if (wound) (rules[key] ??= []).push(...wound);
    const rankless = matrix ? s.key.replace(/\/\d+$/, "") : s.key;
    const sourceLinks = matrix
      ? matrixRankLinks(s)
      : trait && s.slot === "trait/4000"
        ? traitRankLinks(s, lowerTraits.get(s.item))
        : s.links;
    if (matrix) {
      const rank = Number(s.slot.split("/").at(-1));
      matrixEffectRanks[rankless] = Math.max(matrixEffectRanks[rankless] ?? 0, rank);
      const attackLinks = sourceLinks.filter((l) =>
        /^(Fire|Ice|Thunder|Phy|Superpower)AtkMult$/.test(l.attribute),
      );
      if (attackLinks.length)
        matrixAttackLinks[key] = attackLinks.map((l) => [l.module, l.attribute, l.file]);
    }
    const text = s.rankCandidate ?? s.text;
    const add = (
      stat: BuffRule["stat"],
      pct: number,
      en: string,
      ru: string,
      options: Partial<BuffRule> = {},
      file?: string,
      attr?: string,
      module?: string,
    ) => {
      const from = Number(/^(?:A|star\/)(\d+)$/.exec(s.slot)?.[1] ?? 0);
      let candidates = sourceLinks
        // A reviewed file only identifies its named effect, not every effect on that star.
        .filter(
          (l) =>
            (file ? l.file === file : !l.reviewed) &&
            (!attr || l.attribute === attr) &&
            (!module || l.module === module),
        );
      candidates = candidates.filter((l) =>
        matchesBuffAttribute(stat, l.attribute, options.elements),
      );
      if (trait && !file && options.group === rankless + "/base") {
        // A custom calculation may include both the unconditional base and
        // a stance bonus. A second modifier in that file can have a zero curve.
        const shared = notes.cases.find(
          (c) => c.key === s.key && c.sharesBaseModifier && c.calc?.stat === stat,
        );
        if (shared) {
          candidates = candidates.filter(
            (l) => l.file === shared.reviewedFile && l.module === shared.reviewedModule,
          );
          if (candidates.length !== 1) throw Error("Recheck base modifier " + s.key);
        }
        const separate = notes.cases
          .filter((c) => c.key === s.key)
          .map((c) => c.rename?.file ?? (c.modifier ? c.reviewedFile : undefined));
        candidates = candidates.filter((l) => !separate.includes(l.file));
      }
      if (matrix && options.group?.startsWith(rankless + "/equipped/")) {
        // A separate team scaling effect can share the equipped bonus's column.
        const teamFiles = notes.cases
          .filter(
            (c) =>
              c.key === rankless + "/0" && c.calc?.allRanks && c.calc.team && c.calc.stat === stat,
          )
          .map((c) => c.file);
        candidates = candidates.filter((l) => !teamFiles.includes(l.file));
      }
      // Repeated files can provide all five elemental attributes. Truncating this list
      // before choosing the hit element can drop a valid Multype column.
      const links = candidates.map(
        (l) => [l.module, l.attribute, l.file] as [string, string, string],
      );
      // Only a fallback for rows without a verified attribute, e.g. missing rank files.
      const bucket =
        matrix && (stat === "final" || stat === "elemental") ? "matrix." + stat : undefined;
      (rules[key] ??= []).push({
        key: s.key,
        stat,
        pct,
        from,
        group: rankless,
        bucket,
        en,
        ru,
        original: { en: s.text, ru: s.ru },
        ...((options.defaultOff || options.team) && s.skillName ? { skillName: s.skillName } : {}),
        ...(s.skillIcon ? { skillIcon: s.skillIcon } : {}),
        links,
        ...(candidates.some((link) => link.reviewed) && file ? { inferred: true } : {}),
        ...options,
      });
    };
    // Team elemental ATK comes exclusively from the scanned friend modifiers above.
    if (s.item.startsWith("weapon/") && /^A[1-6]$/.test(s.slot)) {
      // Inspect each sentence separately. A personal passive elsewhere on the
      // same star does not determine who receives a conditional crit bonus.
      if (!notes.cases.some((n) => n.key === s.key && n.calc?.stat === "critRate")) {
        const rateLinks = sourceLinks.filter((l) => !l.reviewed && l.attribute === "FinalCrit");
        if (rateLinks.length === 1) {
          const patterns = s.lines.flatMap(({ quote }) => {
            const allies =
              /^Grants? (\d+(?:\.\d+)?)% Crit Rate to nearby allies when Benediction Resonance is active\.$/i.exec(
                quote,
              );
            const personal =
              /^After using [^,]+, grant a (\d+(?:\.\d+)?)% crit chance for the next \d+ seconds\.$/i.exec(
                quote,
              );
            if (!allies && !personal) return [];
            return [{ quote, pct: Number((allies ?? personal)![1]), allies: !!allies }];
          });
          if (patterns.length === 1) {
            const effect = patterns[0]!;
            add(
              "critRate",
              effect.pct,
              effect.quote,
              s.ru,
              {
                event: true,
                ...(effect.allies ? { role: "healer", team: true, othersOnly: true } : {}),
              },
              rateLinks[0]!.file,
              "FinalCrit",
            );
          }
        }
      }
      // Only a complete, timed Benediction wave with a single matching file
      // for all five attributes qualifies. Leave ambiguous recipients for review.
      if (!notes.cases.some((n) => n.key === s.key)) {
        for (const { quote } of s.lines) {
          const wave =
            /^While Benediction Resonance is active, targets hit by [^,.]+ gain [^,.]+, receiving (\d+(?:\.\d+)?)% All Element Damage boost for (\d+)s \(Unstackable\)\.$/i.exec(
              quote,
            );
          if (!wave) continue;
          const attrs = Object.values(passiveElements).map((prefix) => prefix + "AtkExtraUpMult");
          const linked = s.links.filter((link) => attrs.includes(link.attribute));
          if (
            !attrs.every((attr) => linked.filter((l) => l.attribute === attr).length === 1) ||
            new Set(linked.map((l) => l.module + "::" + l.file)).size !== 1
          )
            continue;
          add("elemental", Number(wave[1]), quote, s.ru, {
            team: true,
            event: true,
            role: "healer",
            group: linked[0]!.file,
            links: linked.map((l) => [l.module, l.attribute, l.file]),
          });
        }
      }
      for (const bonus of weaponPassives(text, s.links)) {
        add(bonus.stat, bonus.pct, bonus.en, s.ru.split(/(?<=[.!?])\s+/)[0] ?? "", {
          bucket: "weapon.passive." + bonus.stat,
          elements: bonus.elements,
          links: bonus.links,
        });
      }
    }
    // A named weapon is a restriction on the hit, not a global bonus for wearing the trait.
    // Require both the catalog name and a unique matching modifier on this trait level.
    if (trait && s.slot === "trait/4000" && !notes.cases.some((n) => n.key === s.key)) {
      const weapon = en.simulacra.find((w) => "trait/" + w.id === s.item);
      const stack =
        /^For every 1 enemy hit by [^,.]+, increase (.+)'s damage by (\d+(?:\.\d+)?)% for \d+ seconds, stacking up to (\d+) times\.$/i.exec(
          text,
        );
      const personal =
        /^(?:Increase final damage by \d+(?:\.\d+)?%\.\s+)?Increase (.+)'s (flame|physical|volt|frost|altered) damage by (\d+(?:\.\d+)?)%\.$/i.exec(
          text,
        );
      if (weapon && weapon.weapon_name === (stack ?? personal)?.[1]) {
        const stat = stack ? "final" : "elemental";
        const el = personal?.[2]?.toLowerCase();
        const elements = el ? [el[0]!.toUpperCase() + el.slice(1)] : undefined;
        const links = sourceLinks.filter(
          (l) => !l.reviewed && matchesBuffAttribute(stat, l.attribute, elements),
        );
        if (links.length === 1 && links[0]!.module === "ModuleExtraType_Pet") {
          const line = s.lines.at(-1)!.quote;
          add(
            stat,
            Number(stack?.[2] ?? personal?.[3]),
            line,
            s.ru,
            {
              elements,
              requires: [weapon.id],
              position: "main",
              group: rankless + "/held",
              ...(stack ? { stacks: Number(stack[3]), event: true } : {}),
            },
            links[0]!.file,
          );
        }
      }
    }
    // Only complete, unconditional opening statements. Do not scrape skill coefficients.
    if (matrix || trait) {
      const fixed =
        /^increases? (final damage|final dmg|frost damage|flame damage|physical damage|volt damage|all elemental damage|volt and frost damage|physical and flame damage|flame and physical damage|frost and volt damage) by (\d+(?:\.\d+)?)%(?:\.|$)/i.exec(
          text,
        );
      const reviewedBase = notes.cases.some(
        (n) => n.key === (matrix ? rankless + "/0" : s.key) && n.calc?.group === rankless + "/base",
      );
      if (fixed && !reviewedBase && !/activate by equipping/i.test(text)) {
        const type = fixed[1]!.toLowerCase();
        const elements =
          !type.startsWith("all ") && !type.startsWith("final")
            ? type
                .replace(" damage", "")
                .split(" and ")
                .map((e) => e[0]!.toUpperCase() + e.slice(1))
            : undefined;
        add(
          type.startsWith("final") ? "final" : "elemental",
          Number(fixed[2]),
          fixed[0],
          s.ru.split(/(?<=[.!?])\s/)[0] ?? "",
          { elements, group: rankless + "/base" },
        );
      }
    }
    if (matrix) {
      const combined =
        /^increases? final (?:dmg|damage) and all elemental damage by (\d+(?:\.\d+)?)%\./i.exec(
          text,
        );
      if (combined)
        for (const stat of ["final", "elemental"] as const)
          add(stat, Number(combined[1]), combined[0], s.ru, { group: rankless + "/base" });
      // Personal, unconditional critical damage. Require a matching modifier on this rank.
      const critical = /^increase(?:s)? crit damage by (\d+(?:\.\d+)?)%\./i.exec(text);
      if (critical && sourceLinks.some((l) => matchesBuffAttribute("critDamage", l.attribute)))
        add("critDamage", Number(critical[1]), critical[0], s.ru);
      // Explicit equipment clauses can gate one part without gating the base set.
      for (const part of bySlot.get(s.key)?.parts ?? []) {
        if (
          (part.check !== "named" && part.check !== "mechanic") ||
          part.required.length !== 1 ||
          part.part !== 0
        )
          continue;
        const required = weapons.get(part.required[0]);
        const clause = text.split(/(?<=[.!?])\s+/)[part.index];
        if (
          !required ||
          !clause ||
          !/\b(equipp\w*|deployed)\b/i.test(clause) ||
          /seconds|for \d|resonance|upon|after using|skill damage|teammate|stack|target|while |per |dodge/i.test(
            clause,
          )
        )
          continue;
        const crit = /\bcrit damage by (\d+(?:\.\d+)?)%/i.exec(clause);
        if (
          crit &&
          !notes.cases.some((n) => n.key === rankless + "/0" && n.calc?.stat === "critDamage") &&
          sourceLinks.some((l) => matchesBuffAttribute("critDamage", l.attribute))
        )
          add("critDamage", Number(crit[1]), clause, s.ru, {
            requires: [required],
            group: rankless + "/equipped/" + part.index,
          });
        if (part.check !== "named") continue;
        const after =
          /\b(final|frost|flame|volt|physical|all element(?:al)?) (?:damage|dmg) by (?:an (?:additional|extra) )?(\d+(?:\.\d+)?)%/i.exec(
            clause,
          );
        const before =
          /\b(\d+(?:\.\d+)?)% (?:bonus )?(final|frost|flame|volt|physical|all element(?:al)?) (?:damage|dmg)\b/i.exec(
            clause,
          );
        const type = (after?.[1] ?? before?.[2])?.toLowerCase();
        if (!type) continue;
        const stat = type === "final" ? "final" : "elemental";
        const elements =
          type === "final" || type.startsWith("all ")
            ? undefined
            : [type[0]!.toUpperCase() + type.slice(1)];
        add(stat, Number(after?.[2] ?? before?.[1]), clause, s.ru, {
          elements,
          requires: [required],
          group: rankless + "/equipped/" + part.index,
          event: /deployed/i.test(clause),
        });
      }
    }
    for (const n of notes.cases) {
      if (
        n.excluded ||
        n.documentOnly ||
        !(s.key === n.key || (n.calc?.allRanks && n.key === rankless + "/0"))
      )
        continue;
      const {
        rankSeries,
        flatSeries,
        allRanks,
        percentIndex = 0,
        stackSeries,
        perTargetSeries,
        ...calc
      }: Partial<NonNullable<Notes["cases"][number]["calc"]>> = n.calc ?? {};
      if (stackSeries) {
        const limits = /stack(?:ing)? up to (\d+(?:\/\d+)+) times/i.exec(s.text)?.[1]?.split("/");
        const stacks = Number(limits?.[Number(s.key.split("/").at(-1))]);
        if (!Number.isInteger(stacks) || stacks < 1) throw Error("Check stack limits " + s.key);
        calc.stacks = stacks;
      }
      const line = s.lines.find((l) => l.quote.includes(n.match))?.quote ?? s.text;
      const rank = Number(s.slot.split("/").at(-1));
      if (flatSeries) {
        const values = /Base Attack by (\d+(?:\/\d+)+) for/i.exec(s.text)?.[1]?.split("/");
        const amount = Number(values?.[rank]);
        if (!Number.isInteger(amount) || amount <= 0 || !n.rankFiles?.[rank])
          throw Error("Check flat ATK series " + s.key);
        calc.flatAmount = amount;
      }
      const ranked = flatSeries
        ? 0
        : rankSeries
          ? Number([...text.matchAll(/(\d+(?:\.\d+)?)%/g)][percentIndex]?.[1])
          : n.pct;
      if (rankSeries) {
        const chosen = [...text.matchAll(/(\d+(?:\.\d+)?)%/g)][percentIndex];
        if (
          !Number.isFinite(ranked) ||
          !chosen ||
          /^\s*(?:of (?:Max )?)?HP\b/i.test(text.slice(chosen.index! + chosen[0].length))
        )
          throw Error("Check bonus percentage, excluding HP thresholds " + s.key);
      }
      if (
        !n.calc &&
        rules[key]?.some(
          (x) => x.key === s.key && x.stat === "final" && x.pct === n.pct && x.en.includes(n.match),
        )
      )
        continue;
      if (n.calc && ranked === undefined) throw Error("No percent " + n.key);
      if (
        calc.stat === "flatAtk" &&
        !flatSeries &&
        !calc.flatAmount &&
        (!calc.flatCap || !ranked || !text.replaceAll(",", "").includes(String(calc.flatCap)))
      )
        throw Error("Check flat ATK cap " + n.key);
      if (
        calc.flatAmount &&
        !flatSeries &&
        !text.replaceAll(",", "").includes(String(calc.flatAmount))
      )
        throw Error("Check fixed ATK " + n.key);
      const rankedFile =
        n.rankFiles?.[rank] ??
        (n.rename?.file ?? n.rankFile ?? n.reviewedFile)?.replace(
          "{rank}",
          String(Number(s.slot.split("/").at(-1)) + 1),
        );
      if (
        rankedFile &&
        !sourceLinks.some(
          (l) => l.file === rankedFile && (!n.attribute || n.attribute === l.attribute),
        )
      )
        throw Error("Missing reviewed file " + rankedFile + " for " + s.key);
      if (
        n.reported &&
        (s.text ||
          !n.file ||
          n.source !== "project_owner" ||
          !n.attribute ||
          !sourceLinks.some(
            (l) =>
              l.file === n.file &&
              l.attribute === n.attribute &&
              matchesBuffAttribute(calc.stat!, l.attribute, calc.elements),
          ))
      )
        throw Error("Review player observation " + n.key);
      let total = ranked ?? 0;
      if (perTargetSeries) {
        const series =
          /by (\d+(?:\.\d+)?)%, with an additional (\d+(?:\.\d+)?)% for each target hit, up to (\d+(?:\.\d+)?)%/.exec(
            n.match,
          );
        const step = Number(series?.[2]);
        const cap = Number(series?.[3]);
        const count = Math.ceil((cap - total) / step);
        if (
          Number(series?.[1]) !== total ||
          !Number.isSafeInteger(count) ||
          count < 1 ||
          count > 100
        )
          throw Error("Check per-target cap " + n.key);
        calc.stackTotals = Array.from({ length: count }, (_, i) =>
          Math.min(cap, total + (i + 1) * step),
        );
        total = calc.stackTotals[0]!;
      }
      if (n.includesBase) {
        const bases = rules[key]?.filter((r) => r.key === n.includesBase && r.stat === calc.stat);
        const base = bases?.length === 1 ? bases[0] : undefined;
        const extra = /\b(?:extra|additional|additionally increased by) (\d+(?:\.\d+)?)%/i.exec(
          line,
        );
        if (
          !base?.original ||
          base.stacks !== calc.stacks ||
          !!base.team !== !!calc.team ||
          base.elements?.join() !== calc.elements?.join() ||
          base.until !== Number(s.slot.split("/")[1]) ||
          ranked === undefined ||
          Number(extra?.[1]) !== ranked
        )
          throw Error("Check cumulative rank " + n.key);
        calc.rankBonus = { baseKey: base.key, extra: ranked };
        total += base.pct;
        const prefix = "R" + base.from + " · ";
        const upgraded = "\nR" + base.until + " · ";
        calc.original = {
          en: prefix + base.original.en + upgraded + s.text,
          ru: prefix + base.original.ru + upgraded + s.ru,
        };
      }
      if (n.grievousFile) {
        const links = s.links
          .filter((l) => l.file === n.grievousFile)
          .map((l) => [l.module, l.attribute, l.file] as [string, string, string]);
        if (
          !links.length ||
          !text.includes("Effect is doubled to grievous targets.") ||
          !text.includes("up to " + calc.stacks + " times")
        )
          throw Error("Check grievous effect " + n.key);
        calc.grievous = { factor: 2, links };
      }
      for (const activation of n.activations ?? [undefined])
        add(
          n.calc?.stat ?? "unknown",
          total,
          rankSeries || n.calc?.previewCopies ? text : line,
          rankSeries || n.calc?.previewCopies ? s.ru : n.condition,
          {
            ...calc,
            ...(n.rankFiles?.[rank] === null ? { links: [] } : {}),
            ...(n.reported ? { original: n.reported } : {}),
            // The advancement identifies the unlock. Its ability text describes a different effect.
            ...(n.modifier?.summary ? { original: undefined, ...n.modifier.summary } : {}),
            ...(activation ? { activation, group: s.key + "/" + activation } : {}),
            ...(n.duplicates === "per_owner" ? { perOwner: true } : {}),
            ...(n.calc?.previewCopies ? { stacks: n.limit } : {}),
            ...(!n.calc ? { group: s.key + "/" + n.match } : {}),
            conflict: n.status === "conflict",
          },
          rankedFile ?? n.file,
          n.attribute,
          n.reviewedModule,
        );
    }
  }
  // Identify the reviewed clause, not the first number in a multi-effect description.
  const teamProtection: NonNullable<BuffCatalog["teamProtection"]> = {};
  for (const note of notes.teamProtection ?? []) {
    const slot = data.slots.find((s) => s.key === note.key);
    const values = note.match.match(/\d+(?:\.\d+)?(?=%)/g);
    if (!slot?.text.includes(note.match) || values?.length !== 1 || excluded.includes(slot.item))
      throw Error("Review team protection: " + note.key);
    const key = slot.item.startsWith("trait/") ? slot.key : slot.item;
    (teamProtection[key] ??= []).push({
      key: slot.key,
      group: slot.key,
      stat: note.stat,
      pct: Number(values[0]),
      team: true,
      from: Number(/^(?:A|star\/)(\d+)$/.exec(slot.slot)?.[1] ?? 0),
      skillName: slot.skillName,
      skillIcon: slot.skillIcon,
      elements: note.elements,
      role: note.role,
      conflict: note.conflict,
      en: slot.text,
      ru: note.ru ?? slot.ru,
    });
  }
  return {
    version: data.scan.gameVersion,
    teamProtection,
    rules,
    matrixAttackLinks,
    matrixEffectRanks,
    caps: notes.caps,
    excluded,
    fusion: reactionRules(notes.fusion, snapshot, en, ru),
  };
}
