import { DatabaseSync } from "node:sqlite";
import { modifierFiles } from "../scripts/multype-snapshot";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { BuffCatalog, BuffRule } from "@tof-hub/game-domain";
import { passages, type Labels, type Snapshot, type research } from "./multype-research";
import {
  canonicalizeValueBaseKey,
  composeGroupRenameKey,
  composeValueRenameKey,
  resolveValueRename,
  stripJsonExtension,
} from "../../../packages/game-domain/src/build/multype-renames";

type Data = ReturnType<typeof research>;
const unique = (values: string[]) => [...new Set(values)].join(" | ");
const csv = (rows: (string | number)[][]) =>
  "\uFEFF" +
  rows
    .map((row) =>
      row
        .map((cell) => {
          const text = String(cell).replace(/\s+/g, " ").trim();
          return '"' + (/^[=+@-]/.test(text) ? "'" : "") + text.replaceAll('"', '""') + '"';
        })
        .join(";"),
    )
    .join("\r\n") +
  "\r\n";

function describe(r: BuffRule) {
  const { key, en, ru, original, links, ...options } = r;
  return JSON.stringify(options);
}

// A text match identifies a candidate, not proof of the effect's scope.
// Retain non-damage passages and every unresolved value for review.
type Decision = { keys: string[]; scope: string; reason: string };
type Reviews = { items: Decision[]; renames: Decision[] };
type AuditBuild = {
  weapons: {
    id: string;
    resonances?: { id: string; element: string; requiredWeapons: number; attackPercent?: number }[];
  }[];
  matrices: {
    id: string;
    effects: { level: number; attackPercentBonuses?: { values: number[] }[] }[];
  }[];
};

function decisions(groups: Decision[]) {
  const result = new Map<string, Decision>();
  for (const group of groups)
    for (const key of group.keys) {
      if (result.has(key)) throw Error("Duplicate coverage review " + key);
      result.set(key, group);
    }
  return result;
}

// Mirror collect()'s fallback. A scanned AtkMult link alone cannot establish
// that Build has a matching bonus, nor can it bypass a hand-reviewed exception.
function buildSources(data: Data, db: BuffCatalog, build: AuditBuild) {
  const sources = new Map<string, string>();
  for (const weapon of build.weapons) {
    const active = weapon.resonances?.filter((r) => r.attackPercent);
    if (active?.length)
      sources.set(
        "weapon/" + weapon.id,
        JSON.stringify(
          active.map(({ id, element, requiredWeapons, attackPercent }) => ({
            id,
            element,
            requiredWeapons,
            attackPercent,
          })),
        ),
      );
  }
  for (const slot of data.slots) {
    if (
      !slot.key.startsWith("matrix/") ||
      db.rules[slot.key]?.some((r) => r.stat === "atk" || r.stat === "common")
    )
      continue;
    const [, id, count, rank] = slot.key.split("/");
    const effect = build.matrices
      .find((m) => m.id === id)
      ?.effects.find((e) => e.level + "pc" === count);
    const bonuses = effect?.attackPercentBonuses?.filter(
      (b) => (b.values.length === 1 ? b.values[0] : b.values[Number(rank)])! > 0,
    );
    if (bonuses?.length) sources.set(slot.key, JSON.stringify(bonuses));
  }
  return sources;
}

function recipient(r: BuffRule) {
  if (["taken", "shred", "enemyAtk", "critShred"].includes(r.stat)) return "Цель";
  if (r.othersOnly) return "Союзники";
  if (r.team) return "Команда";
  if (r.teamStage) return "Владелец, с S" + r.teamStage + " команда";
  return "Владелец";
}

