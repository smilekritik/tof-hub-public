import type { research, Slot } from "./multype-research";

type Report = ReturnType<typeof research>;
type Rules = {
  version: string;
  matrix: Record<string, string[]>;
  trait: Record<string, string[]>;
  splitBefore: string[];
  bothWeapons: { key: string; contains: string; require: string[] }[];
  alternatives: Record<string, string>;
};
type Exclusions = Record<"nonGlobal" | "locationOnly" | "utility", string[]>;

type FusionRules = {
  source: string;
  scope: "enemy";
  duplicates: "refresh";
  pairs: [string, string][];
};

export function elementEvidence(report: Report, rules?: FusionRules) {
  return report.items
    .filter((item) => item.kind === "weapon")
    .map((item) => {
      const skills = report.slots.filter(
        (slot) => slot.item === item.key && slot.slot.startsWith("skill/"),
      );
      const modes = skills.filter((s) =>
        /switch .+mode under Skills|has \d+ elemental types/i.test(s.text),
      );
      const fusion = skills.filter((s) => s.tip?.origin?.source === "DualElementFusion");
      const pair = rules?.pairs.find(
        ([a, b]) =>
          (a === item.element && b === item.elementSecondary) ||
          (b === item.element && a === item.elementSecondary),
      );
      return {
        key: item.key,
        weaponId: item.weaponId,
        primary: item.element,
        secondary: item.elementSecondary,
        modeSlots: modes.map((s) => s.key),
        generatedFusionSlots: fusion.map((s) => s.key),
        fusion:
          pair && rules
            ? {
                stackGroup: "fusion_" + pair.join("_").toLowerCase(),
                pair,
                source: rules.source,
                scope: rules.scope,
                duplicates: rules.duplicates,
              }
            : undefined,
        secondaryCounting: item.elementSecondary ? "unverified" : undefined,
      };
    });
}

// Keep a count requirement separate from the event that actually applies the buff.
export function elementRequirement(text: string) {
  // A malformed substitution such as "25%2" is not a reliable count.
  if (/%\d+\s+or more/i.test(text)) return undefined;
  const separate = text.match(/\bfor every ((?:[a-z]+\/)+[a-z]+) weapon equipped\b/i);
  if (separate) {
    const elements = separate[1]!.toLowerCase().split("/");
    if (text.toLowerCase().includes(elements.join("/") + " damage"))
      return { elements, minimum: 1, perWeapon: true, separateElements: true };
  }
  const swap = text.match(/switching between (frost|volt|flame|physical|altered) weapons/i);
  if (swap) return { elements: [swap[1]!.toLowerCase()], minimum: 2, perWeapon: false };
  const match = text.match(
    /\b(every (?:1 )?|(?:at least )?([123]) (?:or more )?)(frost|volt|flame|physical|altered)(?: or (frost|volt|flame|physical|altered))? weapons?\b/i,
  );
  if (!match || !/equip/i.test(text)) return undefined;
  return {
    elements: match
      .slice(3)
      .filter(Boolean)
      .map((e) => e.toLowerCase()),
    minimum: Number(match[2] ?? 1),
    perWeapon: !match[2],
  };
}

export function conditionIndex(report: Report, rules: Rules, exclude: Exclusions) {
  if (rules.version !== report.scan.gameVersion)
    throw Error("Review equipment requirements for current version");
  const weapons = report.items.filter((i) => i.kind === "weapon");
  const byItem = new Map(report.items.map((i) => [i.key, i]));
  const byId = new Map(weapons.map((i) => [i.id, i]));
  const ownerOf = new Map(weapons.map((i) => [i.weaponId, i]));
  const skip = new Map(
    Object.entries(exclude).flatMap(([reason, list]) => list.map((key) => [key, reason] as const)),
  );
  for (const key of skip.keys()) if (!byItem.has(key)) throw Error("Unknown exclusion " + key);
  const includes = (text: string, word: string) => text.toLowerCase().includes(word.toLowerCase());
  const records = report.slots.map((s: Slot) => {
    const item = byItem.get(s.item)!;
    const { kind, id } = item;
    const baseKey = kind === "matrix" ? s.key.slice(0, s.key.lastIndexOf("/")) : s.key;
    const excluded = item.material ? "material" : skip.get(s.item);
    const own = kind === "trait" ? byId.get(id) : ownerOf.get(item.weaponId);
    const terms =
      kind === "matrix" ? rules.matrix[id] : kind === "trait" ? rules.trait[id] : undefined;
    const parts = s.lines.flatMap(({ quote, index }) => {
      // Keep the original text, including rank lists. Never infer that a carrier is
      // mandatory for a whole set just because one sentence names its weapon.
      let split = quote;
      if (kind === "trait" || kind === "matrix")
        for (const boundary of rules.splitBefore)
          split = split.replace(" " + boundary, "\n" + boundary);
      return split.split("\n").map((text, part) => {
        const alternative = rules.alternatives[baseKey];
        const both = rules.bothWeapons.find((b) => b.key === s.key && includes(text, b.contains));
        const named = own?.name && includes(text, own.name) && !/other than/i.test(text);
        const signature = terms?.find((t) => includes(text, t));
        const requiresOwn =
          kind === "weapon" ||
          ((kind === "trait" || kind === "matrix") && !alternative && (named || signature));
        const ids = both ? both.require : requiresOwn && own ? [own.id] : [];
        const required = ids.map((id) => {
          const w = byId.get(id);
          if (!w?.weaponId) throw Error("Unknown required weapon " + id);
          return w.weaponId;
        });
        const check = both
          ? "pair"
          : kind === "weapon"
            ? "source"
            : alternative
              ? "alternative"
              : named
                ? "named"
                : signature
                  ? "mechanic"
                  : "unspecified";
        const triggers = Object.entries({
          composition:
            /\b(?:each|every|at least|different|other equipped|[123] (?:or more )?(?:\w+ )?weapons?|only \d+ target)/i,
          resonance: /resonance/i,
          position: /main slot|off-hand slot|on-field/i,
          action:
            /\b(?:upon|using|cast|trigger|switch|when|after|hit|killed|dealing|during|while|if|gain a stack)/i,
          team: /team|allies|ally/i,
          area: /nearby|within \d+|in the zone|domain/i,
          passiveRelic: /even (?:when |if )?not deployed/i,
        })
          .filter(([, re]) => re.test(text))
          .map(([key]) => key);
        const following = s.lines[index + 1]?.quote;
        const qualifier =
          following && /^Activated? by equipping/i.test(following) ? following : undefined;
        if (qualifier && !triggers.includes("composition")) triggers.push("composition");
        const composition = qualifier
          ? elementRequirement(qualifier)
          : kind === "trait" || kind === "matrix"
            ? elementRequirement(text)
            : undefined;
        if (composition && !triggers.includes("composition")) triggers.push("composition");
        return {
          index,
          part,
          text,
          required,
          check,
          signature,
          alternative,
          triggers,
          qualifier,
          composition,
        };
      });
    });
    return { key: s.key, excluded, parts };
  });
  return records;
}

// Unknown inventory and an empty, confirmed inventory are different states.
export function checkEquipment(required: string[], equipped?: readonly string[]) {
  if (!required.length) return "unspecified";
  if (!equipped) return "unknown";
  return required.every((id) => equipped.includes(id)) ? "present" : "missing";
}
