import {
  saveComparison,
  writeWeaponAudit,
  verifyModifierConstraints,
} from "../src/multype-weapon-audit";
import fs from "node:fs";
import path from "node:path";
import { buildMultypeSources, buildSimulacraBuffs, writeRuntimeJson } from "../../../scripts/generators/build-runtime-data.cjs";
import { resolveValueRename } from "../../../packages/game-domain/src/build/multype-renames";
import { research, type Catalog, type Snapshot } from "../src/multype-research";
import { displayLinks } from "../src/multype-display";
import { analyze, supplement } from "../src/multype-analysis";
import { conditionIndex, elementEvidence } from "../src/multype-conditions";
import { calculatorCatalog, matchesBuffAttribute } from "../src/multype-calculator";
import { contentCatalog } from "../src/multype-content";
import {
  addSynesthesia,
  synesthesiaDescriptions,
  synesthesiaLinks,
} from "../src/multype-synesthesia";

const read = (file: string) => JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
// Only use a uniform target stat and unconditional crit-rate drops available
// before the final floor. The season catalog also contains old and MMO buffs.
function critPresets(root: string) {
  const load = (file: string) => {
    const source = path.join(root, "en", file + ".json");
    return fs.existsSync(source) ? read(source) : undefined;
  };
  const percent = (values: number[]) =>
    values.length && values.every(v => Number.isFinite(v) && v === values[0])
      ? Number((values[0]! * 100).toFixed(4)) : undefined;
  const catalog = load("oow");
  const season = catalog?.currentSeason;
  type Floor = { floor: number; enemies: { stats: { FinalCritDef: number } }[]; dropBuffs: string[] };
  const floors: Floor[] = season
    ? load("oow/seasons/s" + String(season.season).padStart(2, "0"))?.floors ?? [] : [];
  const last = floors.find(f => f.floor === season.maxFloor);
  const resistance = percent(last?.enemies.map(e => e.stats?.FinalCritDef) ?? []);
  const bonus = Math.max(0, ...floors.filter(f => f.floor < season.maxFloor)
    .flatMap(f => f.dropBuffs).map(id => {
      const description = catalog.buffs?.[id]?.desc ?? "";
      const match = /^Crit rate increased by (\d+(?:\.\d+)?)%\.?$/i.exec(description.trim());
      return match ? Number(match[1]) : 0;
    }));
  type Raid = { index: number; bosses: { stats: { fields: { FinalCritDef: number } }[] }[] };
  const raids: Raid[] = load("team-raids")?.raids ?? [];
  const raid = raids.sort((a, b) => b.index - a.index)[0];
  const raidResistance = percent(raid?.bosses.flatMap(b => b.stats?.map(s => s.fields?.FinalCritDef) ?? []) ?? []);
  return {
    oow: last && resistance !== undefined ? { floor: last.floor, resistance, bonus } : undefined,
    raid: raidResistance !== undefined ? { resistance: raidResistance } : undefined,
  };
}
const dataRoot =
  process.argv[2] === "--web" && process.argv[5] ? process.argv[5] : "apps/web/public/game-data";
const catalog = (locale: string, mode = "gacha"): Catalog => {
  const base = path.join(dataRoot, locale) + "/";
  return {
    simulacra: read(base + "simulacra.json")[mode],
    matrices: mode === "gacha" ? read(base + "matrices.json").items : [],
    relics: read(base + "relics.json")[mode],
  };
};
const curated = "scripts/game-processors/curated/datamine/multype/data/";
const snapshot: Snapshot = read("apps/web/src/features/datamine/multype/generated/snapshot.json");
const labels = read(curated + "renames.base.json");
const en = catalog("en"),
  ru = catalog("ru");