// Every occurrence matters: one sentence may contain two bonuses with identical values.
// The label describes what the text says, never which Multype column to calculate.
function classifyValue(before: string, after: string) {
  if (
    /^\s*of (?:the (?:wanderer's )?)?(?:[a-z]+ )?atk\b/i.test(after) ||
    /^\s*of (?:the )?sum of all (?:the )?(?:wanderer['’]s )?(?:element(?:al)? )?resistances?\b/i.test(
      after,
    ) ||
    /^\s*of crit\b(?! (?:damage|rate|resistance))/i.test(after) ||
    /^\s*×\s*(?:sum of|(?:max |current )?hp|crit|(?:\w+ )?atk)\b/i.test(after) ||
    /(?:skill|discharge) (?:damage|dmg) to\s*$/i.test(before) ||
    /(?:equal to|multiplier to|deal(?:s|ing)?(?: an additional)?)\s*$/i.test(before)
  )
    return "Коэффициент";
  if (
    /^\s*(?:of )?(?:the wanderer['’]s )?(?:max |missing |current )?hp\b/i.test(after) ||
    /\bHP (?:is |falls? )?(?:above|below|less than|more than)\s*$/i.test(before)
  )
    return "Здоровье";
  if (/^\s*(?:chance|probability)\b/i.test(after)) return "Вероятность";
  if (/base (?:atk|hp|attack) growth/i.test(before)) return "Рост";
  if (/(?:cannot exceed|capped at|limit of|cannot be higher than)\s*$/i.test(before))
    return "Предел";
  if (
    /\bignore[sd]?\s*$/i.test(before) &&
    /^\s*of (?:the )?(?:target's )?crit(?:ical)? resistance/i.test(after)
  )
    return "critIgnore";
  if (/crit(?:ical)? resistance (?:reduced )?by\s*$/i.test(before) && /reduc|decreas/i.test(before))
    return "critShred";
  if (/^\s*ignore of .{0,36}resistance/i.test(after)) return "ignore";
  if (/crit(?:ical)? (?:damage|dmg) (?:by|to)(?: an additional)?\s*$/i.test(before))
    return "critDamage";
  if (
    /crit rate (?:by|to|(?:of|to) [^.;]+? by)\s*$/i.test(before) ||
    /^\s*crit (?:rate|chance)\b/i.test(after)
  )
    return "critRate";
  if (/\b(?:up to|maximum of)\s*$/i.test(before) && /^\s*for any single element/i.test(after))
    return "Предел";
  if (
    /and (?:flame|volt|frost|physical|altered) resistance by\s*$/i.test(before) &&
    !/reduc|decreas/i.test(before)
  )
    return "Вне общего урона";
  if (/\bignore[sd]?\s*$/i.test(before) && /\bresistances?\b/i.test(after)) return "ignore";
  if (
    /\b(?:increases?|grants?)\b[^,;]*\bresistances? by\s*$/i.test(before) ||
    /\bfinal damage reduction by\s*$/i.test(before) ||
    /\breduce[sd]? final damage of targets hit by\s*$/i.test(before)
  )
    return "Вне общего урона";
  if (
    /\b(?:damage (?:taken|received) (?:is )?(?:decreased|reduced) by|reduce[sd]? (?:all |the wanderer.s )?damage (?:taken|received) by)\s*$/i.test(
      before,
    )
  )
    return "Вне общего урона";
  if (/\b(?:speed|jump height) (?:is increased )?by\s*$/i.test(before)) return "Вне общего урона";
  if (
    /\b(?:all resistances by|damage taken for this duration is reduced by|blessing stack will reduce damage by)\s*$/i.test(
      before,
    ) ||
    (/convert\s*$/i.test(before) && /^\s*of damage dealt into HP/i.test(after))
  )
    return "Вне общего урона";
  if (/damage of discharge skills? by\s*$/i.test(before)) return "discharge";
  if (/(?:reduc|decreas)\w* (?:the |all )?(?:atk|attack) (?:of [^,;]+ )?by\s*$/i.test(before))
    return "enemyAtk";
  const left = before.split(/[,;]|\band\b(?=\s+(?:increas|gain|grant|boost|reduc))/i).at(-1)!;
  const right = after.split(/[.,;]|\band\b(?=\s+(?:increas|gain|grant|boost|reduc))/i)[0]!;
  const term =
    /\b(?:crit(?:ical)? (?:rate|dmg|damage|resistance)|(?:final|physical|frost|volt|flame|altered|all elemental?|skill|discharge|dodge|normal attack) (?:damage|dmg)|(?:damage|dmg) (?:reduction|taken|received)|(?:frost |volt |physical |flame |altered |base )?(?:atk|attack)|resistances?|shatter|healing|damage|dmg)\b/gi;
  const label =
    left.match(term)?.at(-1) ??
    right
      .trim()
      .match(/^(?:(?:additional|more|extra|bonus) )?(.+)/i)?.[1]
      ?.match(term)?.[0] ??
    "";
  if (/crit|shatter|healing|reduction/i.test(label)) return "Вне общего урона";
  if (/^skill /i.test(label)) return "skill";
  if (/^discharge /i.test(label)) return "discharge";
  if (/^(dodge|normal attack) /i.test(label)) return "Вид атаки";
  if (/resistance/i.test(label)) return /ignor/i.test(left) ? "ignore" : "resistance";
  if (/atk|attack/i.test(label)) return "atk";
  if (/final/i.test(label)) return "final";
  if (/^(physical|frost|volt|flame|altered|all element)/i.test(label)) return "elemental";
  if (label) return "damage";
  return "Прочее";
}

function fusionForSlot(db: BuffCatalog, slot: string) {
  if (!slot.startsWith("skill/reaction_")) return;
  return db.fusion.find(
    (r) =>
      slot === "skill/" + r.key ||
      slot === "skill/reaction_" + [...(r.elements ?? [])].reverse().join("_").toLowerCase(),
  );
}

export function auditValues(data: Data, db: BuffCatalog, build: AuditBuild) {
  const result: (string | number)[][] = [
    [
      "Источник",
      "Фраза",
      "Позиция",
      "Значение, %",
      "Текст",
      "Состояние",
      "Показатель",
      "Получатель",
      "Условия правила",
      "Столбцы",
      "Файлы",
      "Фраза EN",
      "Слот RU",
      "Связанный слот или общая реакция",
      "Прибавка к предыдущему рангу",
    ],
  ];
  const rules = Object.values(db.rules).flat();
  const buildRows = buildSources(data, db, build);
  for (const slot of data.slots) {
    const local = rules.filter((r) => r.key === slot.key);
    const fusion = fusionForSlot(db, slot.slot);
    const matrix = slot.item.startsWith("matrix/");
    const bonuses =
      matrix && buildRows.has(slot.key)
        ? build.matrices
            .find((m) => m.id === slot.item.slice(7))
            ?.effects.find((e) => e.level + "pc" === slot.slot.split("/")[0])?.attackPercentBonuses
        : undefined;
    const resonance = build.weapons.find((w) => "weapon/" + w.id === slot.item)?.resonances;
    for (const line of passages(slot.rankCandidate ?? slot.text)) {
      const values = [...line.quote.matchAll(/([+-]?\d+(?:,\d{3})*(?:\.\d+)?)\s*%/g)];
      for (const [index, match] of values.entries()) {
        const value = Number(match[1]!.replaceAll(",", ""));
        const prev = values[index - 1];
        const before = line.quote.slice(prev ? prev.index! + prev[0].length : 0, match.index);
        const after = line.quote.slice(match.index! + match[0].length, values[index + 1]?.index);
        const reaction =
          fusion &&
          fusion.en.includes(line.quote) &&
          ((/damage taken by\s*$/i.test(before) && value === fusion.pct) ||
            (/and an additional\s*$/i.test(before) &&
              /^\s*in team play/i.test(after) &&
              value === fusion.reaction?.teamBonus))
            ? fusion
            : undefined;
        const metric = reaction ? "taken" : classifyValue(before, after);
        const wanted =
          reaction || metric.startsWith("crit")
            ? [metric]
            : metric === "skill" || metric === "discharge"
              ? ["final", "elemental"]
              : metric === "enemyAtk"
                ? ["enemyAtk"]
                : metric === "atk"
                  ? ["atk", "common", "enemyAtk", "flatAtk"]
                  : metric === "resistance"
                    ? ["shred"]
                    : metric === "ignore"
                      ? ["ignore", "hitIgnore"]
                      : metric === "damage"
                        ? ["taken", "final", "elemental"]
                        : ["final", "elemental"].includes(metric)
                          ? [metric, "taken"]
                          : [];
        const byValue = reaction
          ? [reaction]
          : local.filter(
              (r) =>
                wanted.includes(r.stat) &&
                (metric === "skill" || metric === "discharge"
                  ? r.hitType === metric
                  : !r.hitType) &&
                ((r.rankBonus ? r.rankBonus.extra : r.pct) === value ||
                  r.stackTotals?.includes(value) ||
                  r.hpScale?.bonus === value) &&
                (matrix ||
                  r.en.includes(line.quote) ||
                  line.quote.includes(r.en) ||
                  r.stackTotals?.includes(value) ||
                  r.hpScale?.bonus === value),
            );
        const team = /\b(?:allies|teammates?|team members?)\b/i.test(before);
        const selected = byValue.filter(
          (r) => !team || r.team || r.othersOnly || r.stat === "taken",
        );
        const found = selected.filter((r) => !r.conflict);
        // A separate client tooltip can describe the exact modifier already
        // represented by an advancement. Keep it visible for review, not counted twice.
        const related =
          !selected.length && wanted.length && /^skill\/(?:Buff|GE)_/i.test(slot.slot)
            ? (db.rules[slot.item] ?? []).filter(
                (r) =>
                  r.key !== slot.key &&
                  !r.conflict &&
                  wanted.includes(r.stat) &&
                  r.pct === value &&
                  r.links?.some(([, , file]) => file === slot.slot.slice(6) + ".json"),
              )
            : [];
        const buildBonus =
          metric === "atk" &&
          !team &&
          bonuses?.find(
            (b) =>
              Math.abs(
                100 * (b.values[b.values.length === 1 ? 0 : Number(slot.slot.split("/")[1])] ?? 0) -
                  value,
              ) < 1e-6,
          );
        const buildRes =
          metric === "atk" &&
          /(?:resonance|reaction):/i.test(line.quote) &&
          resonance?.find(
            (r) =>
              line.quote.toLowerCase().includes(r.element.toLowerCase()) &&
              r.attackPercent &&
              Math.abs(r.attackPercent * 100 - value) < 1e-6,
          );
        const viaBuild = buildBonus || buildRes;
        const links = selected.flatMap((r) => r.links ?? []);
        if (buildBonus) links.push(...(db.matrixAttackLinks?.[slot.key] ?? []));
        if (buildRes) links.push(...(db.resonanceLinks?.[buildRes.id] ?? []));
        const state = db.excluded.includes(slot.item)
          ? "Вне каталога"
          : slot.slot === "trait/1200"
            ? "Прошлый уровень"
            : /even (?:if|when) (?:not deployed|undeployed)/i.test(slot.text) &&
                slot.item.startsWith("relic/") &&
                slot.slot.startsWith("star/")
              ? "Коллекция"
              : !wanted.length
                ? metric
                : found.length > 1
                  ? "Несколько правил"
                  : found.length
                    ? found[0]!.inferred ||
                      !links.length ||
                      new Set(links.map((l) => l[0])).size > 1
                      ? "Сверить связь"
                      : "Кандидат"
                    : selected.length
                      ? "Спорно"
                      : viaBuild
                        ? "ATK из Build"
                        : byValue.length
                          ? "Сверить получателя"
                          : related.length
                            ? "Совпадает файл и величина"
                            : "Без совпадения";
        result.push([
          slot.key,
          line.index + 1,
          index + 1,
          value,
          metric,
          state,
          viaBuild ? "atk" : unique(selected.map((r) => r.stat)),
          viaBuild ? "Владелец" : unique(selected.map(recipient)),
          viaBuild ? JSON.stringify(viaBuild) : unique(selected.map(describe)),
          unique(links.map(([m, a]) => m + "." + a)),
          unique(links.map((l) => l[2])),
          line.quote,
          slot.ru,
          reaction?.key ?? unique(related.map((r) => r.key)),
          unique(
            selected.flatMap((r) =>
              r.rankBonus
                ? [r.rankBonus.baseKey + " + " + r.rankBonus.extra + "% = " + r.pct + "%"]
                : [],
            ),
          ),
        ]);
      }
    }
  }
  return result;
}

export function auditEquipment(data: Data, db: BuffCatalog, build: AuditBuild, review: Decision[]) {
  const buildRows = buildSources(data, db, build);
  const scopes = decisions(review);
  const { summary, detail } = auditWeapons(data, db, true);
  const catalog: (string | number)[][] = [
    [
      "ID",
      "Тип",
      "Название",
      "Персонаж",
      "Слотов",
      "Правил Global",
      "Из них по косвенной связи",
      "Конфликты и неизвестные",
      "ATK из Build (слоты)",
      "Состояние",
      "Пояснение",
      "Слоты для проверки",
    ],
  ];
  const effects: (string | number)[][] = [
    [
      "ID",
      "Слот",
      "Состояние",
      "Описание EN для уровня",
      "Описание RU",
      "Рассчитанные правила и условия",
      "Не подтверждено",
      "ATK из Build",
      "Столбцы и файлы расчёта",
      "Все связи из Multype",
      "Пометка",
    ],
  ];
  const rules = Object.values(db.rules).flat();
  for (const item of data.items) {
    const slots = data.slots.filter((s) => s.item === item.key);
    const excluded = db.excluded.includes(item.key);
    const note = scopes.get(item.key);
    const resonance = buildRows.get(item.key);
    const unresolved: string[] = [];
    let enabled = 0,
      unverified = 0,
      inferred = 0,
      fromBuild = Number(!!resonance);
    for (const slot of slots) {
      const local = rules.filter((r) => r.key === slot.key);
      const active = local.filter((r) => !r.conflict && r.stat !== "unknown");
      const pending = local.filter((r) => r.conflict || r.stat === "unknown");
      const buildRow = buildRows.get(slot.key);
      const legacy = item.kind === "trait" && slot.slot === "trait/1200";
      if (!legacy && !excluded) {
        enabled += active.length;
        unverified += pending.length;
        inferred += active.filter((r) => r.inferred).length;
        if (buildRow) fromBuild++;
        if (pending.length) unresolved.push(slot.key);
      }
      const refs = [
        ...active.flatMap((r) => r.links ?? []),
        ...(buildRow ? (db.matrixAttackLinks?.[slot.key] ?? []) : []),
      ];
      const state = excluded
        ? "Вне каталога"
        : legacy
          ? "Предыдущий уровень"
          : active.length || buildRow
            ? pending.length
              ? "Частично"
              : "Есть правило"
            : pending.length
              ? "Проверить"
              : (note?.scope ?? "Без прямого правила");
      effects.push([
        item.key,
        slot.key,
        state,
        slot.rankCandidate ?? slot.text,
        slot.ru,
        unique(active.map(describe)),
        unique(pending.map(describe)),
        buildRow ?? "",
        unique(refs.map(([m, a, f]) => m + "." + a + " " + f)),
        unique(slot.links.map((l) => l.module + "." + l.attribute + " " + l.file)),
        note?.reason ?? "",
      ]);
    }
    if (resonance)
      effects.push([
        item.key,
        item.key + "/resonance",
        "Резонанс из Build",
        "",
        "",
        "",
        "",
        resonance,
        unique(
          (build.weapons.find((w) => w.id === item.id)?.resonances ?? []).flatMap((r) =>
            (db.resonanceLinks?.[r.id] ?? []).map(([m, a, f]) => m + "." + a + " " + f),
          ),
        ),
        "",
        "",
      ]);
    const status = excluded
      ? "Вне каталога"
      : enabled || fromBuild
        ? unverified
          ? "Частично"
          : "Есть правило"
        : unverified
          ? "Проверить"
          : (note?.scope ?? "Новый источник без правила");
    catalog.push([
      item.key,
      item.kind,
      item.name,
      item.character ?? "",
      slots.length,
      enabled,
      inferred,
      unverified,
      fromBuild,
      status,
      note?.reason ?? "",
      unique(unresolved),
    ]);
  }
  return { summary, detail, catalog, effects, buildRows };
}

export function auditWeapons(data: Data, db: BuffCatalog, all = false) {
  const detail: (string | number)[][] = [
    [
      all ? "Название" : "Оружие",
      "Персонаж",
      "Источник",
      "Фраза",
      "Сопоставление",
      "EN",
      "Проценты",
      "Секунды",
      "Метки",
      "Правило и условия",
      "Столбцы расчёта",
      "Файлы расчёта",
      "Связи слота",
      "Описание RU",
    ],
  ];
  const summary: (string | number)[][] = [
    [
      all ? "Название" : "Оружие",
      "Персонаж",
      "ID",
      "Слоты",
      "Фразы",
      "Правила",
      "Совпадения по тексту",
      "Кандидаты на проверку",
      "Правила без точной фразы",
      "Неоднозначные привязки урона",
    ],
  ];
  const rules = Object.values(db.rules).flat();
  for (const item of data.items.filter((i) => all || i.kind === "weapon")) {
    const slots = data.slots.filter((s) => s.item === item.key);
    const own = rules.filter((r) => r.key.startsWith(item.key + "/"));
    const unmatched = new Set(own);
    const ambiguous = own.filter(
      (r) =>
        ["taken", "final", "elemental"].includes(r.stat) &&
        new Set(r.links?.map((l) => l[0])).size !== 1,
    );
    let count = 0,
      matched = 0,
      review = 0;
    for (const slot of slots) {
      const local = own.filter((r) => r.key === slot.key);
      const fusion = fusionForSlot(db, slot.slot);
      for (const line of slot.lines.length
        ? slot.lines
        : [
            {
              quote: slot.text,
              index: 0,
              tags: [] as string[],
              percentages: [] as number[],
              seconds: [] as number[],
            },
          ]) {
        count++;
        const found = local.filter(
          (r) =>
            line.quote &&
            r.en &&
            (line.quote.includes(r.en) || r.en.includes(line.quote)) &&
            (!line.percentages.length ||
              line.percentages.includes(r.rankBonus?.extra ?? r.pct) ||
              r.en === line.quote),
        );
        if (fusion && /damage taken by/i.test(line.quote) && fusion.en.includes(line.quote))
          found.push(fusion);
        found.forEach((r) => unmatched.delete(r));
        const candidate =
          line.tags.some((t) =>
            ["final", "team", "taken", "atk", "ignore", "shred", "critRes"].includes(t),
          ) ||
          /(?:increase|reduce|boost|gain|decrease|ignore|additional|extra|more|take|receive).{0,80}(?:dmg|damage|resistance|atk)|(?:dmg|damage|resistance|atk).{0,40}(?:boost|increase|reduce)/i.test(
            line.quote,
          );
        const partial =
          found.some(
            (r) => r.stat === "unknown" || r.conflict || r.inferred || ambiguous.includes(r),
          ) ||
          line.percentages.some(
            (p) =>
              !found.some(
                (r) =>
                  (r.rankBonus?.extra ?? r.pct) === p ||
                  (r === fusion && r.reaction?.teamBonus === p),
              ),
          ) ||
          (line.tags.includes("team") &&
            found.every((r) => !r.team && r.stat !== "taken" && r.stat !== "shred"));
        if (found.length) matched++;
        const check = found.length ? partial : candidate;
        if (check) review++;
        detail.push([
          item.name,
          item.character ?? "",
          slot.key,
          line.index + 1,
          check ? "Проверить" : found.length ? "Совпадение" : "Без прямой привязки",
          line.quote,
          line.percentages.join(", "),
          line.seconds.join(", "),
          line.tags.join(", "),
          unique(found.map(describe)),
          unique(found.flatMap((r) => r.links?.map(([m, a]) => m + "." + a) ?? [])),
          unique(found.flatMap((r) => r.links?.map((l) => l[2]) ?? [])),
          unique(slot.links.map((l) => l.module + "." + l.attribute + " " + l.file)),
          slot.ru,
        ]);
      }
    }
    summary.push([
      item.name,
      item.character ?? "",
      item.key,
      slots.length,
      count,
      own.length,
      matched,
      review,
      unique([...unmatched].map((r) => r.key + " " + describe(r))),
      unique(ambiguous.map((r) => r.key + " " + r.stat)),
    ]);
  }
  return { detail, summary };
}

// A single file can carry a debuff and a personal modifier, with distinct
// user labels. A hit in another column is not evidence for this rename.
export function auditRenames(
  db: BuffCatalog,
  snapshot: Snapshot,
  labels: Labels,
  review: Decision[] = [],
  buildRows?: Map<string, string>,
  columns?: string[][],
) {
  const scopes = decisions(review);
  columns?.push([
    "Подпись",
    "Ключ",
    "Столбец",
    "Файл",
    "Состояние",
    "Правила",
    "Область",
    "Пояснение",
  ]);
  const rows = [
    [
      "Подпись",
      "Тип",
      "Ключ",
      "Состояние",
      "Столбцы",
      "Файлы",
      "Прямая связь",
      "Косвенная связь",
      "ATK из Build",
      "Без расчёта",
      "Файл в другом столбце",
      "Столбцы без учтённого правила",
      "Слоты по снимку",
      "Область",
      "Пояснение",
    ],
  ];
  type Hit = { column: string; file: string; active: boolean };
  const hits = new Map<string, Hit[]>();
  for (const [m, attrs] of Object.entries(snapshot.mapping))
    for (const [a, files] of Object.entries(attrs))
      for (const f of files) {
        const exact = composeValueRenameKey(m, a, f);
        const group = composeGroupRenameKey(m, a, canonicalizeValueBaseKey(stripJsonExtension(f)));
        const resolved = resolveValueRename(labels, m, a, f);
        const selected =
          resolved.renameSource === "group" ? group : labels.valueRenames[exact] ? exact : f;
        for (const [kind, id, label] of [
          ["exact", exact, labels.valueRenames[exact]],
          ["exact", f, labels.valueRenames[f]],
          ["group", group, labels.groupRenames?.[group]],
        ] as const) {
          if (!label) continue;
          const key = kind + "/" + id;
          const entries = hits.get(key) ?? [];
          entries.push({
            column: m + "." + a,
            file: f,
            active: kind === resolved.renameSource && selected === id,
          });
          hits.set(key, entries);
        }
      }
  const index = new Map<string, { column: string; key: string; status: number }[]>();
  const collect = (key: string, refs: BuffRule["links"], status: number) => {
    for (const [m, a, f] of refs ?? []) {
      const matches = index.get(f) ?? [];
      matches.push({ column: m + "." + a, key, status });
      index.set(f, matches);
    }
  };
  for (const rule of [...Object.values(db.rules).flat(), ...db.fusion]) {
    const status = rule.conflict || rule.stat === "unknown" ? 3 : rule.inferred ? 1 : 0;
    collect(rule.key, rule.links, status);
    collect(rule.key, rule.grievous?.links, status);
    collect(rule.key, rule.stageText?.links, status);
  }
  for (const [key, refs] of Object.entries(db.resonanceLinks ?? {})) collect(key, refs, 2);
  for (const [key, refs] of Object.entries(db.matrixAttackLinks ?? {}))
    if (!buildRows || buildRows.has(key)) collect(key, refs, 2);
  for (const [kind, entries] of [
    ["exact", labels.valueRenames],
    ["group", labels.groupRenames ?? {}],
  ] as const) {
    for (const [key, label] of Object.entries(entries)) {
      const found = hits.get(kind + "/" + key) ?? [];
      const active = found.filter((h) => h.active);
      const sources: string[][] = [[], [], [], [], []];
      for (const h of active)
        for (const src of index.get(h.file) ?? []) {
          sources[src.column === h.column ? src.status : 4]!.push(src.key);
        }
      const missing = active.filter(
        (h) => !index.get(h.file)?.some((s) => s.column === h.column && s.status !== 3),
      );
      const decision = scopes.get(key);
      for (const hit of found) {
        const same = (index.get(hit.file) ?? []).filter((s) => s.column === hit.column);
        const state = !hit.active
          ? "Перекрыто точной подписью"
          : !same.length
            ? "Нет правила"
            : ["Прямая связь", "Косвенная связь", "ATK из Build", "Без расчёта"][
                Math.min(...same.map((s) => s.status))
              ]!;
        columns?.push([
          label,
          key,
          hit.column,
          hit.file,
          state,
          unique(same.map((s) => s.key)),
          decision?.scope ?? "",
          decision?.reason ?? "",
        ]);
      }
      const state = !found.length
        ? "Нет в снимке"
        : !active.length
          ? "Перекрыто точной подписью"
          : sources[0]!.length
            ? "Прямая связь"
            : sources[1]!.length
              ? "Косвенная связь"
              : sources[2]!.length
                ? "ATK из Build"
                : sources[3]!.length
                  ? "Без расчёта"
                  : "Нет правила";
      rows.push([
        label,
        kind === "exact" ? "Точный" : "Группа",
        key,
        state,
        unique(found.map((h) => h.column)),
        unique(found.map((h) => h.file)),
        ...sources.map(unique),
        unique(missing.map((h) => h.column + " " + h.file)),
        unique(
          found.flatMap(({ file }) =>
            (snapshot.owners[file] ?? []).map(
              (o) => file + " → " + o.kind + "/" + o.id + "/" + o.slot,
            ),
          ),
        ),
        decision?.scope ?? "",
        decision?.reason ?? "",
      ]);
    }
  }
  return rows;
}

type EffectRows = (string | number)[][];

// Reports live in per-scan folders. Keep one small index across successful scans.
export function compareEffects(
  effects: EffectRows,
  previous?: Record<string, string>,
  evidence = new Map<string, unknown>(),
  rawHashes?: ReadonlyMap<string, string>,
) {
  const index: Record<string, string> = {};
  const changes: EffectRows = [["Изменение", ...effects[0]!]];
  const remaining = new Set(Object.keys(previous ?? {}));
  for (const row of effects.slice(1)) {
    const key = String(row[1]);
    const hash =
      rawHashes?.get(key) ??
      createHash("sha256")
        .update(JSON.stringify([row, evidence.get(key)]))
        .digest("hex");
    index[key] = hash;
    if (previous && previous[key] !== hash)
      changes.push([remaining.has(key) ? "Изменено" : "Добавлено", ...row]);
    remaining.delete(key);
  }
  for (const key of remaining) {
    const row = Array<string>(effects[0]!.length).fill("");
    row[0] = rawHashes ? key.split("#")[0]! : key.split("/").slice(0, 2).join("/");
    row[1] = key;
    changes.push(["Удалено", ...row]);
  }
  return { index, changes };
}

export function writeWeaponAudit(
  data: Data,
  db: BuffCatalog,
  dir: string,
  snapshot: Snapshot,
  labels: Labels,
  build: AuditBuild,
  review: Reviews,
) {
  fs.mkdirSync(dir, { recursive: true });
  const { detail, summary } = auditWeapons(data, db);
  const all = auditEquipment(data, db, build, review.items);
  const columns: string[][] = [];
  fs.writeFileSync(
    path.join(dir, "rename-audit.csv"),
    csv(auditRenames(db, snapshot, labels, review.renames, all.buildRows, columns)),
  );
  fs.writeFileSync(path.join(dir, "rename-columns.csv"), csv(columns));
  fs.writeFileSync(path.join(dir, "catalog-audit.csv"), csv(all.catalog));
  fs.writeFileSync(path.join(dir, "effect-audit.csv"), csv(all.effects));
  fs.writeFileSync(path.join(dir, "passage-audit.csv"), csv(all.detail));
  // Include other clauses on an already implemented slot. A slot match
  // does not prove that this specific recipient or trigger was covered.
  const teamKeys = new Set(
    Object.values(db.rules)
      .flat()
      .filter((r) => r.team || r.teamStage)
      .map((r) => r.key),
  );
  const teamRows: EffectRows = [
    ["Источник", "Название", "Фраза", "EN", "RU", "Связь слота", "Сопоставление фразы"],
  ];
  for (const row of all.detail.slice(1)) {
    const key = String(row[2]);
    const text = String(row[5]);
    const flag =
      /\b(?:ally|allies|teammates?|team|party|nearby wanderers|all wanderers|linked wanderer)\b|(?:enemy|target|enemies|opponent).{0,65}(?:damage taken|resistance|take.{0,15}(?:damage|DMG)|vulnerab)|(?:damage|DMG) (?:dealt to|received by) (?:the )?(?:target|enem)/i.test(
        text,
      );
    if (!flag && !teamKeys.has(key)) continue;
    const group = teamKeys.has(key)
      ? "Есть командное правило в слоте"
      : db.fusion.some((r) => key.endsWith("/" + r.key))
        ? "Fusion"
        : "Проверить получателя";
    teamRows.push([key, row[0], row[3], text, row[13], group, row[4]]);
  }
  fs.writeFileSync(path.join(dir, "team-passages.csv"), csv(teamRows));
  fs.writeFileSync(path.join(dir, "value-audit.csv"), csv(auditValues(data, db, build)));
  fs.writeFileSync(path.join(dir, "weapon-audit.csv"), csv(detail));
  fs.writeFileSync(path.join(dir, "weapon-summary.csv"), csv(summary));
  const evidence = [
    [
      "Источник",
      "Статистика",
      "Значение",
      "Получатель",
      "Уровень от",
      "До (искл.)",
      "Роль",
      "Условная активация",
      "Стихии",
      "Лимит",
      "Условие RU",
      "Фраза EN",
      "Столбцы",
      "Проверка ссылки",
      "Основание привязки",
      "Проверка модуля",
      "Файлы",
      "Правило",
    ],
  ];
  for (const rule of [...Object.values(db.rules).flat(), ...db.fusion]) {
    const refs = rule.links ?? [];
    const valid = refs.every(([module, attr, file]) =>
      snapshot.mapping[module]?.[attr]?.includes(file),
    );
    const multi = new Set(refs.map(([module]) => module)).size > 1;
    const target = recipient(rule);
    evidence.push([
      rule.key,
      rule.stat,
      String(rule.flatAmount ?? rule.flatCap ?? rule.pct),
      target,
      String(rule.from ?? 0),
      String(rule.until ?? ""),
      [rule.role ?? []].flat().join(", "),
      rule.event ? "Да" : "",
      rule.elements?.join(", ") ?? "",
      String(rule.stacks ?? ""),
      rule.ru,
      rule.en,
      unique(refs.map(([m, a]) => m + "." + a)),
      refs.length ? (valid ? "Есть в снимке" : "Расхождение") : "Нет привязки",
      !refs.length ? "Без файла" : rule.inferred ? "Косвенная связь" : "Привязка правила",
      multi ? "Несколько модулей" : (rule.bucket ?? ""),
      unique(refs.map((r) => r[2])),
      describe(rule),
    ]);
  }
  fs.writeFileSync(path.join(dir, "multype-columns.csv"), csv(evidence));
  return { effects: all.effects, dir };
}

export type ModifierConstraint = {
  attributes: string[];
  requirement?: string;
  ownerRequirements?: string[];
  table?: string;
  row?: string;
  scale: number;
  calculator?: string;
  durationRow?: string;
  seconds?: number;
  summary?: { en: string; ru: string };
  parallelFile?: { file: string; ownerRequirements: string[] };
};

export function modifierSignature(block: {
  ApplicationRequirement?: { ObjectPath?: string };
  GameplayModifierInfo?: { ModifierMagnitude?: ScannedMagnitude };
  ModifierMagnitude?: ScannedMagnitude;
}) {
  const asset = (value?: string) => value?.split("/").at(-1)?.split(".")[0];
  const magnitude = (block.GameplayModifierInfo ?? block).ModifierMagnitude;
  const value = magnitude?.ScalableFloatMagnitude;
  return {
    requirement: asset(block.ApplicationRequirement?.ObjectPath),
    table: asset(value?.Curve?.CurveTable?.ObjectPath),
    row: value?.Curve?.RowName,
    scale: value?.Value,
    calculator: asset(magnitude?.CustomMagnitude?.CalculationClassMagnitude?.ObjectPath),
    kind: magnitude?.MagnitudeCalculationType?.split("::").at(-1),
  };
}
type ScannedMagnitude = {
  MagnitudeCalculationType?: string;
  CustomMagnitude?: { CalculationClassMagnitude?: { ObjectPath?: string } };
  ScalableFloatMagnitude?: {
    Value?: number;
    Curve?: { CurveTable?: { ObjectPath?: string }; RowName?: string };
  };
};

// A label or a matching column alone cannot verify a target condition. Recheck
// reviewed raw references on a full scan before publishing the web catalog.
function modifierOwner(data: unknown, pointer: string) {
  let node = data;
  for (const part of pointer.split("/").slice(1, -2)) {
    if (!node || typeof node !== "object" || !Object.hasOwn(node, part)) return undefined;
    node = (node as Record<string, unknown>)[part];
  }
  return node as
    | {
        ApplicationRequirements?: { ObjectPath?: string }[];
        ApplicationRequirement?: { ObjectPath?: string };
        DurationMagnitude?: ScannedMagnitude;
      }
    | undefined;
}
function readExport(root: string, asset: string) {
  if (!/^Hotta\/Content\/[\w./+×-]+$/.test(asset) || asset.includes(".."))
    throw Error("Invalid raw asset " + asset);
  return JSON.parse(
    fs.readFileSync(path.join(root, asset + ".json"), "utf8").replace(/^\uFEFF/, ""),
  );
}

export function verifyModifierConstraints(
  database: string,
  cases: {
    key: string;
    pct?: number;
    rename?: { file: string; module: string };
    reviewedFile?: string;
    reviewedModule?: string;
    file?: string;
    modifier?: ModifierConstraint;
  }[],
  root?: string,
) {
  const scan = new DatabaseSync(database, { readOnly: true });
  try {
    const files = new Map([...modifierFiles(scan)].map(([asset, file]) => [file, asset]));
    const query = scan.prepare(
      "SELECT raw, operation, pointer FROM modifiers WHERE asset=? AND module=? AND attribute=?",
    );
    for (const entry of cases) {
      const { key, rename, modifier } = entry;
      if (!modifier) continue;
      const module = entry.reviewedModule ?? rename?.module;
      const primary = entry.reviewedFile ?? entry.file ?? rename?.file;
      if (!module || !primary || !modifier.attributes.length)
        throw Error("Missing reviewed modifier " + key);
      const variants = [{ file: primary, ownerRequirements: modifier.ownerRequirements }];
      if (modifier.parallelFile) variants.push(modifier.parallelFile);
      for (const variant of variants) {
        const asset = files.get(variant.file);
        if (!asset) throw Error("Missing reviewed modifier " + key);
        for (const attr of modifier.attributes) {
          const rows = query.all(asset, module, attr);
          const row = rows[0];
          if (rows.length !== 1 || !row || String(row.operation).split("::").at(-1) !== "Additive")
            throw Error("Review modifier operation " + key + " " + attr);
          const block = JSON.parse(String(row.raw));
          const raw = modifierSignature(block);
          const magnitude = (block.GameplayModifierInfo ?? block).ModifierMagnitude;
          const custom = magnitude?.CustomMagnitude;
          const invalid = () => Error("Review modifier requirement or curve " + key + " " + attr);
          if (raw.requirement !== modifier.requirement) throw invalid();
          if (modifier.calculator) {
            if (
              raw.kind !== "CustomCalculationClass" ||
              raw.calculator !== modifier.calculator ||
              custom?.Coefficient?.Value !== modifier.scale ||
              custom.PreMultiplyAdditiveValue?.Value !== 0 ||
              custom.PostMultiplyAdditiveValue?.Value !== 0 ||
              custom.FinalLookupCurve?.CurveTable
            )
              throw invalid();
          } else if (
            raw.kind !== "ScalableFloat" ||
            raw.table !== modifier.table ||
            (raw.row ?? "None") !== (modifier.row ?? "None") ||
            raw.scale !== modifier.scale
          )
            throw invalid();

          // The parent requirement is outside GameplayModifierInfos. Resolve it
          // through this scan's exact pointer, never by a second filename search.
          if (variant.ownerRequirements || modifier.durationRow) {
            if (!root) throw Error("Raw export required for " + key);
            const owner = modifierOwner(readExport(root, asset), String(row.pointer));
            const requirements = owner?.ApplicationRequirements ?? [owner?.ApplicationRequirement];
            if (
              !variant.ownerRequirements ||
              requirements.length !== variant.ownerRequirements.length ||
              variant.ownerRequirements.some(
                (expected, i) =>
                  requirements[i]?.ObjectPath?.split("/").at(-1)?.split(".")[0] !== expected,
              )
            )
              throw invalid();
            if (modifier.durationRow) {
              const duration = owner?.DurationMagnitude?.ScalableFloatMagnitude;
              if (
                duration?.Curve?.RowName !== modifier.durationRow ||
                duration?.Value !== 1 ||
                duration?.Curve?.CurveTable?.ObjectPath !==
                  magnitude.ScalableFloatMagnitude.Curve.CurveTable?.ObjectPath
              )
                throw invalid();
            }
          }
          if (root && modifier.row && entry.pct !== undefined) {
            const tableAsset =
              magnitude.ScalableFloatMagnitude.Curve.CurveTable?.ObjectPath?.split(".")[0];
            const table = readExport(root, tableAsset)[0]?.Rows;
            const constant = (name: string, expected: number) => {
              const keys = table?.[name]?.Keys;
              if (
                !keys?.length ||
                !keys.every(
                  (point: { Value: number }) =>
                    Number.isFinite(point.Value) && Math.abs(point.Value - expected) < 1e-7,
                )
              )
                throw invalid();
            };
            constant(modifier.row, entry.pct / (100 * modifier.scale));
            if (modifier.durationRow) constant(modifier.durationRow, modifier.seconds!);
          }
          if (
            !modifier.row &&
            !modifier.calculator &&
            entry.pct !== undefined &&
            Math.abs(modifier.scale * 100 - entry.pct) > 1e-7
          )
            throw invalid();
        }
      }
    }
  } finally {
    scan.close();
  }
}

// Compare the scanned blocks independently of translated tooltips and curated rules.
// Local reports only. A ScalableFloat may be a curve coefficient, not a percent.
// Read the exact curve and surrounding requirements. Neither a zero in the
// unused ScalableFloat field of a custom calculation nor a rank-dependent
// curve is a constant. Keep those rows visible without inventing a number.
function rawContext(root?: string) {
  const tables = new Map<string, Record<string, { Keys?: { Value: number }[] }>>();
  // A region-specific table can reuse a base row but have a different value.
  // Surface it as separate evidence. Never swap the referenced table silently.
  const regionDir = "Hotta/Content/ResourcesOverSea/CoreBlueprints/DataTable/EffectFigure_Oversea";
  const alternatives = new Map<string, string[]>();
  if (root && fs.existsSync(path.join(root, regionDir))) {
    for (const name of fs.readdirSync(path.join(root, regionDir))) {
      if (!/_overseas?\.json$/i.test(name)) continue;
      const key = name.replace(/_overseas?\.json$/i, "").toLowerCase();
      alternatives.set(key, [
        ...(alternatives.get(key) ?? []),
        regionDir + "/" + name.slice(0, -5),
      ]);
    }
  }
  const rowAt = (asset: string | undefined, row: string | undefined) => {
    if (!root || !asset || !row) return undefined;
    if (!tables.has(asset)) {
      const rows = fs.existsSync(path.join(root, asset + ".json"))
        ? readExport(root, asset)[0]?.Rows
        : undefined;
      tables.set(asset, rows ?? {});
    }
    return tables.get(asset)?.[row];
  };
  const normalDir = "Hotta/Content/Resources/CoreBlueprints/DataTable/EffectFigure_Normal";
  const classTables = new Map<string, string[]>();
  if (root)
    for (const folder of [normalDir, regionDir]) {
      if (!fs.existsSync(path.join(root, folder))) continue;
      for (const file of fs.readdirSync(path.join(root, folder))) {
        const key = /^([\w-]+)EffectFigure(?:_Overseas?)?\.json$/i.exec(file)?.[1]?.toLowerCase();
        if (key)
          classTables.set(key, [...(classTables.get(key) ?? []), folder + "/" + file.slice(0, -5)]);
      }
    }
  // The CDO exposes curve parameters, not the calculation's executable logic.
  // Keep each server candidate separate even when one agrees with the rule.
  function classEvidence(asset?: string) {
    if (
      !root ||
      !asset ||
      !asset.startsWith("Hotta/Content/") ||
      asset.includes("..") ||
      !fs.existsSync(path.join(root, asset + ".json"))
    )
      return [];
    const objects: { Properties?: Record<string, unknown> }[] = readExport(root, asset);
    return objects.flatMap((item, index) => {
      const p = item.Properties;
      if (!p || typeof p.CurveID !== "string" || typeof p.CurveRowName_NormalServer !== "string")
        return [];
      const id = p.CurveID,
        row = p.CurveRowName_NormalServer;
      const candidates = (classTables.get(id.toLowerCase()) ?? []).flatMap((table) => {
        const curve = rowAt(table, row);
        return curve ? [{ table, curve }] : [];
      });
      return [
        {
          source: asset + ".json#/" + index + "/Properties",
          id,
          row,
          other: p.CurveRowName_OtherServer,
          candidates,
        },
      ];
    });
  }
  let lastAsset = "";
  let objects: unknown;
  return (asset: string, pointer: string, block: Parameters<typeof modifierSignature>[0]) => {
    const sig = modifierSignature(block);
    const value = (block.GameplayModifierInfo ?? block).ModifierMagnitude?.ScalableFloatMagnitude;
    const table = value?.Curve?.CurveTable?.ObjectPath?.split(".")[0];
    const ref = table && sig.row ? table + ".json#" + sig.row : "";
    const curve = rowAt(table, sig.row);
    const names = table?.startsWith(
      "Hotta/Content/Resources/CoreBlueprints/DataTable/EffectFigure/",
    )
      ? alternatives.get(path.basename(table).toLowerCase())
      : undefined;
    const regionalTable = names?.length === 1 ? names[0] : undefined;
    const regionalCurve = rowAt(regionalTable, sig.row);
    const regionalRef = regionalCurve ? regionalTable + ".json#" + sig.row : "";
    const resolve = (source: typeof curve) => {
      if (sig.kind !== "ScalableFloat" || sig.scale === undefined) return undefined;
      const points = source?.Keys?.map((k) => k.Value);
      if (!points?.length || !points.every((x) => x === points[0] && Number.isFinite(x)))
        return undefined;
      return sig.scale * points[0];
    };
    const constant =
      sig.kind === "ScalableFloat" && !table && (!sig.row || sig.row === "None")
        ? sig.scale
        : resolve(curve);
    const regionalConstant = resolve(regionalCurve);
    let conditions: string[] = [];
    if (root) {
      if (asset !== lastAsset) {
        objects = readExport(root, asset);
        lastAsset = asset;
      }
      const owner = modifierOwner(objects, pointer);
      if (!owner) throw Error("Missing modifier owner " + asset + "#" + pointer);
      const requirements = owner.ApplicationRequirements ?? [owner.ApplicationRequirement];
      conditions = requirements.flatMap((c) => (c?.ObjectPath ? [c.ObjectPath] : []));
    }
    const classPath = (
      block.GameplayModifierInfo ?? block
    ).ModifierMagnitude?.CustomMagnitude?.CalculationClassMagnitude?.ObjectPath?.split(".")[0];
    const evidence = sig.kind === "CustomCalculationClass" ? classEvidence(classPath) : [];
    return {
      ref,
      curve,
      constant,
      conditions,
      regionalCurve,
      regionalRef,
      regionalConstant,
      evidence,
    };
  };
}

function scanModifierRows(database: string, snapshot: Snapshot, db: BuffCatalog, root?: string) {
  const scan = new DatabaseSync(database, { readOnly: true });
  try {
    if (scan.prepare("SELECT version FROM metadata").get()?.version !== snapshot.scan.gameVersion)
      throw Error("Multype modifier scan version differs from the calculator snapshot");
    const files = modifierFiles(scan);
    const context = rawContext(root);
    const classRows: EffectRows = [
      [
        "Правило",
        "Показатель",
        "Модуль",
        "Атрибут",
        "Блок",
        "Объект класса",
        "CurveID",
        "NormalServer",
        "OtherServer",
        "Таблица",
        "Значения Keys",
        "В правиле",
        "Сопоставление параметра",
      ],
    ];
    const comparisons: EffectRows = [
      [
        "Правило",
        "Показатель",
        "Файл",
        "Модуль",
        "Атрибут",
        "Блок",
        "В правиле",
        "Из файла",
        "Состояние",
        "Источник",
        "Условия",
        "Альтернативная кривая Overseas",
        "Величина Overseas",
      ],
    ];
    const rules = new Map<string, Set<BuffRule>>();
    for (const rule of [...Object.values(db.rules).flat(), ...db.fusion]) {
      for (const ref of rule.links ?? []) {
        const key = JSON.stringify(ref);
        if (!rules.has(key)) rules.set(key, new Set());
        rules.get(key)!.add(rule);
      }
    }
    const rows: EffectRows = [
      [
        "Файл",
        "Путь и блок",
        "Модуль",
        "Атрибут",
        "Операция",
        "Тип расчёта",
        "Параметры величины",
        "Политика эффекта",
        "Правила с этим столбцом",
        "Слоты по снимку",
        "Условие модификатора",
        "Таблица кривой",
        "Строка кривой",
        "Коэффициент",
        "Класс расчёта",
        "Ссылка на кривую",
        "Значение до перевода в проценты",
        "Условия родителя",
        "Кривая Overseas",
        "Величина Overseas до перевода в проценты",
        "Параметры класса",
      ],
    ];
    const fingerprints = new Map<string, string>();
    const query = scan.prepare(`SELECT m.asset,m.pointer,m.module,m.attribute,m.operation,m.raw,
      p.raw policy FROM modifiers m LEFT JOIN effect_policies p USING(asset,pointer)
      ORDER BY m.asset,m.pointer`);
    for (const row of query.iterate()) {
      const asset = String(row.asset);
      const file = files.get(asset);
      const module = String(row.module);
      const attribute = String(row.attribute);
      if (!file || !snapshot.mapping[module]?.[attribute]?.includes(file))
        throw Error("Missing scanned Multype column for " + asset + " " + row.pointer);
      const block = JSON.parse(String(row.raw));
      const signature = modifierSignature(block);
      const magnitude = (block.GameplayModifierInfo ?? block).ModifierMagnitude;
      const id = asset + ".json#" + row.pointer;
      const policy = String(row.policy ?? "");
      const ref = JSON.stringify([module, attribute, file]);
      const {
        ref: curveRef,
        curve,
        constant,
        conditions,
        regionalRef,
        regionalCurve,
        regionalConstant,
        evidence,
      } = context(asset, String(row.pointer), block);
      const bound = [...(rules.get(ref) ?? [])];
      const labels = unique([signature.requirement, ...conditions].filter((x): x is string => !!x));
      for (const rule of bound) {
        const flat = rule.stat === "flatAtk";
        const expected = flat ? rule.flatAmount : rule.pct;
        for (const e of evidence)
          for (const candidate of e.candidates.length ? e.candidates : [undefined]) {
            const points = candidate?.curve.Keys?.map((k) => k.Value) ?? [];
            const comparable =
              expected !== undefined &&
              points.length &&
              points.every((v) => Number.isFinite(v) && v === points[0]);
            const same =
              comparable &&
              Math.abs(Math.abs(points[0]!) * (flat ? 1 : 100) - Math.abs(expected!)) < 1e-5;
            classRows.push([
              rule.key,
              rule.stat,
              module,
              attribute,
              id,
              e.source,
              e.id,
              e.row,
              String(e.other ?? ""),
              candidate ? candidate.table + ".json" : "",
              JSON.stringify(points),
              expected ?? "",
              !comparable ? "Нет константы" : same ? "Совпадает параметр" : "Проверить параметр",
            ]);
          }
        const amount = constant === undefined ? undefined : constant * (flat ? 1 : 100);
        const regionalAmount =
          regionalConstant === undefined ? undefined : regionalConstant * (flat ? 1 : 100);
        const status =
          rule.conflict || rule.stat === "unknown"
            ? "Спорно"
            : !String(row.operation).endsWith("Additive")
              ? "Другая операция"
              : signature.calculator
                ? "Класс расчёта"
                : amount === undefined || expected === undefined
                  ? "Без константы"
                  : Math.abs(Math.abs(amount) - Math.abs(expected)) < 0.00001
                    ? "Совпадает абсолютная величина"
                    : regionalAmount !== undefined &&
                        Math.abs(Math.abs(regionalAmount) - Math.abs(expected)) < 0.00001
                      ? "Совпадает только Overseas"
                      : "Сверить величину";
        comparisons.push([
          rule.key,
          rule.stat,
          file,
          module,
          attribute,
          id,
          expected ?? "",
          amount === undefined ? "" : Number(amount.toFixed(8)),
          status,
          signature.calculator ?? curveRef,
          labels,
          regionalRef,
          regionalAmount === undefined ? "" : Number(regionalAmount.toFixed(8)),
        ]);
      }
      rows.push([
        file,
        id,
        module,
        attribute,
        String(row.operation ?? ""),
        magnitude?.MagnitudeCalculationType ?? "",
        magnitude ? JSON.stringify(magnitude) : "",
        policy,
        unique(bound.map((r) => r.key).sort()),
        unique((snapshot.owners[file] ?? []).map((o) => o.kind + "/" + o.id + "/" + o.slot)),
        signature.requirement ?? "",
        signature.table ?? "",
        signature.row ?? "",
        signature.kind === "ScalableFloat" ? (signature.scale ?? "") : "",
        signature.calculator ?? "",
        curveRef,
        constant ?? "",
        unique(conditions),
        regionalRef,
        regionalConstant ?? "",
        evidence.length ? JSON.stringify(evidence) : "",
      ]);
      fingerprints.set(
        id,
        createHash("sha256")
          .update(
            JSON.stringify([
              module,
              attribute,
              row.operation,
              row.raw,
              policy,
              curve,
              conditions,
              ...evidence,
              ...(regionalRef ? [regionalRef, regionalCurve] : []),
            ]),
          )
          .digest("hex"),
      );
    }
    if (!fingerprints.size) throw Error("No raw Multype modifiers to compare");
    return { rows, fingerprints, comparisons, classRows };
  } finally {
    scan.close();
  }
}

export function saveModifierComparison(
  file: string,
  dir: string,
  database: string,
  snapshot: Snapshot,
  db: BuffCatalog,
  root?: string,
) {
  const { rows, fingerprints, comparisons, classRows } = scanModifierRows(
    database,
    snapshot,
    db,
    root,
  );
  const previous = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : undefined;
  const { changes, index } = compareEffects(rows, previous?.index, undefined, fingerprints);
  fs.writeFileSync(path.join(dir, "modifier-audit.csv"), csv(rows));
  fs.writeFileSync(path.join(dir, "modifier-values.csv"), csv(comparisons));
  fs.writeFileSync(path.join(dir, "modifier-classes.csv"), csv(classRows));
  fs.writeFileSync(path.join(dir, "modifier-changes.csv"), csv(changes));
  const temp = file + "." + process.pid + ".tmp";
  fs.writeFileSync(temp, JSON.stringify({ version: db.version, index }) + "\n");
  fs.renameSync(temp, file);
  return {
    count: fingerprints.size,
    previous: previous?.version ?? null,
    changed: previous ? changes.length - 1 : null,
  };
}

export function saveComparison(
  file: string,
  { effects, dir }: { effects: EffectRows; dir: string },
  data: Data,
  db: BuffCatalog,
  database: string | undefined,
  snapshot: Snapshot,
  root?: string,
) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const raw = database
    ? saveModifierComparison(
        path.join(path.dirname(file), "modifier-index.json"),
        dir,
        database,
        snapshot,
        db,
        root,
      )
    : null;
  const slotEvidence = new Map<string, unknown>();
  const rulesBySlot = new Map<string, BuffRule[]>();
  for (const rule of Object.values(db.rules).flat()) {
    const group = rulesBySlot.get(rule.key) ?? [];
    group.push(rule);
    rulesBySlot.set(rule.key, group);
  }
  for (const slot of data.slots)
    slotEvidence.set(slot.key, [slot.parameters, slot.tip?.params, rulesBySlot.get(slot.key)]);

  const previous = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : undefined;
  const { index, changes } = compareEffects(effects, previous?.index, slotEvidence);
  fs.writeFileSync(path.join(dir, "changes.csv"), csv(changes));
  fs.writeFileSync(
    path.join(dir, "comparison.json"),
    JSON.stringify({
      version: db.version,
      previous: previous?.version ?? null,
      changed: previous ? changes.length - 1 : null,
      raw,
    }) + "\n",
  );
  const temp = file + "." + process.pid + ".tmp";
  fs.writeFileSync(temp, JSON.stringify({ version: db.version, index }) + "\n");
  fs.renameSync(temp, file);
}
