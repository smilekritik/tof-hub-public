import { Fragment, useCallback, useId, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { CompPopover } from "../comp/components/CompPopover";
import { CompStarPopover } from "../comp/components/CompStarPopover";
import { CompRankPopover } from "../comp/components/CompRankPopover";
import { localized, type Locale } from "@tof-hub/i18n";
import {
  CatalogSearch,
  EntityCard,
  EntityGrid,
  Modal,
  Button,
  GameBadge,
  Toggle,
  Tooltip,
} from "@tof-hub/ui";
import { localeText } from "@/lib/i18n/text";
import type { BuildCatalog, CatalogItem, WeaponItem } from "../build/types";
import { elementLabel } from "../build/presentation";
import { activeRoleResonance, buildWeaponElements } from "../build/weapon-resonances";
import { relicTooltip, slotTooltip, type TipEffect } from "../comp/components/CompTooltip";
import { PICKER_DEFAULTS } from "../comp/state";
import { MATRIX_DISPLAY_ORDER, matrixSetPieces } from "../build/matrix-attack";
import { weaponBonuses, piece, weapon, type Player, type SlotImpact } from "./model";
import { impactText, matrixStarLimit, matrixOwner } from "./model";
import { LoadoutBadges, LoadoutFilters } from "../info-sections/common/loadout-filters";
import { getPlayerRoleLabel, matchesPrimaryElement, type BuffCatalog, type BuffRule } from "@tof-hub/game-domain";
import { WeaponMarkPicker } from "../build/weapon-mark-picker";
import { LoadoutTitle, weaponMarkItems } from "../build/build-editing";
import { COMP_TRAIT_IMAGE_SCALE } from "../comp/image-layout";
import { WeaponLink, type LinkPlayer } from "../info-sections/common/weapon-link";
import { WeaponFormChoice } from "../info-sections/common/weapon-form-choice";
import { WeaponSlotChoices } from "../info-sections/common/weapon-skill-choices";
import comp from "../comp/comp.module.css";
import bossMedia from "../../../public/game-data/oow-stat-media.json";
import { multiplierStatLabels } from "./stat-labels";
import { getCompStrings } from "../comp/copy";
import { gameAsset } from "@tof-hub/game-assets";
import { getDualElementIconPath } from "../info-sections/common/element-icons";
import s from "./style.module.css";

export type Kind = "weapon" | "trait" | "matrix" | "relic";
function lookup(c: BuildCatalog, key: string) {
  const [kind, id] = key.split("/");
  if (kind === "role") return c.roleResonances.items.find((i) => i.id === id);
  return (kind === "matrix" ? c.matrices : kind === "relic" ? c.relics : c.weapons).find(
    (x) => x.id === id,
  );
}
function portrait(item?: WeaponItem) {
  return item?.traitIcon || item?.avatar || item?.icon;
}
export function sourceIcon(cat: BuildCatalog, key: string, skillIcon?: string) {
  if (skillIcon) return gameAsset(skillIcon);
  const [kind, id] = key.split("/");
  return kind === "trait"
    ? portrait(cat.weapons.find((item) => item.id === id))
    : lookup(cat, key)?.icon;
}
export const bossCritIcon = bossMedia.assets.find(asset => asset.id === "crit")?.url;
// Use the same artwork in the picker, equipped slots and effect breakdown.
export function contentArt(cat: BuildCatalog, db: BuffCatalog, rule: BuffRule, element: string) {
  if (rule.skillIcon) return { icon: gameAsset(rule.skillIcon), monochrome: rule.key.startsWith("encounter/titan/") };
  if (rule.grantsWeakPoint) {
    const target = rule.elements?.length === 1 ? rule.elements[0] : element;
    return { icon: db.content?.weaknesses?.icons?.[target], monochrome: false };
  }
  if (rule.key === db.content?.mentor.key) return { icon: cat.displayIcons.attack?.icon, monochrome: true };
  if (rule.key.startsWith("encounter/custom/")) {
    const stat = rule.stat;
    if (stat === "critShred" || stat === "critIgnore")
      return { icon: bossCritIcon && gameAsset(bossCritIcon), monochrome: false };
    if (stat === "elemental" || (stat === "taken" && rule.elements?.length))
      return { icon: cat.elementIcons[element]?.icon, monochrome: false };
    if (stat === "common" || stat === "flatAtk")
      return { icon: cat.statIcons.CommonAtkAdded?.icon ?? cat.displayIcons.attack?.icon, monochrome: true };
    const art = stat === "critDamage" ? "critDamage"
      : stat.startsWith("crit") ? "crit"
      : ["atk", "common", "flatAtk", "postAtk"].includes(stat) ? "attack"
      : ["ignore", "shred"].includes(stat) ? "resistance" : "damage";
    return { icon: cat.displayIcons[art]?.icon, monochrome: true };
  }
  // Old catalogs can provide a crit preset without any drop artwork.
  return { icon: rule.stat === "critRate" ? cat.displayIcons.crit?.icon : undefined, monochrome: true };
}
export function label(cat: BuildCatalog, key: string, locale: Locale) {
  const item = lookup(cat, key);
  if (!item) return key;
  if (key.startsWith("matrix/")) {
    const w = matrixOwner(cat, item.id);
    if (w) return localized(w.weapon, locale);
  }
  return localized(item.name, locale);
}
export function Thumb({ src }: { src?: string }) {
  return src ? <img src={src} alt="" loading="lazy" /> : <span aria-hidden="true">+</span>;
}
// A Build import may store the two pieces of the same set in different rows.
function matrixOrder(cells: Player["weapons"][number]["matrices"]) {
  const order = MATRIX_DISPLAY_ORDER;
  if (cells[order[0]].id === cells[order[1]].id || cells[order[2]].id === cells[order[3]].id)
    return order;
  for (const index of order) {
    const id = cells[index].id;
    const pair = order.filter((x) => cells[x].id === id);
    if (id && pair.length === 2) return [...pair, ...order.filter((x) => cells[x].id !== id)];
  }
  return order;
}
const steps = [
  "weapon:0",
  "weapon:1",
  "weapon:2",
  ...[0, 1, 2].flatMap((n) => [0, 2].map((k) => "matrix:" + n + ":" + k)),
  "trait:0",
  "relic:0",
  "relic:1",
];
export function SlotImpactButton({slot, description, locale, inset, onImpact}: {
  slot?: SlotImpact;
  description: string;
  locale: Locale;
  inset: number;
  onImpact: (key: string) => void;
}) {
  const t = localeText(locale);
  if (!slot || slot.unresolved) {
    const hint = t(
      "No modeled effect for this player",
      "Для этого игрока нет рассчитанного эффекта",
    );
    return (
      <span className={s.itemImpact} data-neutral="true" data-hint={hint} aria-label={hint}>
        —
      </span>
    );
  }
  const percent = impactText(slot.factor);
  const impactButton = (
    <button
      type="button"
      className={s.itemImpact}
      onClick={() => onImpact(slot.key)}
      aria-label={percent + " · " + description}
      data-neutral={slot.factor === 1}
    >
      {percent}
      {slot.parts.some((part) => part.key !== slot.key) && (
        <svg
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <path d="M10 13a5 5 0 0 0 7 0l4-4a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7 0l-4 4a5 5 0 0 0 7 7l2-2" />
        </svg>
      )}
    </button>
  );
  return (
    <Tooltip portal dismissOnAction delayMs={650} viewportTopInset={inset}
      content={t("Go to effect breakdown", "Перейти к разбору эффектов")}>
      {impactButton}
    </Tooltip>
  );
}

function EquipmentRank({ name, value, max, change, prefix, count, locale, locked }: {
  name: string;
  value: number;
  max: number;
  change: (value: number) => void;
  prefix: string;
  count?: 2 | 4;
  locale: Locale;
  locked: boolean;
}) {
  const [anchorRect, setAnchor] = useState<DOMRect | null>(null);
  const relic = prefix === "R";
  const label = prefix === "A" && value > 6 ? "S" + (value - 6) : prefix ? prefix + value : value + "★";
  function select(next: number | string) {
    if (typeof next === "number" && next >= 0 && next <= max) change(next);
  }
  const close = () => setAnchor(null);
  return (
    <>
      <button
        type="button"
        disabled={locked}
        className={relic ? [s.relicRank, comp.relicRankBadge, comp["relicRankR" + value]].join(" ") : s.rank}
        data-synthesis={prefix === "A" && value > 6 || undefined}
        aria-label={prefix ? name + " · " + label : name}
        aria-haspopup="dialog"
        aria-expanded={!!anchorRect}
        onClick={(event) => setAnchor(anchorRect ? null : event.currentTarget.getBoundingClientRect())}
      >
        {label}
      </button>
      {anchorRect && !locked && createPortal(
        relic ? (
          <CompRankPopover currentRank={value} anchorRect={anchorRect}
            locale={locale} onSelectRank={select} onClose={close} />
        ) : (
          <CompStarPopover type={prefix ? "weapon" : "matrix"} currentStars={value}
            currentCount={count} starLimit={max} anchorRect={anchorRect}
            locale={locale} onSelectStars={select} onClose={close} />
        ), document.body,
      )}
    </>
  );
}

export function Equipment({
  db,
  bygone,
  inset,
  playerName,
  priority,
  count,
  move,
  impacts,
  titanEffects,
  contributionDetails,
  onImpact,
  onSharedEffect,
  heldSlot,
  link,
  person,
  onLink,
  p,
  cat,
  locale,
  exclude,
  edit,
  remove,
  locked,
  target,
  onTarget,
  onFile,
}: {
  inset: number;
  db: Parameters<typeof weaponBonuses>[2];
  bygone: boolean;
  playerName: string;
  priority: number;
  count: number;
  move: (from: number, to: number) => void;
  impacts: SlotImpact[];
  titanEffects: { row: SlotImpact["first"]; slot: SlotImpact; factor: number | null }[];
  contributionDetails: (row: SlotImpact["first"]) => TipEffect & { name: string; amount: string };
  onImpact: (key: string) => void;
  heldSlot?: number;
  onSharedEffect: (key: string, row: SlotImpact["first"]) => void;
  link?: { recipient: string; options: string[] };
  person: (id: string) => LinkPlayer;
  onLink: (id: string) => void;
  p: Player;
  cat: BuildCatalog;
  locale: Locale;
  exclude: string[];
  edit: (change: (p: Player) => void) => void;
  remove?: () => void;
  locked: boolean;
  target: boolean;
  onTarget: () => void;
  onFile: () => void;
}) {
  const t = localeText(locale);
  const strings = getCompStrings(locale);
  const [markOpen, setMarkOpen] = useState(false);
  const closeMark = useCallback(() => setMarkOpen(false), []);
  const [dropTarget, setDropTarget] = useState(false);
  const playerType = "application/x-tof-player-index";
  const priorityLabel = t("Player order", "Порядок игроков");
  const [orderAnchor, setOrderAnchor] = useState<DOMRect | null>(null);
  const [elementFilter, setElementFilter] = useState<string[]>([]);
  const [roles, setRoles] = useState<string[]>([]);
  const [quality, setQuality] = useState("all");
  const [properties, setProperties] = useState<string[]>([]);
  const [amount, setAmount] = useState<2 | 4>(4);
  const [finishingPair, setFinishingPair] = useState(false);
  const [slot, pick] = useState("");
  // Modal restores focus when onClose changes. Opening any slot resets its filters.
  const closePicker = useCallback(() => pick(""), []);
  const [query, search] = useState("");
  const [auto, follow] = useState(true);
  const autoId = useId();
  const autoLabel = t(
    "Automatically open the next empty slot",
    "Автоматически открывать следующий свободный слот",
  );
  const [raw, idx, start] = slot.split(":");
  const kind = raw as Kind,
    i = Number(idx),
    j = Number(start);
  const names = {
    weapon: t("Weapon", "Оружие"),
    trait: t("Trait", "Трейт"),
    matrix: t("Matrices", "Матрицы"),
    relic: t("Relic", "Реликвия"),
  };
  const elements = buildWeaponElements(p, cat);
  function matchSlot(kind: keyof typeof names, index: number, id?: string) {
    return (x: Pick<SlotImpact, "kind" | "index" | "source">) =>
      x.kind === kind && x.index === index && (!id || x.source === kind + "/" + id);
  }
  function gain(kind: keyof typeof names, index: number, id?: string) {
    const slot = impacts.find(matchSlot(kind, index, id));
    if (!slot || slot.unresolved) return {};
    const shred = slot.rows.reduce((sum, row) =>
      row.state === "active" && row.rule.stat === "shred" ? sum + row.amount : sum, 0);
    const applied = Number(slot.shredGain.toFixed(2));
    const cut = shred > 0
      ? " · " + multiplierStatLabels(locale).shred + " " + applied + "% / " + Number(shred.toFixed(2)) + "%"
      : "";
    const contributions = slot.contributions.map(({ row, gain }) => ({
      ...(slot.weakPointCredit?.row === row
        ? {
            name: [row, slot.weakPointCredit.boost].filter(Boolean)
              .map(part => localized(part!.rule.skillName, locale)).join(" + "),
            effect: t("vs.", "против") + " " + localized(slot.weakPointCredit.alternative.skillName, locale)
              + " (" + slot.weakPointCredit.alternative.pct + "%)",
          }
        : contributionDetails(row)),
      value: gain === null ? "—" : (gain > 0 ? "+" : "") + gain + "%",
    }));
    return {
      gain: { value: impactText(slot.factor), label: t("Damage gain", "Прирост урона") + cut },
      contributions: contributions.length ? contributions : undefined,
    };
  }
  function impact(kind: keyof typeof names, index: number, id?: string) {
    const sameSlot = matchSlot(kind, index, id);
    const slot = impacts.find(sameSlot);
    const linked = impacts.find((x) => x.kind === "weapon" && x !== slot && x.parts.some(sameSlot));
    if (linked && !slot) {
      const destination =
        names.weapon + " " + (linked.index + 1) + " · " + label(cat, linked.source, locale);
      return (
        <button
          type="button"
          className={s.itemImpact}
          data-linked="true"
          aria-label={[playerName, names[kind], "→", destination].join(" ")}
          data-hint={destination}
          onClick={() => onImpact(linked.key)}
        >
          → {names.weapon} {linked.index + 1}
        </button>
      );
    }
    return (
      <SlotImpactButton slot={slot} locale={locale} inset={inset} onImpact={onImpact}
        description={[playerName, names[kind], index + 1, slot && label(cat, slot.source, locale)].join(" · ")}
      />
    );
  }
  const role = activeRoleResonance(p, cat);
  function current(k: string, d = p) {
    const [type, x, y] = k.split(":"),
      a = Number(x);
    return type === "trait"
      ? d.traitId
      : type === "relic"
        ? d.relics[a].id
        : type === "weapon"
          ? d.weapons[a].id
          : type === "matrix"
            ? d.weapons[a].matrices[matrixOrder(d.weapons[a].matrices)[Number(y)]].id
            : "";
  }
  function open(k: string, d = p, second = false) {
    setFinishingPair(second);
    if (k.startsWith("matrix:")) {
      const [, index, position] = k.split(":");
      const cells = d.weapons[Number(index)].matrices;
      const singleSet = !second && cells.every((m) => m.id === cells[0].id);
      setAmount(singleSet ? 4 : 2);
      k = "matrix:" + index + ":" + (singleSet || Number(position) < 2 ? 0 : 2);
    }
    search("");
    setElementFilter([]);
    setRoles([]);
    setQuality("all");
    setProperties([]);
    pick(k);
  }
  function nextSlot(d: Player) {
    return steps
      .slice(steps.indexOf(kind === "matrix" ? "matrix:" + i + ":2" : slot) + 1)
      .find(
        (k) => !current(k, d) && (!k.startsWith("matrix") || d.weapons[Number(k.split(":")[1])].id),
      );
  }
  function advance(d: Player) {
    open(nextSlot(d) ?? "", d);
  }
  const canAdvance =
    slot &&
    !current(slot) &&
    (kind === "weapon" || !!nextSlot(p)) &&
    !(kind === "matrix" && amount === 2 && j === 0 && !current("matrix:" + i + ":2"));
  function choose(id: string) {
    const next = structuredClone(p);
    if (kind === "trait") {
      next.traitId = id;
      next.traitPoints = 4000;
    }
    if (kind === "relic" && id !== next.relics[i].id)
      next.relics[i] = { id, stars: id ? PICKER_DEFAULTS.relic : 0 };
    if (kind === "weapon") {
      const old = next.weapons[i];
      if (id !== old.id) {
        next.weapons[i] = weapon(id, id ? PICKER_DEFAULTS.weapon : 0);
        if (id) next.weapons[i].matrices = old.matrices;
        next.synthesis = next.synthesis.filter((s) => s.id !== old.id && s.id !== id);
        if (cat.synthesis.ids.includes(id)) next.synthesis.push({ id, stage: cat.synthesis.maxStage });
      }
    }
    if (kind === "matrix") {
      const start = amount === 4 ? 0 : j;
      const cells = next.weapons[i].matrices;
      const stars = id ? matrixStarLimit(cat, id) ?? PICKER_DEFAULTS.matrix : 0;
      for (const pos of matrixOrder(cells).slice(start, start + amount)) {
        if (cells[pos].id !== id) cells[pos] = piece(id, stars);
      }
    }
    edit((d) => Object.assign(d, next));
    if (
      id &&
      kind === "matrix" &&
      amount === 2 &&
      !finishingPair &&
      j === 0 &&
      (!current("matrix:" + i + ":2") || p.weapons[i].matrices.every((m) => m.id === current(slot)))
    ) {
      open("matrix:" + i + ":2", next, true);
    } else if (id && auto && !current(slot)) advance(next);
    else open("");
  }
  function stars(
    name: string,
    value: number,
    max: number,
    change: (v: number) => void,
    prefix = "",
    count?: 2 | 4,
  ) {
    return <EquipmentRank {...{ name, value, max, change, prefix, count, locale, locked }} />;
  }
  const list: CatalogItem[] =
    kind === "matrix" ? cat.matrices : kind === "relic" ? cat.relics : cat.weapons;
  const options = slot
    ? list.filter(
        (x) =>
          (!elementFilter.length ||
            x.elements?.some((el) => matchesPrimaryElement(el, elementFilter))) &&
          (!roles.length ||
            (kind === "weapon" || kind === "trait"
              ? roles.includes(cat.weapons.find((a) => a.id === x.id)?.role ?? "")
              : x.roles?.some((role) => roles.includes(role)))) &&
          (quality === "all" || x.quality === quality) &&
          (!properties.length || properties.includes(x.property ?? "")) &&
          !x.id.endsWith("-mmo") &&
          !exclude.includes(kind + "/" + x.id) &&
          !(kind === "weapon" && p.weapons.some((w, n) => n !== i && w.id === x.id)) &&
          !(kind === "relic" && p.relics.some((r, n) => n !== i && r.id === x.id)) &&
          [
            x.id,
            x.name.en,
            x.name.ru,
            label(cat, kind + "/" + x.id, locale),
            ...(kind === "matrix"
              ? [matrixOwner(cat, x.id)?.name.en, matrixOwner(cat, x.id)?.name.ru]
              : []),
            ...("weapon" in x
              ? [
                  String((x as BuildCatalog["weapons"][number]).weapon.en),
                  String((x as BuildCatalog["weapons"][number]).weapon.ru),
                ]
              : []),
          ]
            .join(" ")
            .toLowerCase()
            .includes(query.trim().toLowerCase()),
      )
    : [];

  const sharedEffects = target ? ["resonance", "role", "reaction"].flatMap(kind => {
    const slot = impacts.find(item => item.kind === kind);
    if (!slot) return [];
    const active = slot.rows.filter(row => row.state === "active");
    const rows = active.length ? active : slot.rows.filter(row => row.state === "off");
    if (!rows.length) return [];
    const first = rows[0];
    const element = first.rule.elements?.[0];
    const name = kind === "resonance" ? t("Elemental resonance", "Стихийный резонанс")
      : kind === "role" && role ? getPlayerRoleLabel(role.id, locale)
      : first.rule.reaction ? localized(first.rule.reaction, locale) : t("Reactions", "Реакции");
    const source = kind === "resonance" ? cat.weapons.find(item => first.source === "weapon/" + item.id) : undefined;
    const icon = kind === "resonance" && element ? first.rule.skillIcon || cat.elementIcons[element]?.icon
      : sourceIcon(cat, first.source, first.rule.skillIcon);
    const details = rows.map(contributionDetails);
    const contributions = rows.map(row => {
      const { effect, elements } = contributionDetails(row);
      const gain = slot.contributions.find(part => part.row === row)?.gain;
      return { name: row.limit > 1 ? row.count + "/" + row.limit : "", effect, elements,
        value: gain == null ? "—" : (gain > 0 ? "+" : "") + gain + "%" };
    });
    const amount = details.map(detail => detail.amount).join(" · ");
    const value = impactText(slot.factor);
    const tip = slotTooltip({
      title: localized(first.rule.skillName, locale) || name, icon,
      subtitle: source ? localized(source.weapon, locale) : playerName, contributions,
      category: source ? localized(source.name, locale) : undefined,
      gain: { value, label: t("Damage gain", "Прирост урона") },
      desc: localized(first.rule, locale),
    });
    return [
      <button key={slot.key} type="button" onClick={() => onSharedEffect(slot.key, first)}
        data-comp-tip={tip} data-inactive={!active.length || undefined}>
        {icon && <Thumb src={icon} />}
        <strong>{name}</strong>
        {amount !== value && <span>{amount}{kind === "resonance" && " " + t("ATK")}</span>}
        <span aria-hidden="true">→</span>
        <b>{value}</b>
      </button>,
    ];
  }) : [];

  const bonuses = weaponBonuses(p, cat, db, target && bygone);
  function markTip(index: number, title: string) {
    const { mark, extra } = bonuses[index];
    const rule = extra.find(r => r.key.endsWith("/inhabit"));
    const part = impacts.flatMap(slot => slot.contributions).find(c => c.row.rule.key === rule?.key);
    const value = rule && part?.gain !== null ? impactText(1 + (part?.gain ?? 0) / 100) : "—";
    const source = mark.inBuild ? cat.weapons.find(w => w.id === cat.weaponMark.simulacrumId) : undefined;
    const base = Number((mark.base * 100).toFixed(2));
    const perStar = Number((cat.weaponMark.rules.perAdvancement * 100).toFixed(2));
    const condition = !target ? t("A personal bonus. Select this player and hold the marked weapon to apply it.", "Личный бонус. Выберите этого игрока и возьмите отмеченное оружие в руки.")
      : t("Only applies while the marked weapon is in hand.", "Действует, только когда отмеченное оружие в руках.");
    return slotTooltip({
      title: markName, icon: cat.weaponMark.icon, subtitle: title,
      category: source ? localized(source.name, locale) : localized(cat.weapons.find(w => w.id === p.weapons[index].id)?.name, locale),
      attribute: "A" + mark.advancements,
      contributions: rule ? [{
        name: "+" + Number(rule.pct.toFixed(2)) + "%", effect: multiplierStatLabels(locale).final, value,
      }] : undefined,
      gain: { value, label: t("Damage gain", "Прирост урона") },
      desc: base + "% + " + mark.advancements + " × " + perStar + "%. " + condition
        + (allMarked ? " " + markStatus : ""),
    });
  }
  const markName = localized(cat.weaponMark.name, locale);
  const markItems = weaponMarkItems(p.weapons, cat);
  const allMarked = bonuses.some(b => b.mark.all);
  const markedItem = markItems.find(item => item.id === p.markWeaponId);
  const markStatus = allMarked ? t("With Nan Yin A1 in the build, every equipped weapon is marked.", "С Нань Инь A1 в составе метка действует на всё оружие.")
    : p.markWeaponId === "auto" ? t("In hand", "В руках")
    : markedItem ? localized(markedItem.name, locale) : t("Disabled", "Отключено");
  const titanBonuses = titanEffects.map(({ row, slot, factor }) => {
    const title = localized(row.rule.skillName, locale) ?? t("Build");
    const value = impactText(factor);
    const tip = slotTooltip({
      title, icon: row.rule.skillIcon, monochrome: true, category: p.build ? t("Build") : t("Reference player", "Эталонный игрок"),
      subtitle: playerName,
      contributions: [{
        name: t("Build DMG%", "Урон из Build"),
        effect: "+" + Number(row.amount.toFixed(2)) + "%",
        value,
      }, ...slot.weakPointCredit ? [{
        name: label(cat, slot.source, locale),
        effect: (slot.weakPointCredit.boost ? "+ " + localized(slot.weakPointCredit.boost.rule.skillName, locale) + " " : "")
          + t("vs.", "против") + " " + localized(slot.weakPointCredit.alternative.skillName, locale),
        value: impactText(slot.weakPointCredit.factor),
      }] : []],
      gain: { value, label: t("Damage gain", "Прирост урона") },
      desc: localized(row.rule, locale),
    });
    return (
      <button key={row.id} type="button" className={s.titanBonus}
        onClick={() => onSharedEffect(slot.key, row)} data-comp-tip={tip}>
        {row.rule.skillIcon && <Thumb src={row.rule.skillIcon} />}
        <strong>{title}</strong>
        <span aria-hidden="true">→</span>
        <b>{value}</b>
      </button>
    );
  });
  const roleClass =
    role?.id === "tank"
      ? comp.rowTank
      : role?.id === "healer"
        ? comp.rowHealer
        : role?.id === "dps"
          ? comp.rowDps
          : comp.rowBalance;
  const trait = cat.weapons.find((a) => a.id === p.traitId);
  const traitTitle = trait ? localized(trait.name, locale) : names.trait;
  return (
    <section
      id={"loadout-" + p.id}
      className={[s.editor, roleClass, dropTarget ? comp.rowDropTarget : ""].join(" ")}
      onDragOver={event => {
        if (locked || !event.dataTransfer.types.includes(playerType)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        setDropTarget(true);
      }}
      onDragLeave={event => {
        if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) setDropTarget(false);
      }}
      onDrop={event => {
        setDropTarget(false);
        if (locked || !event.dataTransfer.types.includes(playerType)) return;
        event.preventDefault();
        move(Number(event.dataTransfer.getData(playerType)), priority);
      }}
      data-player={p.id}
      data-target={target}
      aria-label={playerName}
    >
      <div className={s.roster}>
        <div className={s.identity}>
          <div className={s.priority}>
            {count > 1 && (
              <div className={s.order}>
                <span className={comp.dragHandle} draggable={!locked} aria-hidden="true"
                  data-hint={strings.dragReorderTitle}
                  onDragStart={event => {
                    event.dataTransfer.effectAllowed = "move";
                    event.dataTransfer.setData(playerType, String(priority));
                  }}>⋮⋮</span>
                <button type="button" className={s.orderButton} aria-haspopup="dialog"
                  aria-expanded={!!orderAnchor} aria-label={[priorityLabel, playerName, priority + 1].join(" · ")}
                  disabled={locked} onClick={event => setOrderAnchor(orderAnchor ? null : event.currentTarget.getBoundingClientRect())}>
                  {String(priority + 1).padStart(2, "0")}
                </button>
                {orderAnchor && !locked && createPortal(
                  <CompPopover anchorRect={orderAnchor} width={226} title={priorityLabel}
                    subtitle={playerName} ariaLabel={priorityLabel} className={s.orderPicker}
                    onClose={() => setOrderAnchor(null)}>
                    <div className={s.orderGrid}>
                      {Array.from({ length: count }, (_, i) => (
                        <button key={i} type="button" aria-pressed={i === priority}
                          className={comp.popBtn} onClick={() => {
                            setOrderAnchor(null);
                            move(priority, i);
                          }}>
                          {i + 1}
                        </button>
                      ))}
                    </div>
                  </CompPopover>, document.body,
                )}
              </div>
            )}
            <Tooltip
              portal
              dismissOnAction
              viewportTopInset={inset}
              className={s.roleHint}
              content={
                <div>
                  <strong>
                    {role && <Thumb src={role.icon} />}
                    {playerName}
                    {role && " · " + localized(role.name, locale)}
                  </strong>
                  {target
                    ? t(
                        "Showing this player’s damage with team buffs.",
                        "Показан урон этого игрока с учётом бафов команды.",
                      )
                    : t(
                        "Select to calculate this player’s damage with team buffs.",
                        "Нажмите, чтобы рассчитать урон этого игрока с учётом бафов команды.",
                      )}
                </div>
              }
            >
              <button
                type="button"
                className={`${comp.roleBadge} ${s.target}`}
                disabled={locked}
                aria-label={t("Calculate for", "Рассчитать для") + " · " + playerName}
                aria-pressed={target}
                onClick={onTarget}
              >
                {role && <Thumb src={role.icon} />}
                <span>{role ? getPlayerRoleLabel(role.id, locale) : t("Target", "Расчёт")}</span>
              </button>
            </Tooltip>
          </div>
          <div className={s.nameRow}>
            <input
              disabled={locked}
              className={comp.playerNameInput}
              aria-label={t("Player name", "Имя игрока")}
              maxLength={32}
              placeholder={t("Player", "Игрок")}
              value={p.name}
              onChange={(e) =>
                edit((x) => {
                  x.name = e.target.value;
                })
              }
            />
            {!!markItems.length && (
              <button type="button" className={s.inhabit} disabled={locked}
                aria-label={markName + " · " + markStatus} data-hint={markName + " · " + markStatus}
                aria-haspopup="dialog" aria-expanded={markOpen}
                data-marked={allMarked || !!markedItem || (p.markWeaponId === "auto" && heldSlot !== undefined) || undefined}
                onClick={() => setMarkOpen(true)}>
                <Thumb src={cat.weaponMark.icon} />
              </button>
            )}
          </div>
          {markOpen && !locked && (
            <WeaponMarkPicker title={markName} items={markItems} selected={p.markWeaponId}
              locale={locale} inset={inset} followHeld allMarked={allMarked} close={closeMark}
              select={id => {
                edit(d => { d.markWeaponId = id || undefined; });
                closeMark();
              }} />
          )}
          {link && (
            <WeaponLink
              locale={locale}
              owner={playerName}
              link={link}
              person={person}
              disabled={locked}
              onChange={onLink}
            />
          )}
          <div className={s.memberTools}>
            <button
              type="button"
              disabled={locked}
              onClick={onFile}
              aria-haspopup="dialog"
              aria-label={t("Import", "Импорт") + " · " + playerName}
              data-hint={t("Saved build link", "Ссылка на сохранённый билд") + " / .tofbuild"}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5" />
              </svg>
              {t("Import", "Импорт")}
            </button>
            {remove && (
              <button
                type="button"
                className={s.danger}
                disabled={locked}
                onClick={remove}
                aria-label={t("Remove", "Удалить") + " · " + playerName}
                data-hint={t("Remove", "Удалить") + " · " + playerName}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                  strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
                  <path d="M5 5l14 14M19 5 5 19" />
                </svg>
              </button>
            )}
          </div>
        </div>
        <div className={s.trait}>
          <button
            disabled={locked}
            aria-label={names.trait + " · " + traitTitle}
            data-hint={trait ? undefined : names.trait}
            data-comp-tip={
              trait
                ? slotTooltip({
                    title: traitTitle,
                    icon: portrait(trait),
                    trait: true,
                    subtitle: playerName,
                    category: names.trait,
                    ...gain("trait", 0),
                    desc: localized(trait.trait, locale),
                  })
                : undefined
            }
            className={trait ? comp.traitAvatar : comp.traitEmpty}
            style={{ "--portrait-scale": COMP_TRAIT_IMAGE_SCALE } as CSSProperties}
            onClick={() => open("trait:0")}
          >
            <Thumb src={portrait(trait)} />
          </button>
          {trait && impact("trait", 0)}
          <strong data-hint-overflow>{traitTitle}</strong>
        </div>
        <div className={s.weapons}>
          {p.weapons.map((w, n) => {
            const item = cat.weapons.find((a) => a.id === w.id);
            const title = item ? localized(item.weapon, locale) : names.weapon + " " + (n + 1);
            const alt = item ? localized(item.name, locale) : "";
            const canSynthesize = cat.synthesis.ids.includes(w.id);
            const stage = canSynthesize ? (p.synthesis.find((a) => a.id === w.id)?.stage ?? 0) : 0;
            const bonus = bonuses[n];
            const marked = bonus?.mark.enabled && (allMarked || p.markWeaponId !== "auto" || heldSlot === n);
            const combo = getDualElementIconPath(elements[n]?.[0], elements[n]?.[1]);
            return (
              <div key={n} className={s.equipCell}>
                <div className={[comp.slot, item ? comp.slotEquippedWeapon : "", heldSlot === n ? s.heldWeapon : ""].join(" ")}>
                  <button
                    disabled={locked}
                    className={s.art}
                    aria-current={heldSlot === n || undefined}
                    aria-label={names.weapon + " " + (n + 1) + " · " + title}
                    data-hint={item ? undefined : title}
                    data-comp-tip={
                      item
                        ? slotTooltip({
                            title,
                            icon: item.icon,
                            subtitle: alt,
                            advancement: "A" + w.stars, synthesis: stage || undefined,
                            category: names.weapon,
                            attribute: elements[n].map((el) => elementLabel(el, locale)).join(" / "),
                            ...gain("weapon", n),
                          })
                        : undefined
                    }
                    onClick={() => open("weapon:" + n)}
                  >
                    <Thumb src={item?.icon} />
                  </button>
                  {item && (
                    <span className={s.elements}>
                      {combo ? (
                        <Thumb src={gameAsset(combo)} />
                      ) : (
                        elements[n].map((a) => <Thumb key={a} src={cat.elementIcons[a]?.icon} />)
                      )}
                      {!!item.selectableElements?.length && (
                        <WeaponFormChoice
                          forms={item.selectableElements}
                          value={w.element}
                          title={title}
                          locale={locale}
                          disabled={locked}
                          iconFor={(id) => cat.elementIcons[id]?.icon}
                          onChange={(value) =>
                            edit((d) => {
                              d.weapons[n].element = value;
                            })
                          }
                        />
                      )}
                    </span>
                  )}
                  {item && marked && (
                    <button type="button" className={s.inhabit} disabled={locked}
                      aria-label={title + " · " + markName} data-comp-tip={markTip(n, title)}
                      aria-haspopup="dialog" aria-expanded={markOpen} onClick={() => setMarkOpen(true)}>
                      <Thumb src={cat.weaponMark.icon} />
                    </button>
                  )}
                  {item && (
                    <WeaponSlotChoices
                      options={item}
                      skills={w.skills}
                      mode={w.mode}
                      disabled={locked}
                      locale={locale}
                      onChange={(patch) =>
                        edit((d) => {
                          Object.assign(d.weapons[n], patch);
                        })
                      }
                    />
                  )}
                  {item &&
                    stars(
                      title,
                      w.stars === 6 ? 6 + stage : w.stars,
                      canSynthesize ? 6 + cat.synthesis.maxStage : 6,
                      (v) =>
                        edit((d) => {
                          d.weapons[n].stars = Math.min(6, v);
                          if (canSynthesize)
                            d.synthesis = [
                              ...d.synthesis.filter((s) => s.id !== w.id),
                              { id: w.id, stage: Math.max(0, v - 6) },
                            ];
                        }),
                      "A",
                    )}
                </div>
                {item && impact("weapon", n)}
                <strong data-hint-overflow>{title}</strong>
                <small data-hint-overflow>{alt}</small>
              </div>
            );
          })}
        </div>
        <div className={s.matrixSets}>
          {p.weapons.map((w, n) => {
            const weaponName = cat.weapons.find((a) => a.id === w.id);
            const title = weaponName
              ? localized(weaponName.weapon, locale)
              : names.weapon + " " + (n + 1);
            const order = matrixOrder(w.matrices);
            const full = w.matrices.every((m) => m.id === w.matrices[0].id);
            const ids = [...new Set(order.map((index) => w.matrices[index].id).filter(Boolean))];
            const paired = ids.length > 1;
            return (
              <div className={s.equipCell} key={n}>
                <div
                  className={s.pieces}
                  data-split={paired ? "paired" : full ? "full" : "partial"}
                  role="group"
                  aria-label={title + " · " + names.matrix}
                >
                  {paired && (
                    <span className={comp.badge2Plus2} aria-hidden="true">
                      2+2
                    </span>
                  )}
                  {(full ? [0] : [0, 2]).map((a) => {
                    const indices = order.slice(a, a + (full ? 4 : 2));
                    const group = indices.map((pos) => w.matrices[pos]);
                    const matrix = group.every((m) => m.id === group[0].id)
                      ? cat.matrices.find((z) => z.id === group[0].id)
                      : undefined;
                    const count = indices.length;
                    const cap = matrix && matrixStarLimit(cat, matrix.id);
                    const ranks = group.map((m) => Math.min(m.stars, cap ?? m.stars));
                    const owner = matrix && matrixOwner(cat, matrix.id);
                    const text = [
                      names.matrix + " ×" + count,
                      owner && localized(owner.name, locale),
                      owner && localized(owner.weapon, locale),
                      matrix && localized(matrix.name, locale),
                      matrix &&
                        (new Set(ranks).size > 1 ? ranks : [ranks[0]])
                          .map((v) => v + "★")
                          .join(" / "),
                    ]
                      .filter(Boolean)
                      .join(" · ");
                    return (
                      <div
                        key={a}
                        className={
                          paired
                            ? a === 0
                              ? comp.chipBack
                              : comp.chipFront
                            : !full && !matrix
                              ? s.addPair
                              : [comp.slot, matrix ? comp.slotEquippedMatrix : ""].join(" ")
                        }
                      >
                        <button
                          className={s.art}
                          data-hint={matrix ? undefined : text}
                          data-comp-tip={
                            matrix
                              ? slotTooltip({
                                  title: localized(matrix.name, locale),
                                  icon: matrix.icon,
                                  category: names.matrix,
                                  attribute: count + " " + t("pieces", "шт."),
                                  ...gain("matrix", n, matrix.id),
                                  subtitle: title,
                                  sections: matrix.effects?.flatMap((effect) => {
                                    const rank = matrixSetPieces(w.matrices, indices[0]).rank(
                                      effect.level,
                                    );
                                    return rank === undefined
                                      ? []
                                      : [
                                          {
                                            subtitle:
                                              effect.level +
                                              " " +
                                              t("pieces", "шт.") +
                                              " · " +
                                              Math.min(rank, cap ?? rank) +
                                              "★",
                                            rank,
                                            desc: localized(effect.description, locale),
                                          },
                                        ];
                                  }),
                                })
                              : undefined
                          }
                          aria-label={title + " · " + text}
                          disabled={locked || !w.id}
                          onClick={() => open("matrix:" + n + ":" + a)}
                        >
                          <Thumb src={matrix?.icon} />
                          {matrix && !paired && (
                            <span className={comp.matrixCountBadge} aria-hidden="true">
                              {count}pc
                            </span>
                          )}
                        </button>
                        {matrix &&
                          stars(text, Math.min(...ranks), cap ?? Math.max(...ranks), (v) =>
                            edit((d) => {
                              for (const pos of indices) d.weapons[n].matrices[pos].stars = v;
                            }), "", count === 4 ? 4 : 2,
                          )}
                      </div>
                    );
                  })}
                </div>
                {!paired && !!ids.length && impact("matrix", n, ids[0])}
                {!ids.length && <strong>{names.matrix}</strong>}
                {ids.map((id) => {
                  const owner = matrixOwner(cat, id);
                  const setName = label(cat, "matrix/" + id, locale);
                  if (ids.length > 1)
                    return (
                      <div key={id} className={s.pairName}>
                        <span data-hint={setName}>{owner ? localized(owner.name, locale) : setName}</span>
                        {impact("matrix", n, id)}
                      </div>
                    );
                  return (
                    <Fragment key={id}>
                      <strong data-hint-overflow>{setName}</strong>
                      {owner && <small data-hint-overflow>{localized(owner.name, locale)}</small>}
                    </Fragment>
                  );
                })}
              </div>
            );
          })}
        </div>
        <div className={s.relics}>
          {p.relics.map((r, n) => {
            const relic = cat.relics.find((a) => a.id === r.id);
            const title = relic ? localized(relic.name, locale) : names.relic + " " + (n + 1);
            return (
              <div className={s.equipCell} key={n}>
                <div
                  className={[
                    comp.slot,
                    relic?.quality === "SSR"
                      ? comp.relicSsr
                      : relic?.quality === "SR"
                        ? comp.relicSr
                        : "",
                  ].join(" ")}
                >
                  <button
                    disabled={locked}
                    className={s.art}
                    data-hint={relic ? undefined : title}
                    data-comp-tip={
                      relic
                        ? relicTooltip(
                            title,
                            r.stars,
                            relic.quality,
                            relic.description ? localized(relic.description, locale) : "",
                            relic.effects?.map((e) => ({
                              level: e.level,
                              desc: localized(e.description, locale),
                            })) ?? [],
                            { icon: relic.icon, category: names.relic, ...gain("relic", n) },
                          )
                        : undefined
                    }
                    aria-label={names.relic + " " + (n + 1) + " · " + title}
                    onClick={() => open("relic:" + n)}
                  >
                    <Thumb src={relic?.icon} />
                  </button>
                  {relic &&
                    stars(
                      title,
                      r.stars,
                      5,
                      (v) =>
                        edit((d) => {
                          d.relics[n].stars = v;
                        }),
                      "R",
                    )}
                </div>
                {relic && impact("relic", n)}
                <strong data-hint-overflow>{title}</strong>
              </div>
            );
          })}
        </div>
      </div>
      {(sharedEffects.length > 0 || titanBonuses.length > 0) && (
        <div className={s.sharedEffects}>
          {sharedEffects}
          {titanBonuses.length > 0 && <div className={s.titanBonuses}>{titanBonuses}</div>}
        </div>
      )}
      {slot && (
        <Modal
          appearance="tool"
          size="picker"
          viewportTopInset={inset}
          isOpen
          onClose={closePicker}
          ariaLabel={names[kind]}
          className="info-ui"
        >
          <Modal.Header
            actions={
              <Button variant="outline" onClick={() => (current(slot) ? choose("") : advance(p))}>
                {current(slot) ? t("Remove", "Удалить") : t("Skip", "Пропустить")}
              </Button>
            }
          >
            <Modal.Title>
              <LoadoutTitle
                title={
                  p.name +
                  " · " +
                  names[kind] +
                  (kind === "trait" ? "" : " " + (i + 1)) +
                  (kind === "matrix"
                    ? " · " +
                      localized(cat.weapons.find((w) => w.id === p.weapons[i].id)?.weapon, locale) +
                      " · " +
                      (amount === 4 ? "×4" : j === 0 ? "×2 · 1/2" : "×2 · 2/2")
                    : "")
                }
              />
            </Modal.Title>
          </Modal.Header>
          <Modal.Controls className="info-ui">
            <CatalogSearch
              key={slot}
              value={query}
              onChange={search}
              placeholder={strings.pickerSearch}
              debounceMs={80}
            />
            <LoadoutFilters
              locale={locale}
              elements={
                kind === "relic"
                  ? undefined
                  : { selected: elementFilter, onChange: setElementFilter }
              }
              roles={kind === "relic" ? undefined : { selected: roles, onChange: setRoles }}
              quality={
                kind === "relic" || kind === "matrix"
                  ? { selected: quality, onChange: setQuality }
                  : undefined
              }
              properties={
                kind === "relic" ? { selected: properties, onChange: setProperties } : undefined
              }
            />
            {(kind === "matrix" || canAdvance) && (
              <div className={s.picker}>
                {kind === "matrix" &&
                  (finishingPair ? (
                    <strong aria-live="polite">
                      {label(cat, "matrix/" + current("matrix:" + i + ":0"), locale)} ×2 +{" "}
                      {names.matrix} ×2
                    </strong>
                  ) : (
                    ([2, 4] as const).map((count) => (
                      <button
                        type="button"
                        key={count}
                        aria-pressed={amount === count}
                        onClick={() => setAmount(count)}
                      >
                        {count} {t("pieces", "шт.")}
                      </button>
                    ))
                  ))}
                {canAdvance && (
                  <div className={s.autoAdvance}>
                    <Toggle
                      id={autoId}
                      size="sm"
                      checked={auto}
                      onChange={follow}
                      aria-label={autoLabel}
                    />
                    <label htmlFor={autoId}>{autoLabel}</label>
                  </div>
                )}
              </div>
            )}
          </Modal.Controls>
          <Modal.Body>
            <EntityGrid
              columns={5}
              gap="sm"
              empty={!options.length}
              emptyTitle={t("No results", "Нет результатов")}
            >
              {options.map((x) => {
                const w = cat.weapons.find((a) => a.id === x.id);
                const owner = kind === "matrix" && matrixOwner(cat, x.id);
                return (
                  <EntityCard
                    key={x.id}
                    presentation="picker"
                    artPosition="center"
                    title={
                      w && kind === "weapon"
                        ? localized(w.weapon, locale)
                        : label(cat, kind + "/" + x.id, locale)
                    }
                    subtitle={
                      w
                        ? localized(kind === "weapon" ? w.name : w.weapon, locale)
                        : kind === "matrix"
                          ? [owner && localized(owner.name, locale), localized(x.name, locale)]
                              .filter(Boolean)
                              .join(" · ")
                          : undefined
                    }
                    image={kind === "trait" ? w?.traitIcon || x.icon : x.icon}
                    badges={
                      w
                        ? [
                            <LoadoutBadges
                              key="weapon"
                              elements={w.elements}
                              role={w.role}
                              locale={locale}
                            />,
                          ]
                        : kind === "matrix"
                          ? (x.elementLoadouts ?? x.elements?.map((el) => [el]) ?? []).map(
                              (els) => (
                                <LoadoutBadges
                                  key={els.join("-")}
                                  elements={els}
                                  role=""
                                  locale={locale}
                                />
                              ),
                            )
                          : []
                    }
                    raritySlot={
                      x.quality ? (
                        <GameBadge variant={x.quality.toLowerCase() as "ssr" | "sr"} size="sm">
                          {x.quality}
                        </GameBadge>
                      ) : undefined
                    }
                    aspectRatio="square"
                    artZoom={1}
                    selected={current(slot) === x.id}
                    dataId={x.id}
                    onClick={() => choose(x.id)}
                  />
                );
              })}
            </EntityGrid>
          </Modal.Body>
        </Modal>
      )}
    </section>
  );
}
