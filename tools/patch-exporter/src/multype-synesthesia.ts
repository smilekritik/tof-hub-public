import type { BuffCatalog } from "@tof-hub/game-domain";
import type { research, Snapshot } from "./multype-research";

type Items = ReturnType<typeof research>["items"];
type Stage = { stage: number; key: string; en: string; ru: string };
type Synesthesia = Record<string, Stage[]>;

export function synesthesiaDescriptions(
  items: Items,
  en: Record<string, string>,
  ru: Record<string, string>,
  enabled: string[],
): Synesthesia {
  const weapons = new Map(
    items.filter((i) => i.kind === "weapon").map((i) => [i.weaponId?.toLowerCase(), i.id]),
  );
  const result: Synesthesia = {};
  for (const [key, text] of Object.entries(en)) {
    const match = /^(.+)_Sensuality_Level(\d+)_Des$/i.exec(key);
    if (!match) continue;
    const id = weapons.get(match[1]!.toLowerCase());
    if (!id || !enabled.includes(id)) continue;
    if (!text || !ru[key] || /\{\d+\}/.test(text + ru[key]))
      throw Error("Incomplete overseas description " + key);
    (result[id] ??= []).push({ stage: Number(match[2]), key, en: text, ru: ru[key] });
  }
  for (const rows of Object.values(result)) {
    rows.sort((a, b) => a.stage - b.stage);
    if (rows.length !== 6 || rows.some((r, i) => r.stage !== i + 1))
      throw Error("Check Synesthesia stages " + rows[0]?.key);
  }
  return result;
}

type StageLink = {
  id: string;
  stage: number;
  match: string;
  file: string;
  trigger?: string;
  module: string;
  attributes: string[];
};

// The skill is the trigger. Its scan path alone does not establish the unlock.
export function synesthesiaLinks(data: Synesthesia, snapshot: Snapshot, links: StageLink[]) {
  const owners = Object.values(snapshot.owners).flat();
  return links.map(({ id, stage, match, file, trigger, module, attributes }) => {
    const kind = "simulacra/gacha";
    const character = owners.find((o) => o.kind === kind && o.id === id);
    const path = snapshot.owners[file]?.find(
      (o) => o.kind === kind && o.id === id && o.slot === trigger,
    );
    if (
      !character?.name ||
      (trigger && !path) ||
      !data[id]?.some((row) => row.stage === stage && row.en.includes(match)) ||
      !attributes.length ||
      !attributes.every((attr) => snapshot.mapping[module]?.[attr]?.includes(file))
    )
      throw Error("Check Synesthesia evidence " + file);
    return {
      file,
      trigger,
      module,
      attributes,
      owner: {
        kind,
        id,
        name: character.name,
        ru: character.ru,
        slot: "S" + stage,
        depth: path?.depth,
      },
    };
  });
}

export function addSynesthesia(
  db: BuffCatalog,
  data: Synesthesia,
  sources: ReturnType<typeof synesthesiaLinks>,
) {
  for (const [id, rows] of Object.entries(data)) {
    for (const { stage, en, ru } of rows) {
      // Permanent elemental milestones belong to the gear panel in Build.
      const discharge =
        /^Using .+?'s discharge skill grants 1 extra elemental crystal and increases final damage by ([\d.]+)% for 60 seconds\.$/i.exec(
          en,
        );
      const pct = discharge?.[1];
      if (!pct) continue;
      const source = "synthesis/" + id,
        key = source + "/S" + stage;
      (db.rules[source] ??= []).push({
        key,
        from: stage,
        pct: Number(pct),
        stat: "final",
        group: key,
        event: true,
        requires: [id],
        en,
        ru,
        original: { en, ru },
      });
    }
  }
  for (const [source, rules] of Object.entries(db.rules)) {
    for (const rule of rules) {
      const stages = data[source.split("/")[1]!];
      const upgrade = rule.teamStage ?? rule.crystals?.upgradeStage;
      if (upgrade) {
        const row = stages?.find((s) => s.stage === upgrade);
        if (!row) throw Error("Missing upgrade " + rule.key);
        rule.stageText = { stage: row.stage, en: row.en, ru: row.ru };
      }
      if (rule.teamStage) {
        const row = stages?.find((s) => s.stage === rule.teamStage);
        if (
          !row?.en.includes(rule.pct + "% Attack buff") ||
          !row.en.includes("all teammates") ||
          !row.en.includes("does not stack")
        )
          throw Error("Check team buff " + rule.key);
      }
      if (
        rule.crystals?.upgradeStage &&
        !stages?.some(
          (s) => s.stage === rule.crystals?.upgradeStage && s.en.includes("crystal limit by 1"),
        )
      )
        throw Error("Check crystal upgrade " + rule.key);
    }
  }
  for (const { owner, file, module, attributes, trigger } of sources) {
    const links = attributes.map((attr): [string, string, string] => [module, attr, file]);
    const key = "synthesis/" + owner.id;
    const direct = db.rules[key]?.find((r) => r.key === key + "/" + owner.slot);
    if (direct) direct.links = links;
    for (const rule of db.rules["weapon/" + owner.id] ?? []) {
      if (rule.teamStage && "S" + rule.teamStage === owner.slot && rule.stageText)
        rule.stageText.links = links;
      if (trigger && rule.key.endsWith("/" + trigger))
        rule.links = rule.links?.filter(([, , path]) => path !== file);
    }
  }
}
