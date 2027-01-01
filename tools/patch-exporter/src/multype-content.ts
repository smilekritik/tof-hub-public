import fs from "node:fs";
import path from "node:path";
import type { BuffCatalog, BuffRule } from "@tof-hub/game-domain";
import type { Snapshot } from "./multype-research";

type Review = {
  weaponBonuses: { markFiles: string[]; maxStars: number; perStar: number; aliases: Record<string, string> };
  weaknesses: Record<"bygone" | "fce" | "guild", { file: string; value: number }> & { waves: number[]; guildIcon: string };
  mentorGifts: Record<keyof NonNullable<NonNullable<BuffCatalog["content"]>["mentorGifts"]>, { item: string; stem: string; value: number }>;
  mentor: { file: string; value: number };
  drops: {
    id: string;
    slot: number;
    file?: string;
    value: number;
    reaction?: string;
    independentRank?: boolean;
  }[];
};
type Tip = {
  id: string;
  name: { en: string; ru: string };
  description: { en: string; ru: string };
  icon: string;
};
const element: Record<string, string> = { Ice: "Frost", Phy: "Physical", Fire: "Flame", Thunder: "Volt" };
const clean = (s: string) => s.replace(/<[^>]*>/g, "");
const read = (file: string) => JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));

// A catalog-only refresh uses the reviewed values. A full export must agree with
// the actual modifier on the recipient, including the aura's two-step grant.
function verifyExport(raw: string, asset: string, rule: Pick<BuffRule, "links" | "pct">, aura?: string, limit?: number) {
  const props = (assetPath: string) => {
    if (!/^Hotta\/Content\/[\w/]+$/.test(assetPath)) throw Error("Unexpected content asset " + assetPath);
    return read(path.join(raw, assetPath + ".json")).find((o: { Name?: string }) =>
      o.Name?.startsWith("Default__"),
    )?.Properties;
  };
  let effect = props(asset);
  if (aura) {
    const period = effect?.BufferEffectParam?.[0]?.GEObjs?.[0]?.ObjectPath;
    const recipient =
      period &&
      props(period.split(".")[0])?.BufferEffectParam?.[0]?.SimpleGAObjs?.[0]?.TargetGameplayEffectClasses?.[0]
        ?.ObjectPath;
    if (!recipient?.endsWith("/" + aura + ".0")) throw Error("Review OoW aura grant: " + asset);
    effect = props(recipient.split(".")[0]);
    if (!effect?.StackingType?.endsWith("::AggregateByTarget") || effect.StackLimitCount !== 1)
      throw Error("Review OoW aura stacking: " + aura);
  }
  if (limit !== undefined && effect.StackLimitCount !== limit) throw Error("Review stack limit: " + asset);
  for (const [module, attribute] of rule.links ?? []) {
    const modifiers =
      module === "NoModule"
        ? effect?.Modifiers
        : effect?.ModuleExtraModifierInfos?.filter(
            (x: { ModuleExtraType: string }) => x.ModuleExtraType === module,
          ).map((x: { GameplayModifierInfo: unknown }) => x.GameplayModifierInfo);
    const modifier = modifiers?.find(
      (m: { Attribute: { AttributeName: string } }) => m.Attribute.AttributeName === attribute,
    );
    const magnitude = modifier?.ModifierMagnitude?.ScalableFloatMagnitude;
    if (
      (limit !== undefined && modifier?.ModifierOp !== "EGameplayModOp::Additive") ||
      !Number.isFinite(magnitude?.Value) ||
      magnitude.Curve?.RowName !== "None" ||
      Math.abs(magnitude.Value * 100 - Math.abs(rule.pct)) > 0.0001
    )
      throw Error("Review content modifier: " + asset + " " + attribute);
  }
}

