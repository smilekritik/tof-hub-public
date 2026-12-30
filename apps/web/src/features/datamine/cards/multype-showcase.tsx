"use client";
import { useState } from "react";
import Link from "next/link";
import { gameAsset } from "@tof-hub/game-assets";
import { SectionHubCard } from "@/components/section-hub";
import type { DatamineHubCopy } from "../hub-types";
import { useHandbookText } from "../handbook/sections/handbook-ui";
import type { MultypePreview } from "./multype-preview-data";
import { Status, Tabs } from "./reference-parts";
import { useReferencePreview } from "./use-reference-preview";
import styles from "./reference-preview.module.css";

function href(main = "", sub = "", file = "") {
  const query = new URLSearchParams({ mode: "datamined" });
  if (main) query.set("main", main);
  if (sub) query.set("sub", sub);
  if (file) query.set("q", file.replace(/\.json$/i, ""));
  return "/datamine/multype/?" + query.toString();
}
function useCounts() {
  const { t, num } = useHandbookText();
  const suffix = (n: number, singular: string, plural: string, forms: [string, string, string]) => {
    const one = n % 10 === 1 && n % 100 !== 11,
      few = n % 10 >= 2 && n % 10 <= 4 && !(n % 100 >= 12 && n % 100 <= 14);
    return `${num(n)} ${t(n === 1 ? singular : plural, forms[one ? 0 : few ? 1 : 2])}`;
  };
  return {
    files: (n: number) => suffix(n, "file", "files", ["файл", "файла", "файлов"]),
    columns: (n: number) => suffix(n, "column", "columns", ["столбец", "столбца", "столбцов"]),
    groups: (n: number) => suffix(n, "group", "groups", ["группа", "группы", "групп"]),
  };
}
function Factor({
  entry,
  others,
  onChange,
  attribute,
}: {
  entry: MultypePreview["attributes"][number]["groups"][number];
  others: MultypePreview["attributes"][number]["groups"];
  onChange: (id: string) => void;
  attribute: string;
}) {
  const { t } = useHandbookText(),
    { files } = useCounts();
  return (
    <div className={styles.factor}>
      <div className={styles.factorTop}>
        <select
          aria-label={t("Choose group", "Выбрать группу")}
          value={entry.main}
          onChange={(e) => onChange(e.target.value)}
        >
          {others.map((group) => (
            <option key={group.main} value={group.main}>
              {group.label}
            </option>
          ))}
        </select>
        <Link
          prefetch={false}
          href={href(entry.main, attribute)}
          title={`${entry.main} · ${attribute}`}
        >
          {files(entry.count)} ›
        </Link>
      </div>
      <div className={styles.expression}>
        <span>(</span>
        <div className={styles.operands}>
          {entry.examples.map((e, i) => (
            <span key={e.id} className={styles.operandWrap}>
              {i > 0 ? <b aria-label={t("Plus", "Плюс")}>+</b> : null}
              <Link
                className={!e.name ? styles.rawOperand : undefined}
                prefetch={false}
                title={e.id}
                href={href(entry.main, attribute, e.id)}
              >
                {e.name || e.id}
              </Link>
            </span>
          ))}
        </div>
        <span>)</span>
      </div>
      <small className={styles.factorNote}>
        {entry.examples.length > 1
          ? t("Add within the group", "Складываются в своей группе")
          : t("One file in this group", "Один файл в группе")}
      </small>
    </div>
  );
}
export function MultypeShowcase({ copy }: { copy: DatamineHubCopy }) {
  const { t, num, locale } = useHandbookText(),
    counts = useCounts(),
    src = useReferencePreview("multype"),
    data = src.data;
  const [mode, setMode] = useState<"groups" | "buff">("groups"),
    [attr, setAttr] = useState(""),
    [left, setLeft] = useState(""),
    [right, setRight] = useState(""),
    [buff, setBuff] = useState(""),
    [page, setPage] = useState(0);
  const a = data?.attributes.find((v) => v.id === attr) || data?.attributes[0],
    b = data?.buffs.find((v) => v.id === buff) || data?.buffs[0];
  const first = a?.groups.find((g) => g.main === (left || a.left)) || a?.groups[0];
  const second =
    a?.groups.find((g) => g !== first && g.main === (right || a.right)) ||
    a?.groups.find((g) => g !== first);
  const pages = Math.max(1, Math.ceil((b?.groups.length || 0) / 4)),
    perPage = Math.ceil((b?.groups.length || 0) / pages),
    currentPage = Math.min(page, pages - 1),
    scan = data?.scan;
  const guide = (
    <Link prefetch={false} className={styles.goldLink} href="/datamine/multype/guide/">
      {t("Stacking guide", "Подробнее о множителях")} →
    </Link>
  );
  return (
    <SectionHubCard
      id="multype"
      title={t("Multiplicative buffs", "Мультипликативные баффы")}
      description={t(
        "See how effects combine and locate individual buffs.",
        "Посмотри, как складываются эффекты и где находится конкретный бафф.",
      )}
      href={
        mode === "groups" && a
          ? href("", a.id)
          : mode === "buff" && b
            ? href("", "", b.id)
            : "/datamine/multype/"
      }
      actionLabel={t("Open Multype", "Открыть Multype")}
      actionNote={
        scan?.gameVersion
          ? [
              `${t("Client scan", "Скан клиента")} ${scan.gameVersion}`,
              scan.generatedAt &&
                new Intl.DateTimeFormat(locale, {
                  year: "numeric",
                  month: "short",
                  day: "numeric",
                  timeZone: "UTC",
                }).format(new Date(scan.generatedAt)),
            ]
              .filter(Boolean)
              .join(" · ")
          : undefined
      }
    >
      <div className={styles.preview} data-multype-example={mode}>
        {data && a && first && second && b ? (
          <>
            <Tabs
              label={copy.multypeTitle}
              value={mode}
              choices={[
                ["groups", t("How buffs stack", "Как стакаются баффы")],
                ["buff", t("Find a buff group", "Найти группу баффа")],
              ]}
              onChange={setMode}
            />
            {mode === "groups" ? (
              <>
                <div
                  className={styles.attr}
                  role="group"
                  aria-label={t("Attribute", "Характеристика")}
                >
                  {data.attributes.map((v) => (
                    <button
                      type="button"
                      key={v.id}
                      aria-pressed={a === v}
                      aria-label={v.label}
                      title={`${v.label} · ${v.id}`}
                      data-has-icon={Boolean(v.icon)}
                      onClick={() => {
                        setAttr(v.id);
                        setLeft("");
                        setRight("");
                      }}
                    >
                      {v.icon ? <img alt="" src={gameAsset(v.icon)} /> : null}
                      <span>{v.label}</span>
                    </button>
                  ))}
                </div>
                <div className={styles.panel}>
                  <div className={styles.exampleHead}>
                    <div>
                      <h3>{t("One multiplier per group", "Один множитель на группу")}</h3>
                      <p>
                        {t(
                          "Active effects in one group add. Separate group multipliers multiply.",
                          "Активные эффекты одной группы складываются. Группы перемножаются.",
                        )}
                      </p>
                    </div>
                    <Link
                      prefetch={false}
                      className={`${styles.goldLink} ${styles.fullTable}`}
                      href={href("", a.id)}
                      title={a.id}
                    >
                      {t("Full table", "Полная таблица")} ›
                    </Link>
                  </div>
                  <div className={styles.formula}>
                    <Factor
                      entry={first}
                      others={a.groups.filter((g) => g !== second)}
                      onChange={setLeft}
                      attribute={a.id}
                    />
                    <div className={styles.multiply} aria-label={t("Multiply", "Умножение")}>
                      <b>×</b>
                      <small>{t("between groups", "между группами")}</small>
                    </div>
                    <Factor
                      entry={second}
                      others={a.groups.filter((g) => g !== first)}
                      onChange={setRight}
                      attribute={a.id}
                    />
                  </div>
                  <div className={styles.formulaCaption}>
                    <span>
                      {t(
                        "Structure illustration, not a damage calculation. Effects may have activation conditions.",
                        "Иллюстрация структуры, а не расчёт урона. Эффекты могут иметь условия активации.",
                      )}
                    </span>
                    {guide}
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className={styles.buffControl}>
                  <label>
                    {t("Choose buff", "Выбрать бафф")}{" "}
                    <select
                      value={b.id}
                      onChange={(e) => {
                        setBuff(e.target.value);
                        setPage(0);
                      }}
                    >
                      {data.buffs.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.name || v.id}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className={styles.buffMeta}>
                    {counts.columns(b.groups.length)}
                    {pages > 1 ? (
                      <div
                        role="group"
                        aria-label={t("Membership pages", "Страницы связей")}
                        className={styles.pager}
                      >
                        <button
                          type="button"
                          aria-label={t("Previous page", "Предыдущая страница")}
                          disabled={currentPage === 0}
                          onClick={() => setPage(currentPage - 1)}
                        >
                          ‹
                        </button>
                        <span>
                          {currentPage + 1} / {pages}
                        </span>
                        <button
                          type="button"
                          aria-label={t("Next page", "Следующая страница")}
                          disabled={currentPage >= pages - 1}
                          onClick={() => setPage(currentPage + 1)}
                        >
                          ›
                        </button>
                      </div>
                    ) : null}
                  </div>
                </div>
                <div className={styles.buffHead}>
                  <strong>{b.name === b.id ? t("Unrenamed", "Без подписи") : b.name}</strong>
                  <code>{b.id}</code>
                </div>
                <div className={styles.buffMatrix}>
                  <div className={styles.membersHead}>
                    <span>{t("Group", "Группа")}</span>
                    <span>{t("Attribute", "Множитель")}</span>
                    <span>{t("Files in column", "Файлов в столбце")}</span>
                  </div>
                  <div className={styles.members}>
                    {b.groups.slice(currentPage * perPage, (currentPage + 1) * perPage).map((g) => {
                      const label =
                        g.subLabel !== g.sub
                          ? g.subLabel
                          : data.attributes.find((v) => v.id === g.sub)?.label || g.sub;
                      return (
                        <Link
                          key={g.main + g.sub}
                          prefetch={false}
                          href={href(g.main, g.sub, b.id)}
                          title={`${g.main} · ${g.sub}`}
                        >
                          <b>{g.label}</b>
                          <span>
                            <b>{label}</b>
                            {label !== g.sub ? <code>{g.sub}</code> : null}
                          </span>
                          <b className={styles.memberCount}>{num(g.count)} ›</b>
                        </Link>
                      );
                    })}
                  </div>
                </div>
                <div className={styles.formulaCaption}>
                  <span>
                    {t(
                      "A buff can belong to multiple columns. Counts refer to files, not buff strength.",
                      "Бафф может входить в несколько столбцов. Числа показывают файлы, не величину баффа.",
                    )}
                  </span>
                  {guide}
                </div>
              </>
            )}
            <div className={styles.totals}>
              <small>
                {counts.groups(data.counts.groups)} · {counts.columns(data.counts.columns)} ·{" "}
                {counts.files(data.counts.files)}
              </small>
              <small
                title={t(
                  "One file may appear in multiple columns",
                  "Один файл может встречаться в нескольких столбцах",
                )}
              >
                {num(data.counts.entries)} {t("entries", "вхождений")}
              </small>
            </div>
          </>
        ) : (
          <Status {...src} />
        )}
      </div>
    </SectionHubCard>
  );
}
