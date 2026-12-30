import type { Catalog, Snapshot } from "./multype-research";

type Review = {
  aliases: { key: string; from: string; to: string; diving?: boolean }[];
  links: {
    module: string;
    sub: string;
    id: string;
    slot: string;
    file: string;
    match: string;
    format?: string;
  }[];
  localization: { id: string; slot: string; namespace: string; key: string }[];
};
type Bonus = { format?: string; values: number[] };
type Rule = Bonus & { key: string; links: string[][] };
type Localized = Record<string, { en: string; ru: string }>;

function numbers(text: string) {
  return Array.from(text.matchAll(/\d+(?:\.\d+)?(?=%)/g), (m) => Number(m[0]));
}

// Only parse a named effect in its own column. Other percentages in the same
// description (HP thresholds, other stats, etc.) must not become the bonus.
function direct(sub: string, text: string, slot: string): Bonus | undefined {
  if (/^(Fire|Ice|Thunder|Phy|Superpower)DefMult$/.test(sub)) {
    const all =
      /increase all resistance by ([\d.]+)%(?: with an extra ([\d.]+)% increased frost resistance)?/i.exec(
        text,
      );
    if (all && slot.startsWith("trait/"))
      return { values: [Number(all[1]) + (sub === "IceDefMult" ? Number(all[2] ?? 0) : 0)] };
    const stacks =
      /increase their resistance by ([\d.]+)% for [\d.]+ seconds, stacking up to (\d+) times/i.exec(
        text,
      );
    if (stacks && slot.startsWith("skill/"))
      return { format: "stacks", values: [Number(stacks[1]), Number(stacks[2])] };
    return;
  }
  const match = (pattern: RegExp, format?: string) => {
    const found = pattern.exec(text);
    if (!found) return;
    const values = numbers(found[1]!);
    const rank = /^\d+pc\/(\d+)$/.exec(slot);
    if (rank && values.length > 1) {
      const value = values[Number(rank[1])];
      return value === undefined ? undefined : { values: [value], format };
    }
    return { values, format };
  };
  switch (sub) {
    case "SatietyRecoverHPMult":
      return match(/spends satiety to restore HP, increase restoration effect by ([\d.]+%)/i);
    case "TreatMult":
      // These descriptions quote HealUpMult and HealedUpMult. TreatMult is
      // a separate coefficient on the same buff, not a third additive bonus.
      if (/healing (?:effects she inflicts on others and receives|(?:capability )?and healing received) by [\d.]+%/i.test(text))
        return { format: "healing", values: [] };
      return;
    case "MountMoveSpeedMult":
      return match(/uses a vehicle, increase speed by ([\d.]+%)/i);
    case "PhyAtkAdded":
      if (
        /base physical ATK is increased to the highest value out of their physical\/flame\/frost\/volt base ATK/i.test(
          text,
        )
      )
        return { format: "highest", values: [] };
      return;
    case "HealUpMult": {
      const additional =
        /healing effect by ([\d.]+)%, plus an additional ([\d.]+)% when healing targets with less than ([\d.]+)% HP/i.exec(
          text,
        );
      if (additional) return { format: "lowHp", values: additional.slice(1).map(Number) };
      const stacked =
        /(?:healing effect of the next use|each guard increases final damage and healing) by ([\d.]+)%, up to ([\d.]+)%/i.exec(
          text,
        );
      if (stacked)
        return {
          format: "stacks",
          values: [Number(stacked[1]), Number(stacked[2]) / Number(stacked[1])],
        };
      return (
        match(
          /(?:increase(?:s)? healing(?: effect| capability and healing received)?|outgoing healing) by ([\d.]+%(?:\/[\d.]+%)*)/i,
        ) ??
        match(
          /healing (?:effects she inflicts on others and receives|and healing received) by ([\d.]+%)/i,
        )
      );
    }
    case "HealedUpMult":
      return (
        match(
          /(?:incoming healing effects|healing effects she inflicts on others and receives|healing received) by ([\d.]+%(?:\/[\d.]+%)*)/i,
        ) ?? match(/higher the healing received, which can be increased by up to ([\d.]+%)/i, "cap")
      );
    case "HealedDownMult":
      if (/unable to receive any healing/i.test(text)) return { format: "minus", values: [100] };
      return;
    case "BreakDefMult":
      return match(
        /\bshatter(?: and damage dealt for all teammates within range| to targets with more than [\d.]+% HP)? by ([\d.]+%(?:\/[\d.]+%)*)/i,
      );
    case "ElementDefMult":
      return match(/\ball resistances by ([\d.]+%)/i);
    case "EnergyConsumeDownMult":
      return match(
        /(?:reduce endurance consumption|endurance consumed [^.\n]+ is reduced) by ([\d.]+%)/i,
        "minus",
      );
    case "DamageAggroScale":
      if (/\btaunts? nearby (?:enemies|targets)/i.test(text))
        return { values: [], format: "taunt" };
      return (
        match(/reduces aggro by ([\d.]+%)/i, "minus") ??
        match(/aggro generated from attacks is increased by ([\d.]+%(?:\/[\d.]+%)*)/i)
      );
    case "FinalDamageBeExtraDownMult": {
      const stacked = /([\d.]+)% damage reduction[^.]*?up to ([\d.]+)%/i.exec(text);
      if (stacked && Number.isInteger(Number(stacked[2]) / Number(stacked[1]))) {
        return {
          format: "stacks",
          values: [Number(stacked[1]), Number(stacked[2]) / Number(stacked[1])],
        };
      }
      return (
        match(
          /damage taken from the aggroed target is (reduced by [\d.]+%\. When Fortitude Resonance is activated, the damage reduction increases to [\d.]+%)/i,
          "fortitude",
        ) ??
        match(
          /(?:reduce (?:all )?damage (?:received|taken)(?: from spiny eels and earthcallers)? by |gain an extra )([\d.]+%)/i,
        )
      );
    }
  }
  if (sub.endsWith("AtkBeExtraDownMult")) {
    const element = {
      Fire: "flame",
      Thunder: "volt",
      Ice: "frost",
      Phy: "physical",
      Superpower: "altered",
    }[sub.replace("AtkBeExtraDownMult", "")];
    if (!element) return;
    return match(
      new RegExp(
        "reduces? (?:" + element + "|all) damage (?:received|taken)(?: by [^\\d.]+)? by ([\\d.]+%)",
        "i",
      ),
      "minus",
    );
  }
}