export function weaknessCatalog(raw: string | undefined, review: Review["weaknesses"], links: (file: string) => NonNullable<BuffRule["links"]>, effects: Tip[]) {
  const root = "Hotta/Content/Resources/";
  const tables = root + "CoreBlueprints/DataTable/";
  const waves = review.waves;
  // The shared effect catalog already exports these five textures.
  const icons: Record<string, string> = {};
  for (const [prefix, id] of Object.entries(element)) {
    const icon = effects.find(tip => tip.id === review.bygone.file + prefix)?.icon;
    if (icon) icons[id] = icon;
  }
  const guildIcon = effects.find(tip => tip.icon?.endsWith("/" + review.guildIcon + ".webp"))?.icon;
  const make = (id: "bygone" | "fce" | "guild", en: string, ru: string): BuffRule => {
    const key = "encounter/" + id;
    const guild = id === "guild";
    const expected = id === "bygone" ? "NoModule" : "ModuleExtraType_Wormhole";
    const rule: BuffRule = {
      key, group: key, stat: guild ? "final" : "taken", pct: review[id].value * 100,
      ...(guild ? { team: true } : { elements: Object.values(element) }),
      en, ru, skillName: { en, ru }, links: [],
    };
    for (const prefix of guild ? [""] : Object.keys(element)) {
      const file = review[id].file + prefix;
      const attribute = guild ? "FinalDamageExtraUpMult" : prefix + "AtkBeExtraUpMult";
      const column = links(file).find(([m, a]) => m === expected && a === attribute);
      if (!column) throw Error("Review Multype column: " + file);
      rule.links!.push(column);
      if (raw) {
        const folder = guild ? "Abilities/Buff/Wormhole/monster/" : id === "fce"
          ? "FB/WorldBoss/BorderWar/" : "Abilities/Buff/MonsterWeaknessBuff/ChaoYu/";
        verifyExport(raw, root + folder + file, { ...rule, links: [column] }, undefined,
          guild ? undefined : id === "fce" ? Math.max(...waves) : 1);
      }
    }
    return rule;
  };
  if (raw) {
    const table = (name: string) => read(path.join(raw, tables + name + ".json"))[0].Rows;
    const rounds: { Value: { WeakBuffArrays: { AssetPathName: string }[] } }[] = read(path.join(raw,
      "Hotta/Content/ResourcesOverSea/CoreBlueprints/DataTable/Dungeon/BigSecretStaticRoundDataTable_Overseas.json",
    ))[0].Rows["1"].RoundWeakBuff;
    const targets = new Set(rounds.flatMap(row => row.Value.WeakBuffArrays.map(x => x.AssetPathName)));
    if (targets.size !== Object.keys(element).length || !Object.keys(element).every(prefix => {
      const file = review.bygone.file + prefix;
      return targets.has("/Game/Resources/Abilities/Buff/MonsterWeaknessBuff/ChaoYu/" + file + "." + file + "_C");
    })) throw Error("Review Bygone weaknesses");
    const tips = table("GameplayEffectTipsDataTable");
    function verifyIcon(file: string, icon?: string) {
      const asset = tips[file]?.Icon?.AssetPathName?.split(".").at(-1);
      if (!asset || !icon?.endsWith("/" + asset + ".webp")) throw Error("Review content icon: " + file);
    }
    verifyIcon(review.guild.file, guildIcon);
    for (const [prefix, id] of Object.entries(element)) {
      verifyIcon(review.bygone.file + prefix, icons[id]);
      verifyIcon(review.fce.file + prefix, icons[id]);
    }
    const maps = table("DT_WorldBossConfig");
    const season = Object.values<{ BorderWarAllBossList: {
      BorderWarMapName: string; AllChallengeWaves: { WeakBuffCount: number }[];
    }[] }>(table("BorderWarSeasonDataTable")).at(-1);
    if (!season?.BorderWarAllBossList.length || season.BorderWarAllBossList.some(boss =>
      !maps[boss.BorderWarMapName]?.GuildStackingBuffClass?.AssetPathName?.endsWith("/" + review.guild.file + "." + review.guild.file + "_C")
      || boss.AllChallengeWaves.map(w => w.WeakBuffCount).join() !== waves.join()
    )) throw Error("Review FCE guild buff or weakness stacks");
    const weak = table("BorderWarBaseDataTable").NewRow.ElementalWeakBuffs;
    if (!Object.keys(element).every(prefix => weak.some((x: { AssetPathName: string }) =>
      x.AssetPathName.endsWith("/" + review.fce.file + prefix + "." + review.fce.file + prefix + "_C")
    ))) throw Error("Review FCE weaknesses");
  }
  return {
    waves,
    icons,
    bygone: make("bygone", "Bygone weakness", "Уязвимость Былого"),
    fce: make("fce", "FCE weakness", "Уязвимость FCE"),
    guild: { ...make("guild", "Crew bonus", "Бонус гильдии"), skillIcon: guildIcon },
  };
}

