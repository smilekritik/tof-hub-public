import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { it } from "node:test";
import path from "node:path";
import fs from "node:fs";
import { calculatorCatalog } from "../multype-calculator";
import { research, type Catalog } from "../multype-research";
import {
  auditEquipment,
  auditRenames,
  auditWeapons,
  auditValues,
  compareEffects,
  saveModifierComparison,
  verifyModifierConstraints,
} from "../multype-weapon-audit";
import { discoverSynesthesia } from "../synesthesia-discovery";

it("carries a new weapon and a gated buff from scan evidence into the calculator, rejecting ambiguous files", () => {
  const text =
    "While Benediction Resonance is active, targets hit by Wave gain Courage, receiving 18% All Element Damage boost for 7s (Unstackable).";
  const catalog: Catalog = {
    matrices: [],
    relics: [],
    simulacra: [
      {
        id: "sample",
        weapon_name: "Demo",
        name: "Test",
        role: "Benediction",
        weapon_id: "sample",
        element: "Frost",
        traits: [],
        advancements: [{ star: 3, description: text }],
        weapon: { skills: {} },
      },
    ],
  };
  const scan = { gameVersion: "next", generatedAt: "" };
  const attrs = ["Ice", "Fire", "Thunder", "Phy", "Superpower"].map(
    (prefix) => prefix + "AtkExtraUpMult",
  );
  const file = "wave.json";
  const snapshot = {
    scan,
    mapping: { ModuleExtraType_WeaponPassive: Object.fromEntries(attrs.map((a) => [a, [file]])) },
    owners: { [file]: [{ kind: "simulacra/gacha", id: "sample", slot: "A3", depth: 1 }] },
  };
  const data = research(catalog, catalog, snapshot, {
    valueRenames: {},
    mainRenames: {},
    subRenames: {},
  });
  const run = () =>
    calculatorCatalog(
      data,
      {
        caps: { personalIgnorePerElement: 50, enemyResistanceReduction: 30 },
        fusion: { pairs: [], reactions: {} },
        cases: [],
        exclude: { nonGlobal: [], locationOnly: [], utility: [] },
      },
      [],
      snapshot,
      catalog,
      catalog,
    );
  const db = run();
  const buff = db.rules["weapon/sample"]?.[0];
  assert.ok(buff);
  assert.deepEqual(
    [buff.from, buff.team, buff.role, buff.event, buff.pct, buff.links?.length],
    [3, true, "healer", true, 18, 5],
  );
  assert.equal(auditWeapons(data, db).summary.length, 2);
  const slot = data.slots.find((s) => s.slot === "A3")!;
  // A matched percentage must not cover another bonus in the same sentence.
  const quote =
    "Increase final damage by 18% and increase frost damage by 18% for 7 seconds. Increases discharge damage to 18000%. Ignores 25% of the target's resistances. Increases frost resistance by 25%.";
  const mixed = { ...data, slots: [{ ...slot, text: quote }] };
  const values = auditValues(
    mixed,
    {
      ...db,
      rules: { "weapon/sample": [{ ...buff, stat: "final", en: quote, team: false }] },
    },
    { matrices: [], weapons: [] },
  );
  assert.deepEqual(
    values.slice(1).map((row) => row.slice(3, 6)),
    [
      [18, "final", "Кандидат"],
      [18, "elemental", "Без совпадения"],
      [18000, "Коэффициент", "Коэффициент"],
      [25, "ignore", "Без совпадения"],
      [25, "Вне общего урона", "Вне общего урона"],
    ],
  );
  const rates =
    "Deal damage equal to 133% of the sum of all elemental resistances + 4.9% of Crit. Ignores 15% of the target's Crit Resistance. Reduce crit resistance by 2%.";
  assert.deepEqual(
    auditValues({ ...data, slots: [{ ...slot, text: rates }] }, db, { matrices: [], weapons: [] })
      .slice(1)
      .map((row) => row[4]),
    ["Коэффициент", "Коэффициент", "critIgnore", "critShred"],
  );
  slot.links.push({ ...slot.links[0]!, file: "other.json" });
  const rejected = run();
  assert.ok(!rejected.rules["weapon/sample"]);
  const emptyBuild = { matrices: [], weapons: [] };
  const gap = auditEquipment(data, rejected, emptyBuild, []);
  assert.equal(
    gap.catalog.find((r) => r[0] === "weapon/sample")?.[9],
    "Новый источник без правила",
  );
  assert.ok(gap.effects.some((r) => r[1] === "weapon/sample/A3" && r[3] === text));
  assert.equal(
    auditEquipment(data, db, emptyBuild, []).catalog.find((r) => r[0] === "weapon/sample")?.[9],
    "Есть правило",
  );
  assert.ok(
    auditWeapons(data, rejected).detail.some((row) => row[4] === "Проверить" && row[5] === text),
  );
});
it("flags changed raw magnitudes and stack caps even when a rule and its tooltip stay the same", (t) => {
  fs.mkdirSync(path.resolve("ignore/multiplier-preview"), { recursive: true });
  const dir = fs.mkdtempSync(path.resolve("ignore/multiplier-preview/raw-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const database = path.join(dir, "test.sqlite");
  const sql = new DatabaseSync(database);
  try {
    sql.exec(`
      CREATE TABLE metadata(version);
      INSERT INTO metadata VALUES ('test');
      CREATE TABLE package_names(asset,name);
      INSERT INTO package_names VALUES ('A/Buff','Buff'),('B/Buff','Buff');
      CREATE TABLE modifiers(asset,pointer,module,attribute,operation,raw);
      INSERT INTO modifiers VALUES
        ('A/Buff','/Modifiers/0','Group','Bonus','Additive','{"ModifierMagnitude":{"ScalableFloatMagnitude":{"Value":0.12}}}'),
        ('B/Buff','/Modifiers/0','Group','Bonus','Additive','{"GameplayModifierInfo":{"ModifierMagnitude":{"MagnitudeCalculationType":"CustomCalculationClass"}}}');
      CREATE TABLE effect_policies(asset,pointer,raw);
      INSERT INTO effect_policies VALUES ('B/Buff','/Modifiers/0','{"StackLimitCount":1}');
    `);
    const snapshot = {
      scan: { gameVersion: "test", generatedAt: "" },
      mapping: { Group: { Bonus: ["A/Buff.json", "B/Buff.json"] } },
      owners: {},
    };
    const run = () =>
      saveModifierComparison(path.join(dir, "index.json"), dir, database, snapshot, {
        version: "test",
        rules: {},
        fusion: [],
        excluded: [],
        caps: { personalIgnorePerElement: 50, enemyResistanceReduction: 30 },
      });
    assert.equal(run().changed, null);
    assert.equal(run().changed, 0);
    sql.exec(`UPDATE modifiers SET raw=replace(raw,'0.12','0.18') WHERE asset='A/Buff'`);
    assert.equal(run().changed, 1);
    const changes = () => fs.readFileSync(path.join(dir, "modifier-changes.csv"), "utf8");
    assert.match(changes(), /A\/Buff.json#\/Modifiers\/0.*0\.18/);
    assert.doesNotMatch(changes(), /B\/Buff/);
    sql.exec(`UPDATE effect_policies SET raw='{"StackLimitCount":2}'`);
    assert.equal(run().changed, 1);
    assert.match(changes(), /B\/Buff.json#\/Modifiers\/0.*CustomCalculationClass.*StackLimitCount/);
    const checks = [
      {
        key: "weapon/example/A3",
        rename: { module: "Group", file: "A/Buff.json" },
        modifier: {
          attributes: ["Bonus"],
          requirement: "OnlyBoss",
          table: "TestFigure",
          row: "Bonus",
          scale: 1,
        },
      },
    ];
    const block = {
      ApplicationRequirement: { ObjectPath: "Game/Condition/OnlyBoss.1" },
      GameplayModifierInfo: {
        ModifierMagnitude: {
          MagnitudeCalculationType: "EGameplayEffectMagnitudeCalculation::ScalableFloat",
          ScalableFloatMagnitude: {
            Value: 1,
            Curve: { CurveTable: { ObjectPath: "Game/Data/TestFigure.0" }, RowName: "Bonus" },
          },
        },
      },
    };
    const update = sql.prepare("UPDATE modifiers SET raw=? WHERE asset='A/Buff'");
    update.run(JSON.stringify(block));
    verifyModifierConstraints(database, checks);
    const rawDir = path.join(dir, "Hotta/Content/Resources/CoreBlueprints/DataTable/EffectFigure");
    fs.mkdirSync(rawDir, { recursive: true });
    const value = (n: number) =>
      fs.writeFileSync(
        path.join(rawDir, "TestFigure.json"),
        JSON.stringify([{ Rows: { Bonus: { Keys: [{ Value: n }] } } }]),
      );
    const source = JSON.stringify(block).replace(
      "Game/Data/TestFigure.0",
      "Hotta/Content/Resources/CoreBlueprints/DataTable/EffectFigure/TestFigure.0",
    );
    update.run(source);
    const checked = [{ ...checks[0]!, pct: 12 }];
    value(0.12);
    verifyModifierConstraints(database, checked, dir);
    value(0.18);
    assert.throws(() => verifyModifierConstraints(database, checked, dir), /requirement or curve/);
    update.run(JSON.stringify(block).replace("OnlyBoss", "OnlyPlayer"));
    assert.throws(() => verifyModifierConstraints(database, checks), /requirement or curve/);
    update.run(JSON.stringify(block).replace("TestFigure", "AnotherTable"));
    assert.throws(() => verifyModifierConstraints(database, checks), /requirement or curve/);
    sql.exec("DELETE FROM modifiers WHERE asset='A/Buff'");
    snapshot.mapping.Group.Bonus = ["Buff.json"];
    assert.equal(run().changed, 1);
    assert.match(changes(), /Удалено.*A\/Buff/);
    // Same modifier and tooltip, changed referenced curve or enclosing condition.
    sql.exec(
      "DELETE FROM effect_policies; DELETE FROM package_names; INSERT INTO package_names VALUES ('Hotta/Content/Buff','Buff')",
    );
    sql
      .prepare(
        "UPDATE modifiers SET asset='Hotta/Content/Buff',pointer='/0/Properties/CustomApplicationRequirement/0/GameplayModifierInfos/0',raw=?",
      )
      .run(source);
    const requirement = (name: string) =>
      fs.writeFileSync(
        path.join(dir, "Hotta/Content/Buff.json"),
        JSON.stringify([
          {
            Properties: {
              CustomApplicationRequirement: [
                {
                  ApplicationRequirement: { ObjectPath: name },
                  GameplayModifierInfos: [JSON.parse(source)],
                },
              ],
            },
          },
        ]),
      );
    const scanRaw = () =>
      saveModifierComparison(
        path.join(dir, "full.json"),
        dir,
        database,
        snapshot,
        {
          version: "test",
          rules: {},
          fusion: [],
          excluded: [],
          caps: { personalIgnorePerElement: 50, enemyResistanceReduction: 30 },
        },
        dir,
      );
    requirement("Hotta/Content/OnlyBoss.1");
    assert.equal(scanRaw().changed, null);
    assert.equal(scanRaw().changed, 0);
    value(0.2);
    assert.equal(scanRaw().changed, 1);
    const alternate = path.join(
      dir,
      "Hotta/Content/ResourcesOverSea/CoreBlueprints/DataTable/EffectFigure_Oversea",
    );
    fs.mkdirSync(alternate, { recursive: true });
    fs.writeFileSync(
      path.join(alternate, "TestFigure_OverSea.json"),
      JSON.stringify([{ Rows: { Bonus: { Keys: [{ Value: 0.3 }] } } }]),
    );
    assert.equal(scanRaw().changed, 1);
    assert.match(changes(), /TestFigure_OverSea.json#Bonus.*0.3/);
    assert.equal(scanRaw().changed, 0);
    requirement("Hotta/Content/OnlyPlayer.1");
    assert.equal(scanRaw().changed, 1);
    assert.equal(scanRaw().changed, 0);
    // Curve row values can change independently of a custom calculation class and its buff.
    const custom = {
      ModifierMagnitude: {
        MagnitudeCalculationType: "CustomCalculationClass",
        CustomMagnitude: { CalculationClassMagnitude: { ObjectPath: "Hotta/Content/Cal.1" } },
      },
    };
    sql.prepare("UPDATE modifiers SET raw=?").run(JSON.stringify(custom));
    fs.writeFileSync(
      path.join(dir, "Hotta/Content/Cal.json"),
      JSON.stringify([
        {
          Properties: {
            CurveID: "Test",
            CurveRowName_NormalServer: "Bonus",
            CurveRowName_OtherServer: "Other",
          },
        },
      ]),
    );
    const curveFile = path.join(alternate, "TestEffectFigure_Oversea.json");
    const curveValue = (value: number) =>
      fs.writeFileSync(
        curveFile,
        JSON.stringify([{ Rows: { Bonus: { Keys: [{ Value: value }] } } }]),
      );
    curveValue(0.25);
    assert.equal(scanRaw().changed, 1);
    assert.equal(scanRaw().changed, 0);
    curveValue(0.35);
    assert.equal(scanRaw().changed, 1);
    assert.match(changes(), /TestEffectFigure_Oversea.*0.35/);
  } finally {
    sql.close();
  }
});
it("reads the healer ally crit clause next to an unrelated personal passive on a new weapon", () => {
  const catalog: Catalog = {
    matrices: [],
    relics: [],
    simulacra: [
      {
        id: "sample",
        weapon_name: "Demo",
        name: "Test",
        role: "Benediction",
        weapon_id: "sample",
        element: "Frost",
        traits: [],
        weapon: { skills: {} },
        advancements: [
          {
            star: 5,
            description:
              "Increases Final DMG by 9%. Grants 16% Crit Rate to nearby allies when Benediction Resonance is active. Unstackable.",
          },
        ],
      },
    ],
  };
  const owner = { kind: "simulacra/gacha", id: "sample", slot: "A5", depth: 1 };
  const snapshot = {
    scan: { gameVersion: "next", generatedAt: "" },
    owners: { "personal.json": [owner], "share.json": [owner], "ambiguous.json": [owner] },
    mapping: {
      ModuleExtraType_WeaponPassive: { FinalDamageExtraUpMult: ["personal.json"] },
      NoModule: { FinalCrit: ["share.json"] },
    },
  };
  const run = () =>
    calculatorCatalog(
      research(catalog, catalog, snapshot, { valueRenames: {}, mainRenames: {}, subRenames: {} }),
      {
        caps: { personalIgnorePerElement: 50, enemyResistanceReduction: 30 },
        fusion: { pairs: [], reactions: {} },
        cases: [],
        exclude: { nonGlobal: [], locationOnly: [], utility: [] },
      },
      [],
      snapshot,
      catalog,
      catalog,
    ).rules["weapon/sample"]!;
  const rows = run();
  assert.equal(rows.length, 2);
  const crit = rows.find((r) => r.stat === "critRate")!;
  assert.deepEqual(
    [crit.pct, crit.from, crit.role, crit.team, crit.othersOnly],
    [16, 5, "healer", true, true],
  );
  assert.deepEqual(crit.links, [["NoModule", "FinalCrit", "share.json"]]);
  assert.equal(rows.find((r) => r.stat === "final")?.team, undefined);
  snapshot.mapping.NoModule.FinalCrit.push("ambiguous.json");
  assert.deepEqual(
    run().map((r) => r.stat),
    ["final"],
  );
});
it("extracts named weapon traits only for matching weapons with a unique source column", () => {
  const catalog: Catalog = {
    matrices: [],
    relics: [],
    simulacra: [
      {
        id: "sample",
        weapon_name: "Demo",
        name: "Character",
        weapon_id: "W",
        role: "DPS",
        element: "Flame",
        traits: [
          {
            affinity: 4000,
            name: "Spark",
            description: "Increase final damage by 8%.\nIncrease Demo's flame damage by 11%.",
          },
        ],
        advancements: [],
        weapon: { skills: {} },
      },
    ],
  };
  const file: string = "Buff.json";
  const snapshot = {
    scan: { gameVersion: "next", generatedAt: "" },
    mapping: { ModuleExtraType_Pet: { FireAtkExtraUpMult: [file] } },
    owners: { [file]: [{ kind: "simulacra/gacha", id: "sample", slot: "trait/4000", depth: 1 }] },
  };
  const run = () => {
    const data = research(catalog, catalog, snapshot, {
      mainRenames: {},
      subRenames: {},
      valueRenames: {},
    });
    return calculatorCatalog(
      data,
      {
        caps: { personalIgnorePerElement: 50, enemyResistanceReduction: 30 },
        fusion: { pairs: [], reactions: {} },
        cases: [],
        exclude: { nonGlobal: [], locationOnly: [], utility: [] },
      },
      [],
      snapshot,
      catalog,
      catalog,
    ).rules["trait/sample/trait/4000"]?.filter((r) => r.position);
  };
  assert.deepEqual(
    run()?.map((r) => [r.position, r.stat, r.pct, r.requires, r.elements]),
    [["main", "elemental", 11, ["sample"], ["Flame"]]],
  );
  catalog.simulacra[0]!.weapon_name = "Other";
  assert.deepEqual(run(), []);
  catalog.simulacra[0]!.weapon_name = "Demo";
  snapshot.mapping.ModuleExtraType_Pet.FireAtkExtraUpMult.push("Other.json");
  snapshot.owners["Other.json"] = snapshot.owners[file]!;
  assert.deepEqual(run(), []);
});
it("reads both wound columns for a new carrier from the charge passive and checks its evidence", () => {
  const passive = {
    id: "sample_charge",
    name: "Grievous",
    description:
      "The next hit makes enemies grievous for 7 seconds, increasing their damage received by 13% and dealing 100% of ATK. When in team play, physical damage dealt to grievous targets is increased by an additional 16%.",
  };
  const catalog: Catalog = {
    matrices: [],
    relics: [],
    simulacra: [
      {
        id: "sample",
        name: "Test",
        weapon_name: "Bow",
        weapon_id: "bow",
        role: "DPS",
        element: "Physical",
        traits: [],
        advancements: [],
        weapon: { skills: { passives: [passive] } },
      },
    ],
  };
  const general = "FinalDamageBeExtraUpMult",
    specific = "PhyAtkBeExtraUpMult",
    file = "charge.json";
  const snapshot = {
    scan: { gameVersion: "next", generatedAt: "" },
    owners: {},
    mapping: { NoModule: { [general]: [file], [specific]: [file] } },
  };
  const run = () =>
    calculatorCatalog(
      research(catalog, catalog, snapshot, { valueRenames: {}, mainRenames: {}, subRenames: {} }),
      {
        caps: { personalIgnorePerElement: 50, enemyResistanceReduction: 30 },
        fusion: {
          pairs: [],
          reactions: {},
          wound: { id: passive.id, file, element: "Physical", general, specific },
        },
        cases: [],
        exclude: { nonGlobal: [], locationOnly: [], utility: [] },
      },
      [],
      snapshot,
      catalog,
      catalog,
    );
  const rows = run().rules["weapon/sample"]!;
  assert.deepEqual(
    rows.map((r) => [r.pct, r.elements, r.links?.[0]?.[1]]),
    [
      [13, undefined, general],
      [16, ["Physical"], specific],
    ],
  );
  passive.description = passive.description.split("When in team")[0]!;
  assert.throws(run, /Check charged attack/);
  snapshot.mapping.NoModule[specific] = [];
  assert.throws(run, /Review wound columns/);
});

it("checks both orders of a Fusion pair and audits its two bonuses separately", () => {
  const text =
    "Increase frost and volt damage taken by 11% (and an additional 14% in team play). Decrease speed by 8%.";
  const passives = ["reaction_volt_frost", "reaction_frost_volt"].map((id) => ({
    id,
    name: "Combo",
    description: text,
  }));
  const catalog: Catalog = {
    matrices: [],
    relics: [],
    simulacra: [
      {
        id: "sample",
        name: "Test",
        weapon_name: "Test",
        weapon_id: "sample",
        element: "Volt",
        role: "DPS",
        traits: [],
        advancements: [],
        weapon: { skills: { passives } },
      },
    ],
  };
  const attributes = ["ThunderAtkBeExtraUpMult", "IceAtkBeExtraUpMult"];
  const snapshot = {
    scan: { gameVersion: "next", generatedAt: "" },
    owners: {},
    mapping: { NoModule: Object.fromEntries(attributes.map((a) => [a, ["combo.json"]])) },
  };
  const data = research(catalog, catalog, snapshot, {
    valueRenames: {},
    mainRenames: {},
    subRenames: {},
  });
  const run = () =>
    calculatorCatalog(
      data,
      {
        caps: { personalIgnorePerElement: 50, enemyResistanceReduction: 30 },
        fusion: {
          pairs: [["Volt", "Frost"]],
          reactions: { "Volt+Frost": { id: passives[0]!.id, file: "combo.json", attributes } },
        },
        cases: [],
        exclude: { nonGlobal: [], locationOnly: [], utility: [] },
      },
      [],
      snapshot,
      catalog,
      catalog,
    );
  const lines = auditValues(data, run(), { matrices: [], weapons: [] }).filter(
    (row) => row[13] === passives[0]!.id,
  );
  assert.deepEqual(
    lines.map((row) => row[3]),
    [11, 14, 11, 14],
  );
  assert.ok(lines.every((row) => row[5] === "Кандидат" && row[6] === "taken"));
  passives[1]!.description = text.replace("14%", "18%");
  assert.throws(run, /Divergent reaction bonus/);
});

it("audits renames by column, respecting exact-label priority and excluded effects", () => {
  const file = "Test_Level2.json";
  const columns: string[][] = [];
  const rows = auditRenames(
    {
      version: "test",
      rules: {
        weapon: [
          {
            key: "bow",
            group: "shot",
            stat: "taken",
            pct: 10,
            en: "",
            ru: "",
            links: [["NoModule", "general", file]],
          },
          {
            key: "bow",
            group: "other",
            stat: "unknown",
            pct: 10,
            en: "",
            ru: "",
            links: [["NoModule", "uncertain", file]],
          },
        ],
      },
      caps: { personalIgnorePerElement: 50, enemyResistanceReduction: 30 },
      fusion: [],
      excluded: [],
    },
    {
      scan: { gameVersion: "test", generatedAt: "" },
      owners: { [file]: [{ kind: "matrices", id: "test", slot: "4pc/1", depth: 1 }] },
      mapping: { NoModule: { general: [file], element: [file], uncertain: [file] } },
    },
    {
      mainRenames: {},
      subRenames: {},
      valueRenames: {
        ["NoModule::general::" + file]: "Wound",
        ["NoModule::element::" + file]: "Physical",
        [file]: "Unknown",
      },
      groupRenames: { "NoModule::general::Test": "Alternative" },
    },
    [],
    undefined,
    columns,
  );
  assert.equal(columns.find((r) => r[0] === "Physical")?.[4], "Нет правила");
  assert.equal(columns.find((r) => r[0] === "Wound")?.[4], "Прямая связь");
  assert.equal(rows[2]?.[12], file + " → matrices/test/4pc/1");
  assert.deepEqual(
    rows.slice(1).map((row) => [row[0], row[3]]),
    [
      ["Wound", "Прямая связь"],
      ["Physical", "Нет правила"],
      ["Unknown", "Без расчёта"],
      ["Alternative", "Перекрыто точной подписью"],
    ],
  );
});
it("writes unknown Synesthesia families, suppresses known weapons and retries with the same relay ID", async (t) => {
  fs.mkdirSync(path.resolve("ignore/multiplier-preview"), { recursive: true });
  const dir = fs.mkdtempSync(path.resolve("ignore/multiplier-preview/scan-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const locale = path.join(dir, "Hotta/Content/Localization/Game/en");
  fs.mkdirSync(locale, { recursive: true });
  fs.writeFileSync(
    path.join(locale, "Game.json"),
    JSON.stringify({
      WeaponSensualityDes_Overseas: Object.fromEntries(
        ["fan_superpower", "Queen_Superpower", "Asuka_physic", "AyanamiRei_thunder", "New"].map(
          (id) => [id + "_Sensuality_Level1_Des", "test"],
        ),
      ),
    }),
  );
  const ids: string[] = [];
  const request: typeof fetch = async (_url, init) => {
    ids.push(JSON.parse(String(init?.body)).id);
    return new Response(null, { status: ids.length === 1 ? 503 : 202 });
  };
  const run = () =>
    discoverSynesthesia(
      dir,
      dir,
      {
        TELEGRAM_MODE: "relay",
        TELEGRAM_RELAY_URL: "https://example.invalid",
        TELEGRAM_RELAY_SECRET: "x".repeat(32),
      },
      request,
      dir,
    );
  assert.deepEqual(
    (await run()).candidates.map((r) => r.weapon),
    ["new"],
  );
  assert.equal((await run()).candidates[0]?.notification, "accepted");
  assert.equal((await run()).candidates[0]?.notification, "already sent");
  assert.equal(ids.length, 2);
  assert.equal(ids[0], ids[1]);
  assert.ok(
    !fs.readFileSync(path.join(dir, "synesthesia-discovery.json"), "utf8").includes("x".repeat(32)),
  );
});

it("compares individual effects between scans even when only a parameter changes", () => {
  const header = ["item", "slot", "rules"];
  const a = ["weapon/a", "weapon/a/A5", "wave"];
  const b = ["trait/b", "trait/b/trait/4000", ""];
  const c = ["weapon/c", "weapon/c/A1", ""];
  const first = compareEffects([header, a, b]);
  assert.equal(first.changes.length, 1);
  assert.equal(compareEffects([header, b, a], first.index).changes.length, 1);
  const next = compareEffects(
    [header, a, c],
    first.index,
    new Map([["weapon/a/A5", { bonus: 0.2 }]]),
  );
  assert.deepEqual(
    next.changes.slice(1).map((row) => [row[0], row[2]]),
    [
      ["Изменено", a[1]],
      ["Добавлено", c[1]],
      ["Удалено", b[1]],
    ],
  );
});
