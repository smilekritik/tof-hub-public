"use client";
import { useEffect, useRef, useState } from "react";
import { gameAsset } from "@tof-hub/game-assets";
import { fillText } from "@/lib/i18n/text";
import { SectionHubCard } from "@/components/section-hub";
import { cumulativeDifference } from "../handbook/handbook-domain";
import { handbookHash, handbookHref } from "../handbook/handbook-sections";
import { ShareBar, useHandbookText } from "../handbook/sections/handbook-ui";
import type { HandbookMode, ItemCounts } from "../contracts/handbook";
import type { DatamineHubCopy } from "../hub-types";
import { Metric, Named, Status, Table, Tabs } from "./reference-parts";
import { useReferencePreview, useReferencePreviewAccess } from "./use-reference-preview";
import styles from "./reference-preview.module.css";

function Odds({ mode }: { mode: HandbookMode }) {
  const { t, pct, num } = useHandbookText(),
    src = useReferencePreview("gear", mode),
    data = src.data;
  if (!data) return <Status {...src} />;
  return (
    <>
      <div className={styles.explanation}>
        <h3>{t("Which stats roll on gear?", "Какие статы выпадают на гире?")}</h3>
        <p>
          {t("Chance per draw and its value range.", "Шанс одного выбора и диапазон его значения.")}
        </p>
      </div>
      <div className={styles.identity}>
        {data.icon && <img alt="" src={gameAsset(data.icon)} />}
        <div>
          <strong>{data.name}</strong>
          <small>
            {t("Example · gold", "Пример · золотое")} ·{" "}
            {data.variant || t("Base pool", "Базовый пул")}
          </small>
        </div>
      </div>
      <Table
        columns={[
          t("Stat", "Характеристика"),
          t("Per-draw chance", "Шанс за выбор"),
          t("Min–max", "Мин.–макс."),
        ]}
        rows={data.rows.map((r) => ({
          key: r.id,
          cells: [
            <Named key="stat" {...r} statType={r.type} />,
            <ShareBar
              key="chance"
              value={r.chance}
              max={data.rows[0]?.chance}
              label={pct(r.chance)}
            />,
            (r.percent ? pct(r.min) : num(r.min)) + "–" + (r.percent ? pct(r.max) : num(r.max)),
          ],
        }))}
      />
      <small>
        {fillText(
          t(
            "Showing the {0} most likely out of {1} · not the chance on the entire item",
            "Показаны {0} самых вероятных из {1} · не вероятность на всей вещи",
          ),
          [num(data.rows.length), num(data.total)],
        )}
      </small>
    </>
  );
}
function Suppressor({ mode }: { mode: HandbookMode }) {
  const { t, num, pct } = useHandbookText(),
    src = useReferencePreview("suppressor", mode),
    rows = src.data;
  const [picked, setPicked] = useState("");
  const row = rows?.find((r) => r.version === picked) || rows?.at(-1);
  if (!rows || !row) return <Status {...src} />;
  return (
    <>
      <div className={styles.explanation}>
        <h3>
          {t(
            "What does the next suppressor version give?",
            "Что даёт следующая версия супрессора?",
          )}
        </h3>
        <p>
          {t(
            "Choose a version: upgrade cost, requirements and bonus.",
            "Выбери версию: цена перехода, требования и бонус.",
          )}
        </p>
      </div>
      <div
        className={styles.versions}
        role="group"
        aria-label={t("Suppressor versions", "Версии супрессора")}
      >
        {rows.map((r) => (
          <button
            type="button"
            key={r.version}
            aria-pressed={row === r}
            onClick={() => setPicked(r.version)}
          >
            {r.icon && <img alt="" src={gameAsset(r.icon)} />} {r.version}
          </button>
        ))}
      </div>
      <div className={styles.summary}>
        <Metric name={t("Upgrade", "Переход")}>
          {row.previous || "—"} → {row.version}
        </Metric>
        <Metric
          name={
            mode === "mmo" ? t("Player level", "Уровень игрока") : t("Required CS", "Требуемый CS")
          }
        >
          {num(mode === "mmo" ? row.needLevel : row.needScore)}
        </Metric>
      </div>
      <div className={styles.two}>
        <Table
          title={t("Materials", "Ресурсы")}
          columns={[
            t("Material", "Материал"),
            t("This step", "За переход"),
            t("Total from start", "Всего с начала"),
          ]}
          rows={row.materials.map((r) => ({
            key: r.id,
            cells: [<Named key="m" {...r} />, num(r.step), num(r.total)],
          }))}
        />
        {mode === "gacha" ? (
          <Table
            title={t("Stats after upgrade", "Статы после перехода")}
            columns={[t("Stat", "Характеристика"), t("Value", "Значение"), t("Gain", "Прирост")]}
            rows={(row.stats ?? []).map((r) => ({
              key: r.key,
              cells: [
                <Named key="s" name={r.name} icon={r.icon} statType={r.key} />,
                num(r.value),
                r.delta === null ? (
                  "—"
                ) : (
                  <span className={styles.gain}>{(r.delta > 0 ? "+" : "") + num(r.delta)}</span>
                ),
              ],
            }))}
          />
        ) : (
          <Table
            title={t("Combat buff by enemy level", "Боевой баф по уровню врага")}
            columns={[t("Enemy Lv.", "Враг, ур."), t("Damage", "Урон"), t("Reduction", "Снижение")]}
            rows={(row.effects ?? []).map((r) => ({
              key: String(r.sourceIndex),
              cells: [
                r.minLevel <= 0 ? "≤ " + num(r.maxLevel) : num(r.minLevel) + "–" + num(r.maxLevel),
                <span className={styles.gain}>{"+" + pct(r.attackDamageMulti)}</span>,
                <span className={styles.gain}>{"−" + pct(r.beAttackedDamageReduceMulti)}</span>,
              ],
            }))}
          />
        )}
      </div>
    </>
  );
}
function Enhancement() {
  const { t, num } = useHandbookText(),
    src = useReferencePreview("enhancement"),
    data = src.data;
  const [range, setRange] = useState<[number, number | null]>([0, null]);
  const start = data?.levels.find((l) => l.level === range[0]) || data?.levels[0],
    end = data?.levels.find((l) => l.level === range[1]) || data?.levels.at(-1);
  if (!data || !start || !end) return <Status {...src} />;
  const costs: ItemCounts = cumulativeDifference(end.cumulative, start.cumulative);
  return (
    <>
      <div className={styles.explanation}>
        <h3>{t("Gear slot enhancement cost", "Стоимость усиления слота экипировки")}</h3>
        <p>
          {fillText(
            t(
              "One of {0} standard slots (e.g. helmet); excludes stars and augmentation.",
              "Один из {0} базовых слотов (например, шлем). Без звёзд и аугментации.",
            ),
            [data.count ? num(data.count) : "—"],
          )}
        </p>
      </div>
      <div className={styles.summary}>
        <div className={styles.range}>
          {[
            [true, start.level],
            [false, end.level],
          ].map(([from, v], index) => (
            <span className={styles.rangePart} key={String(from)}>
              {index === 1 ? <span aria-hidden="true">→</span> : null}
              <label>
                {from ? t("From", "С") : t("To", "До")}{" "}
                <select
                  value={String(v)}
                  onChange={(e) =>
                    setRange(from ? [+e.target.value, end.level] : [start.level, +e.target.value])
                  }
                >
                  {data.levels
                    .filter((l) => (from ? l.level < end.level : l.level > start.level))
                    .map((l) => (
                      <option value={l.level} key={l.level}>
                        +{l.level}
                      </option>
                    ))}
                </select>
              </label>
            </span>
          ))}
        </div>
        <Metric name={t("Required player level", "Требуемый уровень игрока")}>
          {num(end.needPlayerLevel)}
        </Metric>
        <Metric name={t("Gold to upgrade", "Золото за улучшение")}>{num(costs.Gold ?? 0)}</Metric>
      </div>
      <Table
        title={
          t("Materials for", "Материалы для перехода") + " +" + start.level + " → +" + end.level
        }
        columns={[t("Material", "Материал"), t("Quantity", "Количество")]}
        rows={data.materials
          .filter((m) => Number(costs[m.id]) > 0)
          .map((m) => ({ key: m.id, cells: [<Named key="m" {...m} />, num(costs[m.id]!)] }))}
      />
    </>
  );
}
function Brainfield({ chain, setChain }: { chain: number; setChain: (n: number) => void }) {
  const { t, num } = useHandbookText(),
    src = useReferencePreview("brainfield", "mmo"),
    data = src.data?.chains;
  const [pick, setPick] = useState(""),
    [rank, setRank] = useState(1);
  const g = data?.find((v) => v.index === chain) || data?.[0],
    node = g?.nodes.find((v) => v.id === pick) || g?.nodes[0],
    level = node?.levels.find((l) => l.level === rank) || node?.levels[0];
  if (!data || !g || !node || !level) return <Status {...src} />;
  const byId = new Map(g.nodes.map((n) => [n.id, n]));
  return (
    <>
      <div className={styles.row}>
        <div>
          <h3>{g.name}</h3>
          <p>
            {t("Select a neuron and level", "Выбери нейрон и уровень")} · {g.nodes.length}/{g.total}
          </p>
        </div>
        <label>
          {t("Chain", "Цепь")}{" "}
          <select
            value={g.index}
            onChange={(e) => {
              setChain(+e.target.value);
              setPick("");
              setRank(1);
            }}
          >
            {data.map((r) => (
              <option value={r.index} key={r.index}>
                {t("Chain", "Цепь")} {["I", "II", "III", "IV"][r.index] || r.index + 1}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className={styles.two}>
        <div
          className={styles.graph}
          role="group"
          aria-label={t("Attribute graph", "Граф атрибутов")}
        >
          <div>
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              {g.edges.map((e) => {
                const a = byId.get(e.from)!,
                  b = byId.get(e.to)!;
                return (
                  <line
                    key={e.from + e.to}
                    x1={a.x}
                    y1={a.y}
                    x2={b.x}
                    y2={b.y}
                    vectorEffect="non-scaling-stroke"
                    data-active={a === node || b === node}
                  />
                );
              })}
            </svg>
            {g.nodes.map((n) => (
              <button
                type="button"
                key={n.id}
                style={{ left: n.x + "%", top: n.y + "%" }}
                aria-label={n.name + " · " + n.id}
                title={n.name + " · " + n.id}
                aria-pressed={node === n}
                onClick={() => {
                  setPick(n.id);
                  setRank(1);
                }}
              >
                {n.icon && <img alt="" src={gameAsset(n.icon)} />}
              </button>
            ))}
          </div>
        </div>
        <div className={styles.node}>
          <strong>{node.name}</strong>
          <div className={styles.row}>
            <code>{node.id}</code>
            <label>
              {t("Lv.", "Ур.")}{" "}
              <select value={level.level} onChange={(e) => setRank(+e.target.value)}>
                {node.levels.map((l) => (
                  <option key={l.level} value={l.level}>
                    {l.level} / {node.max}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <Metric name={t("Gain at this level", "Прибавка этого уровня")}>
            +{num(level.value)}
          </Metric>
          <small>{t("Level cost", "Цена уровня")}</small>
          {level.materials.map((m) => (
            <div key={m.id} className={styles.row}>
              <Named
                name={src.data?.materials[m.id]?.name ?? m.id}
                icon={src.data?.materials[m.id]?.icon}
              />
              <b>{m.count == null ? "—" : num(m.count)}</b>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
type Section = "gear" | "suppressor" | "enhancement" | "brainfield";
export function HandbookCard({ copy }: { copy: DatamineHubCopy }) {
  const { t } = useHandbookText(),
    [mode, setMode] = useState<HandbookMode>("gacha"),
    [section, setSection] = useState<Section>("gear"),
    [chain, setChain] = useState(0);
  const { locale, peek, preload } = useReferencePreviewAccess();
  type Selection = { section: Section; mode: HandbookMode };
  const [pending, setPending] = useState<Selection | null>(null),
    [failed, setFailed] = useState<Selection | null>(null);
  const serial = useRef(0);
  const currentLocale = useRef(locale);
  currentLocale.current = locale;
  useEffect(() => {
    serial.current += 1;
    setPending(null);
    setFailed(null);
    return () => {
      serial.current += 1;
    };
  }, [locale]);
  const forMode = (value: HandbookMode): Section =>
    section === "enhancement" || section === "brainfield"
      ? value === "mmo"
        ? "brainfield"
        : "enhancement"
      : section;
  const onIntent = (target: Selection) => {
    void preload(target.section, target.mode).catch(() => undefined);
  };
  const choose = (target: Selection) => {
    const id = ++serial.current;
    function commit() {
      setMode(target.mode);
      setSection(target.section);
      setPending(null);
      setFailed(null);
    }
    if (peek(target.section, target.mode)) {
      commit();
      return;
    }
    // Deliberate switches are atomic: until the correct locale/mode data is ready,
    // the previous selection and its numbers remain visible.
    setPending(target);
    setFailed(null);
    preload(target.section, target.mode).then(
      () => {
        if (serial.current === id && currentLocale.current === locale) commit();
      },
      () => {
        if (serial.current === id && currentLocale.current === locale) {
          setPending(null);
          setFailed(target);
        }
      },
    );
  };
  const href = handbookHref(
    mode,
    section === "gear"
      ? handbookHash("random-stats", "chances")
      : section === "suppressor"
        ? handbookHash("suppressor", mode === "mmo" ? "combat-buff" : "stats")
        : section === "enhancement"
          ? handbookHash("enhancement", "cost")
          : handbookHash("brainfield", String(chain)),
  );
  const action = {
    gear: t("All stat chances", "Все шансы и диапазоны"),
    suppressor: t("All versions and costs", "Все версии и стоимость"),
    enhancement: t("All enhancement costs", "Все уровни и затраты"),
    brainfield: t("Brainfield guide", "Открыть Brainfield"),
  }[section];
  return (
    <SectionHubCard
      id="handbook"
      href={href}
      title={t("Game handbook", "Игровое пособие")}
      description={t(
        "Gear, progression and character systems.",
        "Экипировка, прогрессия и системы персонажа.",
      )}
      actionLabel={action}
      actionNote={
        section === "gear"
          ? t("All pools and qualities", "Полные пулы и качества")
          : section === "suppressor"
            ? t("Cost from previous version", "Цена от предыдущей версии")
            : section === "brainfield"
              ? t("Attribute links; skills not shown", "Связи атрибутов, не учтённые навыки")
              : undefined
      }
    >
      <div className={styles.preview} data-handbook-example={section}>
        <div className={styles.controls}>
          <Tabs<Section>
            label={copy.handbookTitle}
            value={section}
            onChange={(value) => choose({ section: value, mode })}
            onIntent={(value) => onIntent({ section: value, mode })}
            pending={pending?.mode === mode ? pending.section : undefined}
            choices={[
              ["gear", t("Gear stats", "Статы гира")],
              ["suppressor", t("Suppressor", "Супрессор")],
              mode === "mmo"
                ? ["brainfield", "Brainfield"]
                : ["enhancement", t("Enhancement", "Усиление")],
            ]}
          />
          <Tabs<HandbookMode>
            label={t("Game mode", "Режим игры")}
            choices={[
              ["gacha", "Gacha"],
              ["mmo", "MMO"],
            ]}
            value={mode}
            onChange={(value) => choose({ section: forMode(value), mode: value })}
            onIntent={(value) => onIntent({ section: forMode(value), mode: value })}
            pending={pending && pending.mode !== mode ? pending.mode : undefined}
          />
        </div>
        {pending ? (
          <span className="sr-only" role="status">
            {t("Loading…", "Загрузка…")}
          </span>
        ) : null}
        {failed ? (
          <span className={styles.switchError} role="status">
            {t("Data unavailable.", "Данные недоступны.")}{" "}
            <button type="button" onClick={() => choose(failed)}>
              {t("Retry", "Повторить")}
            </button>
          </span>
        ) : null}
        {section === "gear" ? (
          <Odds mode={mode} />
        ) : section === "suppressor" ? (
          <Suppressor mode={mode} />
        ) : section === "enhancement" ? (
          <Enhancement />
        ) : (
          <Brainfield chain={chain} setChain={setChain} />
        )}
      </div>
    </SectionHubCard>
  );
}