export function contentCatalog(
  data: string,
  raw: string | undefined,
  snapshot: Snapshot,
  review: Review,
  weapons: { id: string; weaponId: string; quality: string }[],
): BuffCatalog["content"] {
  const load = (file: string) => read(path.join(data, "en", file + ".json"));
  const seasons: number[] = load("oow")
    .recentSeasons.map((s: { season: number }) => s.season)
    .sort((a: number, b: number) => a - b)
    .slice(-3);
  const available = new Map<string, string>();
  const dropped = new Set<string>();
  const family = (id: string) => id.toLowerCase().replace(/_l(?:evel)?\d+$/, "");
  const rank = (id: string) => Number(id.match(/_l(?:evel)?(\d+)$/i)?.[1] ?? 1);
  // Only actual player drops obtainable before the boss, never world effects or forecast rows.
  for (const season of seasons) {
    const { floors } = load("oow/seasons/s" + String(season).padStart(2, "0"));
    const end = Math.max(...floors.map((f: { floor: number }) => f.floor));
    for (const floor of floors)
      if (floor.floor < end)
        for (const id of floor.dropBuffs) {
          dropped.add(id);
          const previous = available.get(family(id));
          if (!previous || rank(id) > rank(previous)) available.set(family(id), id);
        }
  }
  const poolPath =
    raw &&
    path.join(
      raw,
      "Hotta/Content/ResourcesOverSea/CoreBlueprints/DataTable/Dungeon/OriginWarBuffPoolDataTable_Overseas.json",
    );
  const pool = poolPath ? read(poolPath)[0].Rows : undefined;
  const effects: Tip[] = load("oow/effects").modes.standard;
  const links = (file: string) => {
    const found: NonNullable<BuffRule["links"]> = [];
    for (const [mod, columns] of Object.entries(snapshot.mapping))
      for (const [attr, files] of Object.entries(columns))
        if (files.includes(file + ".json") && attr !== "BreakDefMult")
          found.push([mod, attr, file + ".json"]);
    if (!found.length) throw Error("Missing content effect in Multype scan: " + file);
    return found;
  };
  type Item = { id: string; icon: string; name: string };
  const serumIds = new Set(Object.values(review.mentorGifts).map(gift => gift.item));
  const items = (locale: string) => new Map(Object.values<Item>(read(path.join(data, locale, "items.json")))
    .filter(item => serumIds.has(item.id)).map(item => [item.id, item]));
  const enItems = items("en"), ruItems = items("ru");
  const configs = raw && read(path.join(raw, "Hotta/Content/Resources/CoreBlueprints/DataTable/Item/ItemConfigs.json"))[0].Rows;
  const gift = (mode: keyof Review["mentorGifts"]): BuffRule => {
    const { stem, item: itemId, value: flatAmount } = review.mentorGifts[mode];
    const file = "Buff_MasterGift_" + stem + "_Effect";
    const enItem = enItems.get(itemId), ruItem = ruItems.get(itemId);
    if (!enItem?.icon || !enItem.name || !ruItem?.name) throw Error("Missing mentorship serum: " + itemId);
    if (configs) {
      const row = configs[itemId];
      const icon = row?.ItemIcon?.AssetPathName?.split(".").at(-1);
      const buff = row?.Buffs?.[0]?.BuffClass?.AssetPathName?.split(".")[0];
      if (!icon || !enItem.icon.endsWith("/" + icon + ".webp") || !buff?.endsWith("/Buff_MasterGift_" + stem))
        throw Error("Review mentorship serum: " + itemId);
    }
    const columns = links(file).filter(([m, a]) => m === "NoModule" && a.endsWith("AtkFixedAdded"));
    if (!Object.keys(element).every(prefix => columns.some(([, a]) => a === prefix + "AtkFixedAdded")))
      throw Error("Review gift columns: " + file);
    if (raw) {
      const root = path.join(raw, "Hotta/Content/Resources");
      const effect = read(path.join(root, "Abilities/Buff/MasterGift", file + ".json"))
        .find((o: { Name: string }) => o.Name.startsWith("Default__"))?.Properties;
      const curves = read(path.join(root, "CoreBlueprints/DataTable/EffectFigure/MasterGiftEffectFigure.json"))[0].Rows;
      if (!effect?.ApplicationRequirements?.some((x: { ObjectName: string }) => x.ObjectName.includes("SelfIsIn" + stem + "_C")))
        throw Error("Review gift mode: " + file);
      for (const [, attr] of columns) {
        const mod = effect.Modifiers.find((m: { Attribute: { AttributeName: string } }) => m.Attribute.AttributeName === attr);
        const scale = mod?.ModifierMagnitude?.ScalableFloatMagnitude;
        const keys = curves[scale?.Curve?.RowName]?.Keys;
        if (mod?.ModifierOp !== "EGameplayModOp::Additive" || keys?.length !== 1 ||
            scale.Curve.RowName !== stem + "Effect" || scale.Value * keys[0].Value !== flatAmount)
          throw Error("Review gift amount: " + file);
      }
    }
    const key = "encounter/gift/" + mode;
    return {
      key, group: key, stat: "postAtk", flatAmount, pct: 0, links: columns,
      skillName: { en: enItem.name, ru: ruItem.name },
      skillIcon: enItem.icon,
      en: "Adds ATK after percentage bonuses in this mode.",
      ru: "В этом режиме прибавляется к атаке после процентных бонусов.",
    };
  };
  const mentorGifts = {
    oow: gift("oow"), bygone: gift("bygone"), fce: gift("fce"),
    world: gift("world"), sequential: gift("sequential"), void: gift("void"),
  };
  const mentorKey = "encounter/mentor";
  const mentor: BuffRule = {
    key: mentorKey,
    group: mentorKey,
    stat: "atk",
    pct: review.mentor.value * 100,
    links: links(review.mentor.file),
    team: true,
    othersOnly: true,
    skillName: { en: "Mentor & apprentice", ru: "Наставник и ученик" },
    en: "Both players must be in the party.",
    ru: "Оба игрока должны быть в группе.",
  };
  const drops: { slot: number; rule: BuffRule }[] = [];
  if (raw)
    verifyExport(raw, "Hotta/Content/Resources/Abilities/Buff/MasterGift/" + review.mentor.file, mentor);
  for (const { id, slot, value, file, reaction, independentRank } of review.drops) {
    // Each Squad Support rank grants a different recipient effect with its own stack limit.
    if (!dropped.has(id) || (!independentRank && available.get(family(id)) !== id)) continue;
    if (pool && pool[id]?.BuffType !== "ORIGINWAR_BUFF_TYPE_" + slot) throw Error("Review OoW slot: " + id);
    const tip = effects.find((e) => e.id === id);
    const pct = Number((value * 100).toFixed(4));
    if (!tip || ![...clean(tip.description.en).matchAll(/([\d.]+)%/g)].some((m) => Number(m[1]) === pct))
      throw Error("Review OoW magnitude: " + id);
    const columns = links(file ?? id);
    const attribute = columns[0]![1];
    const prefix = attribute.match(/^(\w+)AtkExtraUpMult$/)?.[1];
    const stat =
      prefix && element[prefix]
        ? "elemental"
        : attribute === "FinalCrit"
          ? "critRate"
          : attribute.endsWith("AtkMult")
            ? "atk"
            : /^FinalDamageExtra(Up|Down)Mult$/.test(attribute)
              ? "final"
              : null;
    if (!stat) throw Error("Review OoW category: " + id);
    const key = "encounter/oow/" + id;
    const rule: BuffRule = {
      key,
      group: key,
      stat,
      pct: attribute === "FinalDamageExtraDownMult" ? -pct : pct,
      ...(prefix ? { elements: [element[prefix]!] } : {}),
      ...(attribute === "FinalDamageExtraUpMult" ? { team: true, othersOnly: true } : {}),
      requiresReaction: reaction,
      links: columns,
      skillName: tip.name,
      skillIcon: tip.icon,
      en: clean(tip.description.en),
      ru: clean(tip.description.ru || tip.description.en),
    };
    if (raw)
      verifyExport(
        raw,
        pool[id].BuffID.AssetPathName.split(".")[0].replace(/^\/Game\//, "Hotta/Content/"),
        rule,
        file,
      );
    drops.push({ slot, rule });
  }
  const { markFiles, maxStars, perStar, aliases } = review.weaponBonuses;
  const attribute = "FinalDamageExtraUpMult";
  const mark = markFiles.map(file => {
    const column = links(file).find(([, a]) => a === attribute);
    if (!column || column[0] !== "ModuleExtraType_Wormhole") throw Error("Review Inhabit: " + file);
    return column;
  });
  const bygone: Record<string, NonNullable<BuffRule["links"]>> = {};
  const ids = new Map(weapons.filter(w => w.quality === "SSR" && !w.id.endsWith("-mmo")).map(w => {
    const stem = w.weaponId.split("_")[0].toLowerCase();
    return [aliases[stem] ?? stem, w.id];
  }));
  for (const [module, columns] of Object.entries(snapshot.mapping)) {
    for (const file of columns[attribute] ?? []) {
      const match = /^Buff_BigSecret_SSR_(.+)_DamUp1?\.json$/i.exec(file);
      if (!match) continue;
      const id = ids.get(match[1].toLowerCase());
      if (!id) continue;
      if (bygone[id]) throw Error("Ambiguous Bygone asset: " + file);
      const column: NonNullable<BuffRule["links"]> = [[module, attribute, file]];
      if (raw) verifyExport(raw, "Hotta/Content/Resources/Abilities/Buff/BigSecret/NewBigSecret/" +
        file.slice(0, -5), { links: column, pct: perStar * 100 }, undefined, maxStars);
      bygone[id] = column;
    }
  }
  if (!Object.keys(bygone).length) throw Error("Missing Bygone assets");
  const weaponBonuses = { mark, bygone, maxStars, perStar };
  return { seasons, mentor, mentorGifts, drops, weaponBonuses, weaknesses: weaknessCatalog(raw, review.weaknesses, links, effects) };
}