const data = research(en, ru, snapshot, labels);
const mmo = research(catalog("en", "mmo"), catalog("ru", "mmo"), snapshot, labels, "mmo");
const extra = supplement(snapshot, labels, (name, locale = "en") =>
  read(path.join(dataRoot, locale, name + ".json")),
);
const notes = read(curated + "stack-review.json");
if (notes.version !== data.scan.gameVersion)
  console.warn(
    "Revalidating reviewed evidence from",
    notes.version,
    "against",
    data.scan.gameVersion,
  );
// Reviewed effects with a scanned file but no direct path to the advancement.
// Info-only bindings never create combat rules or change graph depth.
const weaponLinks = notes.weaponLinks.map(
  ({
    id,
    slot,
    match,
    file,
    label,
    module,
    attributes,
    hintStat,
    sourceSlot,
  }: {
    id: string;
    slot: string;
    match: string;
    file: string;
    label?: string;
    module: string;
    attributes: string[];
    hintStat?: "final" | "ignore" | "incomingDamage";
    sourceSlot?: string;
  }) => {
    const kind = "simulacra/gacha";
    const stage = data.slots.find((s) => s.key === "weapon/" + id + "/" + slot);
    const character = Object.values(snapshot.owners)
      .flat()
      .find((o) => o.kind === kind && o.id === id);
    const owners = (snapshot.owners[file] ?? []).filter(o => o.kind === kind);
    const values = match.match(/\d+(?:\.\d+)?(?=%)/g);
    if (
      !character?.name ||
      !stage ||
      !stage.text.includes(match) ||
      (!hintStat && (!label || labels.valueRenames[file] !== label)) ||
      !attributes.length ||
      attributes.some((attr) => !snapshot.mapping[module]?.[attr]?.includes(file)) ||
      (sourceSlot ? !owners.some(o => o.id === id && o.slot === sourceSlot) : owners.length > 0)
    )
      throw Error("Review weapon link " + file);
    const owner = { kind, id, slot, name: character.name, ru: character.ru };
    if (hintStat) {
      if (values?.length !== 1 || attributes.some(attribute => hintStat === "incomingDamage"
        ? attribute !== "FinalDamageBeExtraDownMult" : !matchesBuffAttribute(hintStat, attribute))) {
        throw Error("Review percentage or column for " + file);
      }
      return { file, module, attributes, owner, hint: { stat: hintStat, pct: Number(values[0]) } };
    }
    for (const attribute of attributes)
      stage.links.push({
        module,
        attribute,
        file,
        reviewed: true,
        category: labels.mainRenames[module],
        note: label,
      });
    return {
      file,
      module,
      attributes,
      owner,
    };
  },
);
const review = notes.cases;
// Some files are connected to the ability that applies a buff instead of
// the advancement that unlocks it. Keep these reviewed joins out of the scan.
for (const row of review) {
  if (!row.reviewedFile && !row.rename) continue;
  const stages = row.calc?.allRanks
    ? data.slots.filter((s) => s.key.startsWith(row.key.slice(0, -1)))
    : data.slots.filter((s) => s.key === row.key);
  if (!stages.length) throw Error("Missing reviewed stage " + row.key);
  for (const stage of stages) {
    const file = (row.reviewedFile ?? row.rename.file).replace(
      "{rank}",
      String(Number(stage.slot.split("/").at(-1)) + 1),
    );
    if (row.reviewedFile) {
      const module = row.reviewedModule ?? "NoModule";
      const attributes = Object.entries(snapshot.mapping[module] ?? {}).filter(
        ([a, files]) =>
          files.includes(file) && matchesBuffAttribute(row.calc.stat, a, row.calc.elements),
      );
      if (!attributes.length) throw Error("Review attribute file " + file);
      for (const [attribute] of attributes) {
        if (
          !stage.links.some(
            (l) => l.file === file && l.attribute === attribute && l.module === module,
          )
        )
          stage.links.push({ file, attribute, module, reviewed: true });
      }
      continue;
    }
    const module = row.rename.module;
    const attrs = Object.entries(snapshot.mapping[module] ?? {}).filter(
      ([attribute, files]) =>
        files.includes(file) &&
        resolveValueRename(labels, module, attribute, file).rename === row.rename.label,
    );
    if (!attrs.length) throw Error("Stale Multype rename " + file);
    for (const [attribute] of attrs) {
      if (
        !stage.links.some(
          (l) => l.file === file && l.attribute === attribute && l.module === module,
        )
      )
        stage.links.push({ file, attribute, module, reviewed: true, note: row.rename.label });
    }
  }
}
for (const row of review) {
  const owner = data.items.find((i) => row.key.startsWith(i.key + "/"));
  if (!owner) throw Error("Missing source " + row.key);
  if (notes.exclude.nonGlobal.includes(owner.key)) row.excluded = "nonGlobal";
}
for (const row of review) {
  const slot = data.slots.find((s) => s.key === row.key);
  if (!slot?.text.includes(row.match) || (row.file && !slot.links.some((l) => l.file === row.file)))
    throw Error("Stale evidence " + row.key + " / " + row.match);
  for (const [id, value] of Object.entries(row.parameters ?? {})) {
    if (slot.parameters?.[id] !== value) throw Error("Stale parameter " + row.key + "/" + id);
  }
  for (const dependency of row.evidence ?? []) {
    if (
      !data.slots.some(
        (source) => source.key === dependency.key && source.text.includes(dependency.match),
      )
    )
      throw Error("Stale supporting evidence " + dependency.key + " for " + row.key);
  }
  const capKey =
    row.stat === "Игнор RES"
      ? "personalIgnorePerElement"
      : row.stat === "Снижение RES"
        ? "enemyResistanceReduction"
        : null;
  if (capKey && typeof row.pct === "number") {
    row.capKey = capKey;
    if (row.status !== "conflict") row.cappedAlonePct = Math.min(notes.caps[capKey], row.pct);
  }
}
const equipment = conditionIndex(data, read(curated + "equipment-conditions.json"), notes.exclude);
if (process.argv[2] === "--web") {
  const file = "apps/web/public/game-data/multiplier.json";
  const stages = "apps/web/src/features/simulacra/generated/synesthesia.json";
  const root = process.argv[3] || undefined;
  const namespace = "WeaponSensualityDes_Overseas";
  const paths = {
    en: "Hotta/Content/Localization/Game/en/Game.json",
    ru: "Hotta/Content/Localization/Game/ru/Game.json",
  };
  const game = root ? { en: read(path.join(root, paths.en)), ru: read(path.join(root, paths.ru)) } : undefined;
  const loc = (locale: keyof typeof paths) => game?.[locale][namespace];
  const displayFile = "apps/web/src/features/datamine/multype/generated/display-links.json";
  const display = displayLinks(snapshot, en, read(curated + "display-links.json"),
    (lang, ns, key) => game?.[lang][ns]?.[key], !root && fs.existsSync(displayFile) ? read(displayFile).localized : {});
  const descriptions = root
    ? synesthesiaDescriptions(data.items, loc("en"), loc("ru"), notes.synesthesia)
    : read(stages);
  if (Object.keys(descriptions).sort().join() !== [...notes.synesthesia].sort().join())
    throw Error("Refresh Global Synesthesia descriptions");
  if (process.argv[6]) verifyModifierConstraints(process.argv[6], notes.cases, root);
  const db = calculatorCatalog(data, notes, equipment, snapshot, en, ru);
  db.critPresets = critPresets(dataRoot);
  // A full site export may include Build in its staging tree. Catalog-only exports
  // use the separately generated Build catalog and validate all choices below.
  const stagedBuild = path.join(dataRoot, "build-page.json");
  const build = read(
    fs.existsSync(stagedBuild) ? stagedBuild : "apps/web/public/game-data/build-page.json",
  );
  db.content = contentCatalog(dataRoot, root, snapshot, read(curated + "content-effects.json"), build.weapons);
  const options = build.weapons as {
    id: string;
    resonances?: { id: string; element: string; attackPercent?: number }[];
    selectableSkills?: { id: string }[];
    selectableElements?: { id: string; elements: string[] }[];
    elementFromResonance?: boolean;
    selectableModes?: { id: string }[];
  }[];
  // Build resolves the active resonance. Only identify the corresponding ATK column here.
  db.resonanceLinks = {};
  for (const weapon of options) {
    if (weapon.id.endsWith("-mmo")) continue;
    for (const { id, element, attackPercent } of weapon.resonances ?? []) {
      if (!attackPercent || db.resonanceLinks[id]) continue;
      const file = id + ".json";
      for (const [module, attributes] of Object.entries(snapshot.mapping))
        for (const [attr, files] of Object.entries(attributes))
          if (matchesBuffAttribute("atk", attr, [element]) && files.includes(file))
            (db.resonanceLinks[id] ??= []).push([module, attr, file]);
    }
  }
  const roleModule = "ModuleExtraType_ProfessionPassive";
  const roleAttr = "FinalDamageExtraUpMult";
  for (const { id, file, label, match } of notes.roleResonances) {
    const info = build.roleResonances.items.find(
      (role: { id: string }) => role.id === id,
    )?.description;
    if (
      !info?.en.includes(match) ||
      !info.ru ||
      !snapshot.mapping[roleModule]?.[roleAttr]?.includes(file) ||
      resolveValueRename(labels, roleModule, roleAttr, file).rename !== label
    )
      throw Error("Review class resonance " + id);
    // Only read the final-damage clauses, not healing, shatter or reduction.
    const base = /Increase final damage(?: and damage reduction)? by ([\d.]+)%/i.exec(match);
    const party = /in team play(?:, gain an additional| is further increased by) ([\d.]+)%/i.exec(
      match,
    );
    if (!base || !party) throw Error("Review role description " + id);
    const source = "role/" + id;
    db.rules[source] = [
      {
        key: source,
        group: source,
        stat: "final",
        pct: Number(base[1]),
        partyPct: Number(base[1]) + Number(party[1]),
        en: info.en,
        ru: info.ru,
        reviewNote: {
          ru: "Бонус роли для обычного режима. В группе к базовому значению прибавляется командный бонус.",
          en: "Standard role bonus. Team play adds the party bonus to the solo value.",
        },
        links: [[roleModule, roleAttr, file]],
      },
    ];
  }
  const missing = en.simulacra.filter(
    (w) => !options.some((o) => o.id === w.id) || !ru.simulacra.some((t) => t.id === w.id),
  );
  if (missing.length)
    throw Error("Refresh Build and localized catalogs: " + missing.map((w) => w.id).join(", "));
  for (const entry of review) {
    if (!entry.calc?.selection && !entry.calc?.weaponForm) continue;
    const owner = options.find((w) => w.id === entry.key.split("/")[1]);
    if (entry.calc.weaponForm) {
      const forms = owner?.elementFromResonance
        ? options.flatMap((w) => w.selectableElements ?? [])
        : owner?.selectableElements;
      if (!forms?.some((form) => form.elements.join("/") === entry.calc.weaponForm.join("/")))
        throw Error("Unknown weapon form " + entry.key);
    }
    if (!entry.calc.selection) continue;
    if (
      ![...(owner?.selectableSkills ?? []), ...(owner?.selectableModes ?? [])].some(
        (s) => s.id === entry.calc.selection,
      )
    )
      throw Error("Unknown weapon selection " + entry.key);
  }
  for (const [id, pair] of Object.entries(notes.presetSkills as Record<string, string[]>)) {
    const skills = options.find((w) => w.id === id)?.selectableSkills;
    if (
      pair.length !== 2 ||
      new Set(pair).size !== 2 ||
      pair.some((s) => !skills?.some((choice) => choice.id === s))
    )
      throw Error("Check preset " + id);
  }
  for (const [id, mode] of Object.entries(notes.presetModes)) {
    if (!options.find((w) => w.id === id)?.selectableModes?.some((choice) => choice.id === mode))
      throw Error("Check preset mode " + id);
  }
  const defaultsFile = "apps/web/src/features/comp/generated/preset-choices.json";
  fs.mkdirSync(path.dirname(defaultsFile), { recursive: true });
  fs.writeFileSync(
    defaultsFile,
    JSON.stringify(
      {
        weaponMark: {
          name: build.weaponMark.name,
          icon: build.weaponMark.icon,
          simulacrumId: build.weaponMark.simulacrumId,
          allMarksMinAdvancement: build.weaponMark.rules.allMarksMinAdvancement,
        },
        skills: notes.presetSkills,
        modes: notes.presetModes,
        forms: Object.fromEntries(
          options
            .filter((w) => w.selectableElements?.length)
            .map((w) => [w.id, w.selectableElements!.map((e) => e.id)]),
        ),
        links: Object.entries(db.rules).flatMap(([source, rules]) =>
          rules.flatMap((rule) =>
            rule.recipientRoles
              ? [
                  {
                    weapon: source.split("/")[1],
                    roles: [rule.role].flat(),
                    targets: rule.recipientRoles,
                  },
                ]
              : [],
          ),
        ),
      },
      null,
      2,
    ) + "\n",
  );
  const links = synesthesiaLinks(descriptions, snapshot, notes.synesthesiaLinks);
  addSynesthesia(db, descriptions, links);
  const audit = writeWeaponAudit(
    data,
    db,
    process.argv[4] ?? "ignore/multiplier-preview",
    snapshot,
    labels,
    build,
    read(curated + "coverage-review.json"),
  );
  if (root) {
    fs.mkdirSync(path.dirname(stages), { recursive: true });
    fs.writeFileSync(stages, JSON.stringify(descriptions, null, 2) + "\n");
  }
  fs.writeFileSync(
    path.join(path.dirname(stages), "synesthesia-sources.json"),
    JSON.stringify({ namespace, paths, links: [...links, ...weaponLinks] }, null, 2) + "\n",
  );
  fs.writeFileSync(file, JSON.stringify(db) + "\n");
  writeRuntimeJson(path.join(path.dirname(file), "runtime/multiplier.json"), db);
  const verified = notes.cases.flatMap((entry: {
    key: string; pct: number; calc?: {bossOnly?: boolean};
    modifier?: {row?: string; attributes: string[]; seconds?: number; requirement?: string};
  }) => entry.modifier?.row && (entry.modifier.seconds || (entry.calc?.bossOnly && entry.modifier.requirement))
    ? [{key: entry.key, pct: entry.pct, attributes: entry.modifier.attributes}] : []);
  writeRuntimeJson(displayFile, {...display,verified});
  buildSimulacraBuffs(path.dirname(file), db, build);
  buildMultypeSources(path.dirname(file));
  saveComparison(
    "ignore/multype/calculator-index.json",
    audit,
    data,
    db,
    process.argv[6],
    snapshot,
    root,
  );
  console.log(file);
  process.exit(0);
}
const dest = process.argv[2] ?? "ignore/multype-research/research.json";
fs.mkdirSync(path.dirname(dest), { recursive: true });
const analysis = analyze(data.slots, snapshot.mapping);

fs.writeFileSync(
  dest,
  JSON.stringify({
    ...data,
    caps: notes.caps,
    attack: notes.attack,
    equipment,
    elementEvidence: elementEvidence(data, notes.fusion),
    review,
    analysis,
    mmo: { ...mmo, analysis: analyze(mmo.slots, snapshot.mapping) },
    extra,
    mapping: snapshot.mapping,
  }) + "\n",
);
console.log(
  dest,
  data.items.length,
  "items",
  data.slots.length,
  "slots",
  data.slots.flatMap((s) => s.links).length,
  "links",
  review.length,
  "reviewed cases",
);
