import { Fragment, useMemo, useState, type ReactNode } from "react";
import { CatalogSearch, Collapsible, FilterChip, GameRichText, Modal } from "@tof-hub/ui";
import { localized } from "@tof-hub/i18n";
import type { BuffCatalog, BuffLine } from "@tof-hub/game-domain";
import { useLocale } from "@/lib/i18n";
import { localeText } from "@/lib/i18n/text";
import type { BuildCatalog } from "../build/types";
import {
  attributeLabel,
  CATEGORY_RENAMES,
  categoryLabel,
} from "../datamine/multype/multype-labels";
import { label, sourceIcon, Thumb } from "./equipment";
import {
  isProtection,
  teamCatalog,
  teamRows,
  sourceTypes,
  type SourceType,
  type TeamRule as Rule,
} from "./team-catalog";
import s from "./team-effects.module.css";

type Props = {
  cat: BuildCatalog;
  db: BuffCatalog;
  inset: number;
  onClose: () => void;
  stats: Record<BuffLine["rule"]["stat"], string>;
  elements: Record<string, string>;
  fileList: (files: string[], links?: Rule["links"]) => ReactNode;
  reviewNote: (rule: Rule) => string;
};
export function TeamEffects({
  cat,
  db,
  inset,
  onClose,
  stats,
  elements,
  fileList,
  reviewNote,
}: Props) {
  const { locale } = useLocale(),
    t = localeText(locale);
  const [query, search] = useState("");
  const [kind, filter] = useState<"all" | "defense" | SourceType>("all");
  const defense = kind === "defense";
  const [element, choose] = useState("all");
  const [common, include] = useState(true);
  const [role, setRole] = useState("");
  const [open, expand] = useState("");
  const [rank, setRank] = useState(3);
  const [oldest, reverse] = useState(false);
  const catalog = useMemo(() => teamCatalog(cat, db, oldest), [cat, db, oldest]);
  const entries = useMemo(
    () =>
      teamRows(
        catalog.filter(({ rule }) => isProtection(rule) === defense),
        rank,
      ),
    [catalog, defense, rank],
  );
  function resetFilters() {
    search("");
    setRole("");
    choose("all");
    include(true);
    expand("");
  }
  const names = {
    all: t("All", "Все"),
    weapon: t("Weapons", "Оружие"),
    matrix: t("Matrices", "Матрицы"),
    trait: t("Traits", "Трейты"),
    relic: t("Relics", "Реликвии"),
    reaction: t("Reactions", "Реакции"),
  };
  const roles = { dps: t("DPS", "ДД"), tank: t("Tank", "Танк"), benediction: t("Healer", "Хил") };
  const title = t("Team buffs", "Баффы команды");
  const sign = (r: Rule) =>
    isProtection(r) || r.stat === "shred" || r.stat === "critShred" ? "−" : "+";
  const amount = (r: Rule) => {
    if (r.stat === "flatAtk") return "+" + (r.flatAmount ?? r.flatCap ?? 0).toLocaleString(locale);
    return (
      sign(r) + Number(((r.copyBasePct ?? 0) + (r.pct + (r.reaction?.teamBonus ?? 0)) * (r.stacks ?? 1)).toFixed(3)) + "%"
    );
  };
  const exactOwner = cat.weapons.find((w) =>
    [w.name.en, w.name.ru, w.weapon.en, w.weapon.ru, w.id].some(
      (n) => n?.toLowerCase() === query.trim().toLowerCase(),
    ),
  );
  const selected = element !== "all" && element !== "general";
  const rows = entries.flatMap((entry, index) => {
    const { kind: type, source, effects, providers, rule: r } = entry;
    const scope = r.elements ?? [];
    const general = !scope.length || Object.keys(elements).every((e) => scope.includes(e));
    if (
      (element === "general" && !general) ||
      (selected && !(general ? common : scope.includes(element)))
    )
      return [];
    const people = providers.filter((w) => !role || w.role === role);
    if ((role && !people.length) || (exactOwner && !people.includes(exactOwner))) return [];
    const first = people[0];
    const who = people.map((w) => localized(w.name, locale));
    const name = r.reaction ? localized(r.reaction, locale) : label(cat, source, locale);
    const details = r.teamStage && r.stageText ? r.stageText : r;
    const links = effects.flatMap(
      ({ rule }) => (rule.teamStage && rule.stageText ? rule.stageText : rule).links ?? [],
    );
    const refs = [...new Set(links?.map((l) => l[2]))];
    const moduleNames = [
      ...new Set(
        links?.map(([module, attribute]) =>
          CATEGORY_RENAMES.subRenames[module + "::" + attribute]
            ? attributeLabel(module, attribute, locale)
            : categoryLabel(module, locale),
        ),
      ),
    ].join(" · ");
    const roleItems = cat.roleResonances.items.filter((item) =>
      [r.role ?? []].flat().includes(item.id),
    );
    const bonuses = effects.map(({ rule, ranks }) => ({
      rule,
      ranks,
      stat:
        rule.stat === "enemyDamage"
          ? t("Damage dealt", "Наносимый урон")
          : rule.stat === "incomingDamage"
            ? t("Damage taken", "Получаемый урон")
            : stats[rule.previewCopies ? "final" : rule.stat],
    }));
    const choice =
      r.selection &&
      [...(first?.selectableSkills ?? []), ...(first?.selectableModes ?? [])].find(
        (o) => o.id === r.selection,
      );
    const activation =
      r.activation === "skill"
        ? t("Skill", "Навык")
        : r.activation === "discharge"
          ? t("Discharge", "Разрядка")
          : "";
    const triggers = [
      ...new Set(
        [
          activation,
          r.skillName && localized(r.skillName, locale),
          choice && localized(choice.name, locale),
        ].filter(Boolean),
      ),
    ];
    const stage = r.teamStage
      ? t("Synesthesia", "Синтез") + " S" + r.teamStage
      : type === "matrix"
        ? source.split("/")[2]
        : type === "relic"
          ? "R" + (r.from ?? 0)
          : type === "weapon" && (r.from || r.until || r.key.endsWith("/A0"))
            ? "A" + (r.from ?? 0)
            : "";
    const meta =
      type === "matrix"
        ? names.matrix + " · " + rank + "★"
        : [
            type === "weapon"
              ? t("Weapon", "Оружие")
              : type === "trait"
                ? t("Trait", "Трейт")
                : type === "relic"
                  ? t("Relic", "Реликвия")
                  : names[type],
            stage,
            r.until && "–" + (type === "relic" ? "R" : "A") + (r.until - 1),
          ]
            .filter(Boolean)
            .join(" · ")
            .replace(" · –", "–");
    const effect = locale === "ru" ? details.ru : details.en;
    const setName =
      type === "matrix" ? cat.matrices.find((m) => m.id === source.split("/")[1])?.name : undefined;
    const target = r.copyBasePct !== undefined
      ? t("Owner", "Владелец") + " · " + stage + "+"
      : r.previewCopies
      ? t("Unconfirmed", "Не подтверждено")
      : ["taken", "critShred", "shred", "enemyAtk", "enemyDamage"].includes(r.stat)
        ? t("Enemy", "Противник")
        : r.recipientRoles
          ? t("Linked ally", "Связанный союзник")
          : r.othersOnly
            ? t("Allies", "Союзники")
            : t("Team", "Команда");
    const searchText = [
      name,
      stage,
      setName?.en,
      setName?.ru,
      meta,
      ...bonuses.map((b) => b.stat),
      ...triggers,
      ...(r.requires ?? []).map((key) => label(cat, "weapon/" + key, locale)),
      target,
      details.en,
      details.ru,
      moduleNames,
      source,
      ...refs,
      ...people.flatMap((w) => [w.name.en, w.name.ru, w.weapon.en, w.weapon.ru]),
      ...roleItems.map((item) => localized(item.name, locale)),
      ...scope.map((e) => elements[e]),
    ]
      .join(" ")
      .toLowerCase();
    if (
      !exactOwner &&
      !query
        .toLowerCase()
        .trim()
        .split(/\s+/)
        .every((q) => searchText.includes(q))
    )
      return [];
    return [
      {
        id: "team-effect-" + index,
        r,
        type,
        name: type === "matrix" ? [who[0] ?? name, stage].join(" ") : name,
        setTitle: setName && localized(setName, locale),
        bonuses,
        triggers,
        scope,
        general,
        target,
        first,
        who,
        meta,
        source,
        refs,
        links,
        moduleNames,
        roleItems,
        effect,
      },
    ];
  });
  const matches = rows.filter((row) => defense || kind === "all" || row.type === kind);
  return (
    <Modal
      appearance="tool"
      isOpen
      onClose={onClose}
      viewportTopInset={inset}
      size="full"
      ariaLabel={title}
      className={"info-ui " + s.panel}
    >
      <Modal.Header>
        <Modal.Title>
          {title}
          <span className={s.total} aria-live="polite">
            {matches.length} / {entries.length}
          </span>
        </Modal.Title>
      </Modal.Header>
      <Modal.Controls className={s.controls}>
        <div className={s.line}>
          <div className={s.search}>
            <CatalogSearch
              placeholder={t("Character, equipment or effect…", "Персонаж, предмет или эффект…")}
              clearAriaLabel={t("Clear search", "Очистить поиск")}
              value={query}
              onChange={search}
              debounceMs={80}
            />
          </div>
          <div className={s.options}>
            {(["all", ...sourceTypes] as const).map((k) => (
              <FilterChip
                key={k}
                variant="yellow"
                value={k}
                active={kind === k}
                onClick={() => {
                  if (defense) resetFilters();
                  filter(k);
                  if (k === "relic") setRole("");
                }}
              >
                {names[k]}
              </FilterChip>
            ))}
            <button
              type="button"
              className={s.defense}
              aria-pressed={defense}
              onClick={() => {
                resetFilters();
                filter(defense ? "all" : "defense");
              }}
            >
              <svg
                aria-hidden="true"
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinejoin="round"
                strokeLinecap="round"
              >
                <path d="M12 2 3.5 5.5V11c0 5.4 4.5 9 8.5 11 4-2 8.5-5.6 8.5-11V5.5Z" />
                <path d="M8.5 11.5h7" />
              </svg>
              {t("Damage reduction", "Снижение урона")}
            </button>
          </div>
        </div>
        <div className={s.line}>
          <div className={s.options} role="group" aria-label={t("Buff element", "Стихия эффекта")}>
            {["all", "general", ...Object.keys(elements)].map((key) => (
              <button
                type="button"
                key={key}
                className={s.element}
                aria-pressed={element === key}
                title={elements[key]}
                aria-label={elements[key]}
                onClick={() => choose(key)}
              >
                {key === "all" ? (
                  t("All elements", "Все стихии")
                ) : key === "general" ? (
                  t("General", "Общие")
                ) : (
                  <Thumb src={cat.elementIcons[key]?.icon} />
                )}
              </button>
            ))}
          </div>
          {selected && (
            <button
              type="button"
              className={s.include}
              role="switch"
              aria-checked={common}
              onClick={() => include(!common)}
            >
              {t("Include general", "Включить общие")}
            </button>
          )}
          {kind !== "relic" && (
            <div className={s.options} role="group" aria-label={t("Weapon role", "Роль оружия")}>
              {Object.entries(roles).map(([id, name]) => (
                <button
                  className={s.element}
                  type="button"
                  key={id}
                  aria-pressed={role === id}
                  onClick={() => setRole(role === id ? "" : id)}
                >
                  <Thumb
                    src={
                      cat.roleResonances.items.find(
                        (x) => x.id === (id === "benediction" ? "healer" : id),
                      )?.icon
                    }
                  />
                  {name}
                </button>
              ))}
            </div>
          )}
          {(kind === "matrix" || kind === "all" || defense) && (
            <div className={s.options} role="group" aria-label={t("Matrix stars", "Звёзды матриц")}>
              <span>{names.matrix}</span>
              {[0, 1, 2, 3].map((n) => (
                <button
                  key={n}
                  className={s.rank}
                  type="button"
                  onClick={() => setRank(n)}
                  aria-pressed={n === rank}
                >
                  {n}★
                </button>
              ))}
            </div>
          )}
        </div>
      </Modal.Controls>
      <Modal.Body className={s.body}>
        <table className={s.table}>
          <thead>
            <tr>
              <th aria-sort={oldest ? "ascending" : "descending"}>
                <button
                  type="button"
                  onClick={() => {
                    expand("");
                    reverse(!oldest);
                  }}
                >
                  {t("Source", "Источник")}{" "}
                  <span>
                    {oldest ? t("Oldest first ↑", "Старые ↑") : t("Newest first ↓", "Новые ↓")}
                  </span>
                </button>
              </th>
              <th>{t("Effect", "Эффект")}</th>
              <th>{t("Applies to", "Получатель")}</th>
              <th>{t("Activation & requirements", "Условия действия")}</th>
            </tr>
          </thead>
          <tbody>
            {matches.map(
              ({
                id,
                r,
                type,
                name,
                setTitle,
                bonuses,
                triggers,
                scope,
                general,
                target,
                first,
                who,
                meta,
                source,
                refs,
                links,
                moduleNames,
                roleItems,
                effect,
              }) => {
                const uncertain = r.conflict || r.stat === "unknown";
                const details = r.original ?? r;
                const opened = open === id;
                const icon = sourceIcon(cat, source, type === "reaction" ? r.skillIcon : undefined);
                const secondary =
                  type === "weapon" && first
                    ? localized(first.weapon, locale)
                    : type === "matrix"
                      ? setTitle
                      : undefined;
                const stacking = r.copyBasePct !== undefined
                  ? reviewNote(r)
                  : r.reaction
                  ? t(
                      "Fusion replaces Grievous. Reapplication refreshes the effect.",
                      "Слияние заменяет тяжёлую рану. Повторное наложение обновляет эффект.",
                    )
                  : r.simultaneous
                    ? t("Simultaneous uses add together.", "Одновременные применения складываются.")
                    : r.perOwner
                      ? t("Stacks across different owners.", "Складывается от разных владельцев.")
                      : t(
                          "Only one copy of this effect counts.",
                          "Повтор этого эффекта учитывается один раз.",
                        );
                return (
                  <Fragment key={id}>
                    <tr
                      className={s.row}
                      data-open={opened}
                      onClick={() => expand(opened ? "" : id)}
                    >
                      <td>
                        <button
                          className={s.name}
                          type="button"
                          aria-expanded={opened}
                          aria-controls={opened ? id : undefined}
                        >
                          <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12">
                            <path
                              d="m4 2 4 4-4 4"
                              stroke="currentColor"
                              strokeWidth="1.4"
                              fill="none"
                            />
                          </svg>
                          {icon && (
                            <span className={s.icon} data-kind={type}>
                              <Thumb src={icon} />
                            </span>
                          )}
                          <span>
                            <strong>{name}</strong>
                            {secondary && <small>{secondary}</small>}
                            <small>{meta}</small>
                          </span>
                        </button>
                      </td>
                      <td>
                        {bonuses.map(({ rule: r, stat }) => (
                          <div key={r.stat} className={s.bonus}>
                            <div className={s.amount}>
                              <b>{uncertain ? t("Unverified", "Без расчёта") : amount(r)}</b>
                              {!uncertain && r.stacks && (
                                <small>
                                  {r.copyBasePct !== undefined && `${r.copyBasePct}% + `}{r.pct}% × {r.stacks}
                                </small>
                              )}
                            </div>
                            {stat}
                            {r.upgrade && (
                              <small>
                                A{r.upgrade.at} · {amount({ ...r, stacks: r.upgrade.stacks })}
                              </small>
                            )}
                            {r.baseAtkPerPercent || r.flatCap ? (
                              <small>{t("At cap", "На максимуме")}</small>
                            ) : null}
                            {r.stat === "shred" && r.pct > db.caps.enemyResistanceReduction && (
                              <small>
                                {t("Cap", "Лимит")} {db.caps.enemyResistanceReduction}%
                              </small>
                            )}
                          </div>
                        ))}
                      </td>
                      <td>
                        {target}
                        {r.teamUnverified && <small>{t("Team benefit unconfirmed", "Эффект для команды не подтверждён")}</small>}
                        <small className={s.scope}>
                          {general
                            ? t("All elements", "Все стихии")
                            : scope.map((el) => (
                                <span key={el} title={elements[el]}>
                                  <Thumb src={cat.elementIcons[el]?.icon} />
                                  {elements[el]}
                                </span>
                              ))}
                        </small>
                      </td>
                      <td>
                        <div className={s.require}>
                          {roleItems.map((item) => (
                            <span key={item.id}>
                              <Thumb src={item.icon} />
                              {localized(item.name, locale)}
                            </span>
                          ))}
                          {r.resonance && (
                            <span>
                              {t("Resonance", "Резонанс")} · {elements[r.resonance]}
                            </span>
                          )}
                          {r.requires?.map((key) => (
                            <span
                              key={key}
                              className={s.weapon}
                              title={t("Required weapon", "Нужное оружие")}
                            >
                              <Thumb src={sourceIcon(cat, "weapon/" + key)} />
                              {label(cat, "weapon/" + key, locale)}
                            </span>
                          ))}
                          {triggers.map((text) => (
                            <span key={text} className={s.trigger}>
                              {text}
                            </span>
                          ))}
                        </div>
                        <div className={s.quote}>
                          {effect ? (
                            <GameRichText
                              text={effect}
                              rank={type === "matrix" ? rank : undefined}
                            />
                          ) : (
                            reviewNote(r) || t("See source", "См. источник")
                          )}
                        </div>
                      </td>
                    </tr>
                    <tr className={s.detail} aria-hidden={!opened}>
                      <td colSpan={4}>
                        <Collapsible open={opened} id={id}>
                          {() => (
                            <div className={s.inside}>
                              <section>
                                <strong>
                                  {moduleNames || bonuses.map((b) => b.stat).join(" · ")}
                                </strong>
                                <p>
                                  {defense || uncertain
                                    ? t("Excluded from the result.", "Не входит в итог.")
                                    : stacking}
                                </p>
                                {type === "reaction" && <p>{who.join(" · ")}</p>}
                                {bonuses.map(
                                  ({ rule, ranks, stat }) =>
                                    ranks.size > 1 && (
                                      <div key={rule.stat} className={s.ladder}>
                                        {bonuses.length > 1 && <strong>{stat}</strong>}
                                        {[...ranks]
                                          .sort(([a], [b]) => a - b)
                                          .map(([n, rule]) => (
                                            <span key={n} data-current={n === rank}>
                                              {n}★ <b>{amount(rule)}</b>
                                            </span>
                                          ))}
                                      </div>
                                    ),
                                )}
                                {r.original &&
                                  !r.teamStage &&
                                  effect !== (locale === "ru" ? details.ru : details.en) && (
                                    <GameRichText
                                      text={locale === "ru" ? details.ru : details.en}
                                      rank={type === "matrix" ? rank : undefined}
                                    />
                                  )}
                                {r.copyBasePct === undefined && reviewNote(r) && <p>{reviewNote(r)}</p>}
                              </section>
                              {fileList(refs, links)}
                            </div>
                          )}
                        </Collapsible>
                      </td>
                    </tr>
                  </Fragment>
                );
              },
            )}
          </tbody>
        </table>
        {!matches.length && (
          <div className={s.empty}>
            {t("No matching team effects", "Нет подходящих командных эффектов")}
            <button
              type="button"
              onClick={() => {
                resetFilters();
                if (!defense) filter("all");
              }}
            >
              {t("Reset filters", "Сбросить фильтры")}
            </button>
          </div>
        )}
      </Modal.Body>
    </Modal>
  );
}
