import { useCallback, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import type { BuffCatalog, BuffRule } from "@tof-hub/game-domain";
import { localized, localizedUi } from "@tof-hub/i18n";
import { Button, CatalogSearch, EntityCard, EntityGrid, GameRichText, Modal, SegmentedGroup } from "@tof-hub/ui";
import { useLocale } from "@/lib/i18n";
import { localeText } from "@/lib/i18n/text";
import type { BuildCatalog } from "../build/types";
import { ConsumableChoices } from "../build/consumable-choices";
import { LoadoutTitle } from "../build/build-editing";
import { LoadoutBadges, LoadoutFilters } from "../info-sections/common/loadout-filters";
import { OowSlotMark } from "../datamine/oow/oow-slot-mark";
import { slotTooltip, type TipEffect } from "../comp/components/CompTooltip";
import { CustomBuffEditor } from "./custom-buff-editor";
import {
  customCategories,
  customKey,
  customRule,
  visibleCustomSlots,
  customStatName,
  type CustomIndex,
  type CustomBuff,
} from "./custom-buffs";
import {
  availableDrops,
  contentModeLabel,
  buffPool,
  consumableRules,
  encounterBonuses,
  weakPointElement,
  encounterSerum,
  otherSerums,
  selectedDrops,
  type ContentSelection,
  type OtherEncounter,
} from "./content";
import { SlotImpactButton, Thumb, contentArt } from "./equipment";
import { impactText, weaponBonuses, type SlotImpact } from "./model";
import { multiplierColumn, multiplierStatLabels } from "./stat-labels";
import { categoryLabel, attributeLabel } from "../datamine/multype/multype-labels";
import type { Squad } from "./saved-squad";
import s from "./style.module.css";

type Props = {
  cat: BuildCatalog;
  db: BuffCatalog;
  squad: Squad;
  resistances: ReactNode;
  modes: { id: string; name: string }[];
  onMode: (id: string) => void;
  impacts: SlotImpact[];
  tipEffect: (rule: BuffRule) => TipEffect;
  multiplier: number;
  preview: (input: Pick<Squad, "players" | "settings" | "other">) => number;
  typeNames: Record<string, string>;
  onImpact: (key: string) => void;
  inset: number;
  change: (patch: Partial<Squad>) => void;
  disabled: boolean;
  elNames: Record<string, string>;
};

type Choice = { rule: BuffRule; slot?: number };
type Picker =
  | { kind: "bygone"; id: string }
  | { kind: "weakness" | "crew" | "serum" }
  | { kind: "buff"; current?: Choice }
  | { kind: "item"; group: string }
  | { kind: "custom"; index: CustomIndex };

export function ContentBar({
  cat,
  db,
  squad,
  modes,
  resistances,
  onMode,
  impacts,
  tipEffect,
  preview,
  multiplier,
  typeNames,
  onImpact,
  inset,
  change,
  disabled,
  elNames,
}: Props) {
  const { locale } = useLocale();
  const t = localeText(locale);
  const [picker, setPicker] = useState<Picker>();
  const [query, search] = useState("");
  const [elements, setElements] = useState<string[]>([]);
  const close = useCallback(() => {
    setPicker(undefined);
    search("");
    setElements([]);
  }, []);
  const { players, target } = squad;
  const player = players.find((p) => p.id === target)!;
  const selection = player.content;
  const legacy = !!player.build && !selection?.consumables;
  const oow = squad.enemy === "comp4";
  const other = squad.other ?? {};
  const weaknesses = !squad.enemy ? db.content?.weaknesses : undefined;
  const allies = players.length - 1;
  const wave = weaknesses && Number.isInteger(other.wave) && weaknesses.waves[other.wave!] !== undefined ? other.wave! : 0;
  const crew = Number.isInteger(other.crew) ? Math.max(0, Math.min(allies, other.crew!)) : allies;
  const fce = other.mode === "fce";
  const stats = multiplierStatLabels(locale);
  const mentor = allies > 0 ? db.content?.mentor : undefined;
  const serumMode = oow ? "oow" : squad.enemy === "comp8" ? "raid" : other.mode;
  const { rule: gift, enabled: hasSerum } = encounterSerum(db, selection, serumMode);
  const selected = oow ? selectedDrops(player, db, true) : [];
  const equipped: Choice[] = [
    ...(mentor && selection?.mentor ? [{ rule: mentor }] : []),
    ...selected.filter((d) => !d.rule.team),
    ...selected.filter((d) => allies > 0 && d.rule.team),
  ];
  const pool: Choice[] = [
    ...(mentor && !selection?.mentor ? [{ rule: mentor }] : []),
    ...(oow ? availableDrops(db, selected).filter(d => allies > 0 || !d.rule.team) : []),
  ];
  const advancement = !squad.enemy && !fce ? db.content?.weaponBonuses : undefined;
  const byWeapons = advancement ? weaponBonuses(player, cat, db, true).flatMap((w, index) => {
    const item = w.links && cat.weapons.find(entry => entry.id === w.id);
    return item ? [{ ...w, index, item, name: localized(item.weapon, locale) }] : [];
  }) : [];
  const assigned = byWeapons.filter(w => w.bonus);
  const available = byWeapons.filter(w => !w.bonus);
  const editing = picker?.kind === "bygone" && byWeapons.find(w => w.id === picker.id);
  const byTitle = t("Bygone", "Былое");
  const byHint = t("Stars apply even off hand. Stars above A6 boost damage only while this weapon is in hand.",
    "Звёзды действуют и в кармане. Звёзды сверх A6 повышают урон, только пока это оружие в руках.");
  const byDamage = (excess: number) => "+" + Number((excess * (advancement?.perStar ?? 0) * 100).toFixed(2)) + "%";
  const starsChange = useCallback((id: string, level: number) => {
    const bygoneStars = { ...player.bygoneStars };
    if (level) bygoneStars[id] = level;
    else delete bygoneStars[id];
    return players.map(p => p === player ? { ...player, bygoneStars } : p);
  }, [player, players]);
  // Removing just the overflow row would miss unlocked advancements and Inhabit.
  const starGains = useMemo(() => {
    const gains = new Map<string, string>();
    if (advancement) for (const w of player.weapons) {
      if (!player.bygoneStars?.[w.id] || !advancement.bygone[w.id]) continue;
      const without = preview({players: starsChange(w.id, 0), settings: squad.settings});
      gains.set(w.id, without > 0 ? impactText(multiplier / without) : "—");
    }
    return gains;
  }, [advancement, player, preview, squad.settings, starsChange, multiplier]);
  function applyStars(id: string, level: number) {
    change({ players: starsChange(id, level) });
    close();
  }
  const manualElement = weaknesses && weakPointElement(db, other);
  const enabler = t("Weak Point Enabler", "Активация Weak Point");
  const enablerHint = t("Activates equipped Weak Point for this element without increasing damage taken.",
    "Включает бонус Weak Point на экипировке для выбранной стихии. Дополнительного урона по цели не даёт.");
  const manualGain = useMemo(() => {
    if (!manualElement) return;
    const without = preview({ players, settings: squad.settings, other: {} });
    return impactText(without > 0 ? multiplier / without : null);
  }, [manualElement, players, squad.settings, preview, multiplier]);
  const hasFloor = !!weaknesses && fce && weaknesses.waves[wave] > 0;
  const hasWeakSlot = !!weaknesses && (!!manualElement || other.mode === "bygone" || hasFloor);
  const showAdd = available.length > 0 || pool.length > 0 || !!(weaknesses && !hasWeakSlot);
  const occupied = equipped.length + assigned.length + Number(showAdd) + Number(hasWeakSlot) +
    Number(!!weaknesses && fce && allies > 0);
  const customSlots = visibleCustomSlots(selection?.custom);
  const start = 9 - customSlots.length;
  const consumables = useMemo(
    () =>
      cat.consumables.flatMap((group) => {
        const items = group.items.filter((item) => consumableRules(group.id, item, cat).length);
        return items.length ? [{ ...group, items }] : [];
      }),
    [cat],
  );

  const title = t("Content buffs", "Бафы контента");
  const add = t("Add buff", "Добавить баф");
  const team = t("From allies", "От союзников");
  const current = picker?.kind === "buff" ? picker.current : undefined;
  const group = picker?.kind === "item" ? consumables.find((g) => g.id === picker.group) : undefined;
  const itemId = group && selection?.consumables?.[group.id];
  const choices = current
    ? [
        current,
        ...(!current.rule.team && current.slot !== undefined
          ? buffPool(db).filter(
              (d) => !d.rule.team && d.slot === current.slot && d.rule !== current.rule,
            )
          : []),
        ...pool,
      ]
    : pool;
  const name = (r: BuffRule) => localized(r.skillName, locale) || localized(r, locale);
  const icon = (r: BuffRule) => contentArt(cat, db, r, squad.element).icon;
  const bonus = (r: BuffRule) => ((r.flatAmount ?? r.pct) > 0 ? "+" : "") + (r.flatAmount ?? r.pct + "%");
  const category = ({ slot, rule }: Choice) => (rule.team ? team : t("Slot", "Слот") + " " + slot);
  const stat = (r: BuffRule) =>
    r.elements?.length === 1
      ? elNames[r.elements[0]]
      : r.stat === "atk"
        ? t("ATK", "ATK")
        : stats[r.stat];
  const filtered = choices.filter(
    (c) =>
      (!elements.length ||
        !c.rule.elements?.length ||
        c.rule.elements.some((el) => elements.includes(el))) &&
      [name(c.rule), c.rule.skillName?.en, category(c), stat(c.rule), bonus(c.rule)].some((value) =>
        value?.toLowerCase().includes(query.toLowerCase().trim()),
      ),
  );
  const weakTitle = t("Weakness", "Уязвимость");
  const crewTitle = t("Crewmates", "Согильдийцы");
  const weakElements = weaknesses?.bygone.elements ?? [];
  const currentElement = other.weakElement ?? squad.element;
  const pickedElement = elements[0] ?? (weakElements.includes(currentElement) ? currentElement : weakElements[0]);
  const floor = (i: number) => "FCE · " + t("Floor", "Этаж") + " " + (i + 1);
  const active = weaknesses ? encounterBonuses(db, other, allies) : [];
  const weakRule = active.find((r) => r.grantsWeakPoint);
  const crewRule = active.find((r) => r.key === weaknesses?.guild.key);
  const choosingCrew = picker?.kind === "crew";
  const encounter = !!weaknesses && (picker?.kind === "weakness" || (picker?.kind === "buff" && !current));
  const serumLabel = gift ? name(gift).split(":")[0] : "";
  const pickerTitle = picker?.kind === "serum" ? serumLabel : choosingCrew ? "FCE · " + crewTitle
    : group ? localizedUi(group.name, locale)
    : current ? t("Replace", "Заменить") + " · " + name(current.rule) : title;

  function encounterChoices() {
    if (!weaknesses || (!encounter && !choosingCrew)) return [];
    const { guild, bygone, fce: frontier, waves } = weaknesses;
    if (choosingCrew) {
      return Array.from({ length: allies + 1 }, (_, count) => ({
        label: crewTitle + " · " + count,
        image: icon(guild),
        amount: count * guild.pct,
        stat: stats[guild.stat],
        selected: fce && crew === count,
        next: count === 0 && !hasFloor ? undefined : {
          ...(fce ? other : { mode: "fce" as const, wave: 0, weak: false }),
          crew: count === allies ? undefined : count,
        },
      }));
    }
    function weaknessChoice(mode: "bygone" | "fce", amount: number, index?: number) {
      return {
        label: index === undefined ? t("Bygone", "Былое") : floor(index),
        image: weaknesses?.icons?.[pickedElement],
        amount,
        stat: elNames[pickedElement],
        selected: mode === other.mode && (index === undefined || wave === index) &&
          (!amount || (other.weak && pickedElement === currentElement)),
        next: { ...other, mode, wave: index, weak: amount > 0, weakElement: pickedElement },
      };
    }
    return [
      weaknessChoice("bygone", bygone.pct),
      {
        label: enabler,
        image: weaknesses.icons?.[pickedElement],
        amount: null,
        stat: elNames[pickedElement],
        selected: manualElement === pickedElement,
        next: { weak: true, weakElement: pickedElement },
      },
      ...waves.flatMap((stacks, i) => stacks > 0 ? [weaknessChoice("fce", stacks * frontier.pct, i)] : []),
    ];
  }

  const options = encounterChoices();

  function setEncounter(next?: OtherEncounter) {
    const enableSerum = next?.mode && (next.mode !== other.mode || next.wave !== other.wave);
    change({
      other: next,
      ...(enableSerum && { players: players.map(p => p === player
        ? { ...p, content: { ...selection, mentorGift: true } } : p) }),
    });
    close();
  }

  function update(content: ContentSelection) {
    change({ players: players.map((p) => (p === player ? { ...player, content } : p)) });
    close();
  }
  function choose(next?: Choice) {
    const content = { ...selection };
    function toggle({ slot, rule }: Choice, add: boolean) {
      if (rule === mentor) content.mentor = add;
      else if (rule.team) {
        const support = new Set(content.support);
        if (add) support.add(rule.key);
        else support.delete(rule.key);
        content.support = [...support];
      } else if (slot !== undefined) content.oow = { ...content.oow, [slot]: add ? rule.key : "" };
    }
    if (current) toggle(current, false);
    if (next) toggle(next, true);
    update(content);
  }
  function customChange(index: CustomIndex, value?: CustomBuff) {
    const custom = { ...selection?.custom };
    if (value) custom[index] = value;
    else delete custom[index];
    const content = { ...selection, custom };
    // An edited slot starts enabled, even if its previous effect was turned off.
    const settings = Object.fromEntries(
      Object.entries(squad.settings).filter(([key]) => {
        if (!key.startsWith("[")) return true;
        const [owner, slot, source] = JSON.parse(key);
        return owner !== target || slot !== "encounter" || source !== customKey(index);
      }),
    );
    return { players: players.map((p) => (p === player ? { ...player, content } : p)), settings };
  }
  function selectItem(id: string) {
    if (group && !legacy)
      update({
        ...selection,
        autoFood: group.id === "food" ? false : selection?.autoFood,
        consumables: { ...selection?.consumables, [group.id]: id },
      });
  }

  function tile(
    key: string,
    next: Picker,
    label: string,
    rules: BuffRule[] = [],
    category?: string,
  ) {
    const serum = next.kind === "serum";
    const toggleSerum = serum && !!serumMode;
    const rule = rules[0];
    const manual = next.kind === "weakness" && manualElement;
    const art = manual ? { icon: weaknesses?.icons?.[manual], monochrome: false }
      : rule && contentArt(cat, db, rule, squad.element);
    const mixedDamage = next.kind === "item" && rules.some(r => r.stat === "final");
    const amount = mixedDamage
      ? rules.map(r => bonus(r) + " " + (r.stat === "atk" ? t("ATK") : stats[r.stat])).join(" · ")
      : rules.map(bonus).join(" ");
    const effect = rule && next.kind === "buff" ? amount + " " + stat(rule) : amount;
    const impact = rule && impacts.find((slot) => slot.first.rule.key === rule.key);
    const description = [category, serum && gift ? name(gift) : label, effect].filter(Boolean).join(" · ");
    const [main, sub] = impact ? multiplierColumn(impact.first, squad.element) : [];
    const custom = next.kind === "custom";
    const groupLabel = custom && rule?.damageModule
      ? typeNames[rule.damageModule]
      : custom && rule && customCategories.damage.some((key) => key === rule.stat)
        ? t("Separate multiplier", "Отдельный множитель")
        : main ? typeNames[main] ?? categoryLabel(main, locale) : title;
    const details = rule && localized(rule, locale);
    const contributions = impact?.contributions.map(({ row, gain }) => {
      const { effect, elements } = tipEffect(row.rule);
      return {
        name: row.limit > 1 ? row.count + "/" + row.limit : "",
        effect: bonus({ ...row.rule, pct: row.amount }) + " " + effect,
        elements,
        value: gain === null ? "—" : (gain > 0 ? "+" : "") + gain + "%",
      };
    });
    function fallbackEffect(source: BuffRule): TipEffect {
      if (next.kind === "weakness") return tipEffect({ ...source, elements: [currentElement] });
      if (impact) return tipEffect(impact.first.rule);
      if (source.elements?.length) return tipEffect(source);
      return { effect: custom ? label : stats[source.stat] };
    }
    const tip = manual && manualGain ? slotTooltip({
      title: label, subtitle: category, icon: art?.icon, desc: enablerHint,
      gain: { value: manualGain, label: t("Damage gain", "Прирост урона") },
    }) : serum && !rule && gift ? slotTooltip({
      title: name(gift), icon: contentArt(cat, db, gift, squad.element).icon,
      value: bonus(gift), effect: stats[gift.stat], desc: localized(gift, locale),
    }) : rule && slotTooltip({
      contributions: contributions?.length ? contributions : undefined,
      icon: art?.icon,
      title: serum ? name(rule) : custom ? category : label,
      subtitle: custom ? player.name || t("Player", "Игрок") + " " + (players.indexOf(player) + 1) : category,
      category: contentModeLabel(rule, t("Bygone", "Былое")) ?? groupLabel,
      attribute: main ? attributeLabel(main, sub, locale) : custom ? label : stats[rule.stat],
      gain: (impact && !impact.unresolved) || (!impact && rule.requiresReaction)
        ? { value: impactText(impact ? impact.factor : 1), label: t("Damage gain", "Прирост урона") }
        : undefined,
      value: contributions?.length ? undefined : mixedDamage ? bonus(rule) : amount,
      ...(!contributions?.length && fallbackEffect(rule)),
      desc: !custom && details !== name(rule) ? details : undefined,
      monochrome: art?.monochrome,
    });
    return (
      <div key={key} className={s.buffTile} data-kind={next.kind}
        data-first-custom={next.kind === "custom" && next.index === customSlots[0] || undefined}>
        <button
          type="button"
          className={s.buffArt}
          data-empty={(!manual && !rule) || undefined}
          data-monochrome={art?.monochrome || undefined}
          disabled={legacy && next.kind === "item"}
          aria-label={description}
          data-comp-tip={tip}
          aria-haspopup={toggleSerum ? undefined : "dialog"}
          aria-pressed={toggleSerum ? !!rule : undefined}
          onClick={() => toggleSerum
            ? update({
                ...selection,
                mentorGift: !rule,
                otherSerum: rule && serumMode === selection?.otherSerum ? undefined : selection?.otherSerum,
              })
            : setPicker(next)}
        >
          <Thumb src={art?.icon} />
        </button>
        {manual && <span className={s.itemImpact} data-neutral={manualGain === "0%"} data-comp-tip={tip}>{manualGain}</span>}
        {rule &&
          (!impact && rule.requiresReaction ? (
            <span className={s.itemImpact} data-neutral="true" data-comp-tip={tip}>
              0%
            </span>
          ) : (
            <SlotImpactButton
              slot={impact}
              locale={locale}
              inset={inset}
              onImpact={onImpact}
              description={t("Damage gain", "Прирост урона") + " · " + label}
            />
          ))}
        <strong>{label}</strong>
        {rule && (
          <small>
            {next.kind === "crew" && weaknesses ? crew + " × " + weaknesses.guild.pct + "%" : serum ? amount + " " + t("ATK") : effect}
            {next.kind === "weakness" && " " + elNames[currentElement]}
          </small>
        )}
        {!rule && category && <small>{category}</small>}
      </div>
    );
  }

  return (
    <fieldset className={s.contentBar} disabled={disabled} aria-label={title}>
      <div className={s.contentLine}>
        <div className={s.contentHeading}>
          <strong>{title}</strong>
          <SegmentedGroup role="group" aria-label={title} className={s.contentModes}>
            {[...modes, { id: "", name: t("Other", "Другое") }].map(({ id, name }) => (
              <button type="button" key={id} aria-pressed={squad.enemy === id} onClick={() => onMode(id)}>
                {name}
              </button>
            ))}
          </SegmentedGroup>
          <div className={s.contentResistance}>{resistances}</div>
        </div>

        <div className={s.buffSlots} style={{ "--custom-start": start > occupied ? start : "auto" } as CSSProperties}>
          {equipped.map((choice) =>
            tile(
              choice.rule.key,
              { kind: "buff", current: choice },
              name(choice.rule),
              [choice.rule],
            ),
          )}
          {manualElement && tile("weakness", { kind: "weakness" }, enabler, [], elNames[manualElement])}
          {weaknesses && (hasFloor || other.mode === "bygone") && tile(
            "weakness", { kind: "weakness" },
            fce ? floor(wave) : name(weaknesses.bygone),
            weakRule ? [weakRule] : [],
            weakRule ? weakTitle + " · " + elNames[currentElement] : weakTitle + " · 0%",
          )}
          {weaknesses && fce && allies > 0 && tile(
            "crew", { kind: "crew" }, name(weaknesses.guild),
            crewRule ? [crewRule] : [], crewTitle + " · " + crew,
          )}
          {assigned.map(w => {
            const value = starGains.get(w.id) ?? "—";
            const base = player.weapons[w.index].stars;
            const rank = base === w.stars ? "A" + base : "A" + base + " → A" + w.stars;
            const effect = rank + (w.excess ? " · " + byDamage(w.excess) + " " + stats.final : "");
            const tip = slotTooltip({
              title: byTitle, subtitle: w.name, icon: w.item.icon,
              contributions: [{name: "+" + w.bonus + "★", effect, value}],
              gain: {value, label: t("Damage gain", "Прирост урона")},
              desc: byHint,
            });
            return (
              <div className={s.buffTile} key={w.id} data-kind="bygone">
                <button type="button" className={s.buffArt} aria-haspopup="dialog" data-comp-tip={tip}
                  aria-label={byTitle + " · " + w.name + " +" + w.bonus}
                  onClick={() => setPicker({kind: "bygone", id: w.id})}>
                  <Thumb src={w.item.icon} />
                </button>
                <span className={s.itemImpact} data-neutral={value === "0%" || undefined} data-comp-tip={tip}>{value}</span>
                <strong>{w.name}</strong>
                <small>{byTitle} +{w.bonus}★</small>
              </div>
            );
          })}
          {showAdd && tile("add", { kind: "buff" }, add)}
          {customSlots.map((index) => {
            const custom = selection?.custom?.[index];
            const rule = customRule(index, custom, cat, db);
            const label = t("Custom", "Кастом") + " " + index;
            return tile(
              customKey(index),
              { kind: "custom", index },
              rule && custom ? customStatName(custom.stat, locale) : label,
              rule ? [rule] : [],
              rule ? label : undefined,
            );
          })}
        </div>
        <div className={s.buffItems}>
          {consumables.map((g) => {
            const item = g.items.find((i) => i.id === selection?.consumables?.[g.id]);
            const label = localizedUi(g.name, locale);
            return tile(
              g.id,
              { kind: "item", group: g.id },
              item ? localized(item.name, locale) : label,
              item ? consumableRules(g.id, item, cat) : [],
              item ? label : undefined,
            );
          })}
          {gift && tile(gift.key, { kind: "serum" }, serumLabel, hasSerum ? [gift] : [])}
        </div>
      </div>
      <div className={s.contentNotes} aria-live="polite">
        {legacy && (
          <span>
            {t(
              "Import your build again to change food or shots.",
              "Чтобы изменить еду или шприц, импортируйте сборку заново.",
            )}
          </span>
        )}
      </div>
      {editing && advancement && !disabled ? (
        <Modal appearance="tool" size="sm" isOpen viewportTopInset={inset} onClose={close}
          ariaLabel={byTitle + " · " + editing.name} className="info-ui">
          <Modal.Header><Modal.Title>{byTitle} · {editing.name}</Modal.Title></Modal.Header>
          <Modal.Body>
            <div className={s.bygoneRanks}>
              <p>{byHint}</p>
              {Array.from({ length: advancement.maxStars + 1 }, (_, level) => {
                const total = player.weapons[editing.index].stars + level;
                return <button key={level} type="button" aria-pressed={editing.bonus === level}
                  onClick={() => applyStars(editing.id, level)}>
                  <b>+{level}★</b><span>A{Math.min(total, 6)}</span>
                  <span>{total > 6 && byDamage(total - 6) + " " + stats.final}</span>
                </button>;
              })}
            </div>
          </Modal.Body>
        </Modal>
      ) : picker?.kind === "custom" && !disabled ? (
        <CustomBuffEditor
          index={picker.index}
          initial={selection?.custom?.[picker.index]}
          cat={cat}
          db={db}
          inset={inset}
          typeNames={typeNames}
          preview={(value) => preview(customChange(picker.index, value))}
          save={(value) => {
            change(customChange(picker.index, value));
            close();
          }}
          close={close}
        />
      ) : (
        picker &&
        !disabled && (
          <Modal
            appearance="tool"
            size="picker"
            viewportTopInset={inset}
            isOpen
            onClose={close}
            ariaLabel={pickerTitle}
            className={group ? "info-ui" : "info-ui " + s.buffPicker}
          >
            <Modal.Header
              actions={
                picker.kind === "serum" && hasSerum ? (
                  <Button variant="outline" onClick={() => update({ ...selection, otherSerum: undefined })}>
                    {t("Remove", "Удалить")}
                  </Button>
                ) : picker.kind === "weakness" && hasWeakSlot ? (
                  <Button variant="outline" onClick={() => setEncounter()}>{t("Remove", "Удалить")}</Button>
                ) : current || itemId ? (
                  <Button variant="outline" onClick={() => (current ? choose() : selectItem(""))}>
                    {t("Remove", "Удалить")}
                  </Button>
                ) : undefined
              }
            >
              <Modal.Title>
                <LoadoutTitle title={pickerTitle} />
              </Modal.Title>
            </Modal.Header>
            {picker.kind === "serum" ? (
              <Modal.Body>
                <EntityGrid columns={5} gap="sm">
                  {otherSerums.map((mode) => {
                    const rule = db.content?.mentorGifts?.[mode];
                    if (!rule) return null;
                    const label = {
                      world: t("Overworld", "Открытый мир"),
                      bygone: t("Bygone", "Былое"),
                      sequential: t("Sequential Phantasm", "Последовательный фантазм"),
                      fce: "FCE",
                    }[mode];
                    return (
                      <EntityCard key={mode} className={s.buffCard} presentation="picker"
                        title={label} image={icon(rule)} artPosition="center" aspectRatio="square"
                        artZoom={0.8} showTransparencyCheckerboard={false}
                        selected={hasSerum && rule === gift}
                        subtitle={bonus(rule) + " " + t("ATK")}
                        onClick={() => update({ ...selection, otherSerum: mode })} />
                    );
                  })}
                </EntityGrid>
              </Modal.Body>
            ) : group ? (
              <ConsumableChoices
                items={group.items}
                locale={locale}
                food={group.id === "food"}
                selected={itemId}
                onSelect={selectItem}
              />
            ) : (
              <>
                <Modal.Controls className="info-ui">
                  {encounter && (
                    <div className={s.weakControls}>
                      <SegmentedGroup className={s.weakElements} role="group" aria-label={weakTitle}>
                        {weakElements.map(el => (
                          <button key={el} type="button" aria-pressed={pickedElement === el}
                            onClick={() => setElements([el])}>
                            {cat.elementIcons[el]?.icon && <img src={cat.elementIcons[el].icon} alt="" />}
                            {elNames[el]}
                          </button>
                        ))}
                      </SegmentedGroup>
                      {hasFloor && (
                        <Button variant="outline" aria-pressed={!!other.weak}
                          onClick={() => setEncounter({ ...other, weak: !other.weak,
                            weakElement: other.weak ? currentElement : pickedElement })}>
                          {weakTitle} · {elNames[other.weak ? currentElement : pickedElement]} · {other.weak ? t("Remove", "Удалить") : add}
                        </Button>
                      )}
                    </div>
                  )}
                  {choices.length > 4 && (
                    <>
                      <CatalogSearch
                        value={query}
                        onChange={search}
                        placeholder={t("Search…")}
                        debounceMs={80}
                      />
                      {choices.some((c) => c.rule.elements?.length === 1) && (
                        <LoadoutFilters
                          locale={locale}
                          elements={{ selected: elements, onChange: setElements }}
                        />
                      )}
                    </>
                  )}
                  <div className={s.buffActions}>
                    {customSlots.filter(index => !selection?.custom?.[index]).map((index) => (
                      <Button
                        key={index}
                        variant="outline"
                        onClick={() => setPicker({ kind: "custom", index })}
                      >
                        {t("Custom", "Кастом")} {index}
                      </Button>
                    ))}
                  </div>
                </Modal.Controls>
                <Modal.Body>
                  <EntityGrid
                    columns={5}
                    gap="sm"
                    empty={!filtered.length && !options.length && !(picker.kind === "buff" && available.length)}
                    emptyTitle={t("No results", "Нет результатов")}
                  >
                    {!choosingCrew && filtered.map((choice) => {
                      const { rule } = choice;
                      return (
                        <EntityCard
                          key={rule.key}
                          className={rule === mentor ? s.mentorCard : s.buffCard}
                          presentation="picker"
                          title={name(rule)}
                          image={icon(rule)}
                          artPosition="center"
                          aspectRatio="square"
                          artZoom={0.88}
                          showTransparencyCheckerboard={false}
                          dataId={rule.key}
                          selected={rule.key === current?.rule.key}
                          subtitle={bonus(rule) + " " + stat(rule)}
                          raritySlot={
                            choice.slot !== undefined ? (
                              <span className={s.buffSocket}>
                                <OowSlotMark
                                  slot={choice.slot}
                                  label={t("Slot", "Слот") + " " + choice.slot}
                                />
                              </span>
                            ) : (
                              <span className={s.buffTag}>{team}</span>
                            )
                          }
                          badges={
                            rule.elements?.length === 1
                              ? [
                                  <LoadoutBadges
                                    key="element"
                                    elements={rule.elements}
                                    role=""
                                    locale={locale}
                                  />,
                                ]
                              : []
                          }
                          footerSlot={<GameRichText density="compact" text={localized(rule, locale)} />}
                          onClick={() => choose(choice)}
                        />
                      );
                    })}
                    {picker.kind === "buff" && !current && available.map(w => (
                      <EntityCard key={w.id} className={s.buffCard} presentation="picker"
                        title={byTitle + " · " + w.name} image={w.item.icon}
                        artPosition="center" aspectRatio="square" artZoom={0.8}
                        showTransparencyCheckerboard={false}
                        subtitle={"A" + w.stars + " · +1…+" + advancement?.maxStars + "★"}
                        footerSlot={<p>{t("Weapon advancement", "Пробуждение оружия")}</p>}
                        onClick={() => setPicker({kind: "bygone", id: w.id})} />
                    ))}
                    {encounter && weaknesses && allies > 0 && (
                      <EntityCard className={s.buffCard} presentation="picker"
                        title={"FCE · " + name(weaknesses.guild)} image={icon(weaknesses.guild)}
                        artPosition="center" aspectRatio="square" artZoom={0.8}
                        showTransparencyCheckerboard={false} selected={!!crewRule}
                        subtitle={"+" + (fce ? crew : allies) * weaknesses.guild.pct + "% " + stats[weaknesses.guild.stat]}
                        footerSlot={<p>{crewTitle} · {fce ? crew : allies} × {weaknesses.guild.pct}%</p>}
                        onClick={() => setPicker({ kind: "crew" })} />
                    )}
                    {options.map((option) => (
                      <EntityCard key={option.label} className={s.buffCard} presentation="picker"
                        title={option.label} image={option.image} artPosition="center" aspectRatio="square"
                        artZoom={choosingCrew ? 0.8 : 0.62} showTransparencyCheckerboard={false}
                        selected={option.selected}
                        subtitle={option.amount === null ? option.stat : "+" + option.amount + "% " + option.stat}
                        badges={!choosingCrew && pickedElement ? [
                          <LoadoutBadges key="element" elements={[pickedElement]} role="" locale={locale} />,
                        ] : []}
                        footerSlot={choosingCrew ? undefined : <p>{option.amount === null ? t("Titan only", "Только Титан") : weakTitle}</p>}
                        onClick={() => setEncounter(option.next)} />
                    ))}
                  </EntityGrid>
                </Modal.Body>
              </>
            )}
          </Modal>
        )
      )}
    </fieldset>
  );
}