// Display evidence is not a combat rule. Bind every correction to one owner,
// file, attribute, module and checked excerpt. Never rewrite scan ownership.
export function displayLinks(
  scan: Snapshot,
  en: Catalog,
  review: Review,
  localize: (locale: "en" | "ru", namespace: string, key: string) => string | undefined,
  previous: Localized = {},
) {
  const descriptions = new Map<string, string>();
  const matrixFiles = new Map<string, string>();
  const localized: Localized = {};
  const rules: Rule[] = [];
  for (const hero of en.simulacra) {
    for (const row of hero.advancements)
      descriptions.set(hero.id + "/A" + row.star, row.description);
    for (const row of hero.traits)
      descriptions.set(hero.id + "/trait/" + row.affinity, row.description);
    for (const skill of Object.values(hero.weapon.skills).flat()) {
      descriptions.set(hero.id + "/skill/" + skill.id, skill.desc_display_en || skill.description);
    }
  }
  for (const relic of en.relics) {
    descriptions.set(relic.id + "/initial", relic.description);
    for (const row of relic.stars)
      descriptions.set(relic.id + "/star/" + row.star, row.description);
  }
  for (const matrix of en.matrices)
    for (const effect of matrix.effects) {
      for (const row of effect.stars) {
        const path = matrix.id + "/" + effect.piece_count + "pc/" + row.star;
        descriptions.set(path, row.text);
        matrixFiles.set(path, row.buff_id + ".json");
      }
    }
  for (const { id, slot, namespace, key } of review.localization) {
    const path = id + "/" + slot;
    const get = (lang: "en" | "ru") =>
      localize(lang, namespace, key)?.replace(/<[^>]*>/g, "") || previous[path]?.[lang];
    const english = get("en"),
      russian = get("ru");
    if (!english || !russian) throw Error("Missing localization for " + key);
    descriptions.set(path, english);
    localized[path] = { en: english, ru: russian };
  }

  const checked = new Set<string>();
  for (const { module, sub, file, id, slot, match, format } of review.links) {
    const path = id + "/" + slot;
    const owner = scan.owners[file]?.find((row) => row.id === id && row.kind.endsWith("/gacha"));
    const text = descriptions.get(path);
    if (!owner || !scan.mapping[module]?.[sub]?.includes(file) || !text?.includes(match)) {
      throw Error("Recheck Multype display link " + path + " " + file + " " + sub);
    }
    const values = numbers(match);
    if (format === "sparkAtk") values.push(Number(/(\d+) base flame ATK/.exec(match)?.[1]));
    if (format === "stacks")
      values.push(Number(/stack(?:ing|s) up to (\d+) times/i.exec(text)?.[1]));
    if (values.some((n) => !Number.isFinite(n)) || (format !== "review" && !values.length))
      throw Error("Check values " + file);
    const type =
      owner.kind === "relics/gacha" ? "relic" : slot.startsWith("trait/") ? "trait" : "weapon";
    rules.push({ key: type + "/" + path, links: [[module, sub, file]], format, values });
    checked.add(JSON.stringify([module, sub, file]));
  }
  for (const [module, columns] of Object.entries(scan.mapping))
    for (const [sub, files] of Object.entries(columns)) {
      if (
        ![
          "BreakDefMult",
          "DamageAggroScale",
          "EnergyConsumeDownMult",
          "FinalDamageBeExtraDownMult",
          "HealUpMult",
          "HealedUpMult",
          "HealedDownMult",
          "SatietyRecoverHPMult",
          "TreatMult",
          "MountMoveSpeedMult",
          "PhyAtkAdded",
        ].includes(sub) &&
        !sub.endsWith("DefMult") &&
        !sub.endsWith("BreakDefBeExtraMultUp") &&
        !sub.endsWith("AtkBeExtraDownMult")
      )
        continue;
      for (const file of files) {
        if (
          checked.has(JSON.stringify([module, sub, file])) ||
          /breakfate|balance|_mmo/i.test(file)
        )
          continue;
        const owners = (scan.owners[file] ?? []).filter((o) =>
          ["simulacra/gacha", "relics/gacha", "matrices"].includes(o.kind),
        );
        const sharedPassive =
          sub.endsWith("AtkBeExtraDownMult") &&
          owners.every((o) => o.kind === "relics/gacha" && o.depth === 0);
        if (!sharedPassive && new Set(owners.map((o) => o.kind + ":" + o.id)).size !== 1) continue;
        const ranked = owners.some((o) => matrixFiles.get(o.id + "/" + o.slot) === file);
        for (const { id, slot, kind, depth } of owners) {
          if (ranked && matrixFiles.get(id + "/" + slot) !== file) continue;
          if (
            (depth > 2 &&
              !(["DamageAggroScale", "HealedUpMult"].includes(sub) && slot.startsWith("trait/")) &&
              !/_Client\.json$/.test(file)) ||
            (kind === "simulacra/gacha" && /_matrix/i.test(file))
          )
            continue;
          const path = id + "/" + slot;
          const text = descriptions.get(path);
          if (!text || /\{\d+\}/.test(text)) continue;
          const bonus =
            sub.endsWith("BreakDefBeExtraMultUp") &&
            /immunity to control effects and shatter/i.test(text)
              ? { format: "immunity", values: [] }
              : direct(sub, text, slot);
          if (!bonus) continue;
          const type =
            kind === "matrices"
              ? "matrix"
              : kind === "relics/gacha"
                ? "relic"
                : slot.startsWith("trait/")
                  ? "trait"
                  : "weapon";
          rules.push({ key: type + "/" + path, links: [[module, sub, file]], ...bonus });
        }
      }
    }
  for (const { key, from, to, diving } of review.aliases) {
    if (
      diving &&
      !review.aliases.some(
        (a) =>
          a.diving &&
          a.key.split("/")[1] === key.split("/")[1] &&
          descriptions
            .get(a.key.slice(a.key.indexOf("/") + 1))
            ?.includes("is doubled while diving"),
      )
    )
      throw Error("Check diving bonus " + key);
    if (
      !scan.owners[to]?.some(
        (owner) => owner.kind === "simulacra/gacha" && owner.id === key.split("/")[1],
      )
    ) {
      throw Error("Recheck owner of " + to);
    }
    for (const rule of rules.filter((r) => r.key === key)) {
      for (const [main, sub, file] of [...rule.links]) {
        if (file === from && main && sub && scan.mapping[main]?.[sub]?.includes(to))
          rule.links.push([main, sub, to]);
      }
    }
  }
  return { rules, localized, aliases: review.aliases };
}
