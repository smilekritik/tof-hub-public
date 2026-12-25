"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { GameBadge, GameRichText, formatGameRichText, type BadgeVariant } from "@tof-hub/ui";
import { orderedMatrixEffectPieceCount } from "@tof-hub/game-domain";
import { useI18n } from "@/lib/i18n";
import { localeText } from "@/lib/i18n/text";
import { getMatricesStrings } from "@/features/info-sections/matrices/copy";
import {
  CANONICAL_CHAR_ID_MAP,
  MATRIX_SLOT_CONFIGS,
} from "@/features/info-sections/matrices/constants";
import type { PetModuleFamily } from "@/features/info-sections/pets/types";
import { normalizePetStats } from "@/features/info-sections/pets/pet-stats";
import { getPetsStrings } from "@/features/info-sections/pets/copy";
import { getDishCornerBadges } from "@/features/info-sections/food/constants";
import { foodQuality } from "@/features/info-sections/food/food-quality";
import { RichTextDisplay } from "@/features/info-sections/common/format-rich-text";
import { localizeEffectLines } from "@/features/info-sections/food/effect-lines";
import food from "@/features/info-sections/food/food.module.css";
import type { InfoCardConfig } from "./types";
import { availableItem, type InfoHubPreview } from "./preview-data";
import { prepareInfoImages } from "./prepare-preview";
import {
  Arrow,
  Choice,
  href,
  InfoPanel,
  itemName,
  ModeChoice,
  Pending,
  Pic,
  Picker,
  SmallBadge,
  type Mode,
} from "./preview-parts";
import { ArtsShowcase, CosmeticsShowcase } from "./gallery-showcase";
import styles from "./showcase-previews.module.css";

type Props = { data: InfoHubPreview; loading: boolean; retry: () => void };
const num = (n: number | undefined, locale: string) =>
  typeof n === "number" && Number.isFinite(n) ? n.toLocaleString(locale) : "—";
const textFor = (
  item: { desc?: string; description?: string; desc_en?: string; desc_ru?: string } | undefined,
  locale: string,
) =>
  locale === "ru"
    ? item?.desc_ru || item?.desc || item?.description || item?.desc_en || ""
    : item?.desc || item?.description || item?.desc_en || "";

function Matrices({ data, loading, retry }: Props) {
  const { locale } = useI18n(),
    t = localeText(locale),
    strings = getMatricesStrings(locale);
  const [picked, setPicked] = useState(""),
    [pieceCount, setPieceCount] = useState(2),
    [rank, setRank] = useState(3);
  const group = data.matrices, records = group?.rows ?? [];
  const selected = records.find((item) => item.id === picked) ?? records[0] ?? null,
    item = availableItem(group, selected?.id);
  const carrier = item?.carriers?.[0],
    slug = carrier
      ? CANONICAL_CHAR_ID_MAP[(carrier.char_id ?? "").toLowerCase()] ||
        CANONICAL_CHAR_ID_MAP[(carrier.weapon_id ?? "").toLowerCase()] ||
        CANONICAL_CHAR_ID_MAP[(item?.id ?? "").toLowerCase()] ||
        carrier.char_id
      : undefined;
  const charHref = slug ? href("simulacra", { server: "gacha", char: slug }) : null;
  const charName =
    locale === "ru"
      ? carrier?.char_name_ru || carrier?.name_ru || carrier?.name
      : carrier?.char_name_en || carrier?.name_en || carrier?.name;
  const weaponName =
    locale === "ru"
      ? carrier?.weapon_name_ru || carrier?.weapon_name
      : carrier?.weapon_name_en || carrier?.weapon_name;
  const effects = item?.effects ?? [],
    effect =
      effects.find((row, index) => orderedMatrixEffectPieceCount(row, index) === pieceCount) ??
      effects[0];
  const count = effect
    ? orderedMatrixEffectPieceCount(effect, effects.indexOf(effect))
    : pieceCount;
  const star = effect?.stars?.find((row) => row.star === rank) ?? effect?.stars?.at(-1);
  const links = charHref
    ? [
        ...new Set(
          [
            carrier?.char_name_en,
            carrier?.char_name_ru,
            carrier?.weapon_name_en,
            carrier?.weapon_name_ru,
          ].filter((v): v is string => Boolean(v)),
        ),
      ].map((label) => ({ label, href: charHref }))
    : [];
  const scroll = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (scroll.current) { scroll.current.scrollTop = 0; scroll.current.scrollLeft = 0; }
  }, [picked, rank, pieceCount, locale]);
  return (
    <InfoPanel
      id="matrices"
      title={t("Matrix sets", "Матрицы и комплекты")}
      description={t(
        "Matrix set effects, star-rank scaling and associated characters.",
        "Эффекты комплектов, усиление по звёздам и персонажи-носители.",
      )}
      count={group?.total}
      href={href("matrices", selected ? { suit: selected.id } : {})}
      action={t("Open set", "Открыть комплект")}
    >
      <div className={styles.stack}>
        <Picker
          records={records}
          selected={selected?.id}
          onChange={setPicked}
          label={t("Matrix sets", "Комплекты матриц")}
          name={itemName}
          image={(item) => item.icon || item.piece_icon}
        />
        {item ? (
          <div className={styles.matrixSpot}>
            <figure className={styles.matrixMedia}>
              <div>
                <Pic
                  src={item.icon || item.piece_icon || item.suit_portrait}
                  alt={itemName(item)}
                />
              </div>
              <div className={styles.slotIcons} aria-label={strings.matrixPieces}>
                {MATRIX_SLOT_CONFIGS.map((cfg) => {
                  const piece = item.pieces?.find((p) => Number(p.slot) === cfg.slot);
                  return piece ? (
                    <span
                      key={cfg.slot}
                      role="img"
                      title={`${strings[cfg.labelKey]} — ${piece.name || piece.name_en || ""}`}
                      aria-label={`${strings[cfg.labelKey]} — ${piece.name || piece.name_en || ""}`}
                    >
                      <Pic src={cfg.iconPath} />
                    </span>
                  ) : null;
                })}
              </div>
            </figure>
            <div className={styles.matrixDetail}>
              <header>
                <h3>{itemName(item)}</h3>
                <GameBadge
                  className={styles.matrixRarity}
                  variant={(item.quality || "ssr").toLowerCase() as BadgeVariant}
                  size="sm"
                >
                  {item.quality}
                </GameBadge>
              </header>
              {carrier ? (
                <div className={styles.carrier}>
                  <Pic src={carrier.icon || carrier.icon_thumb} />
                  {charHref ? (
                    <Link prefetch={false} href={charHref}>
                      {charName}
                      {weaponName ? (
                        <span className={styles.carrierWeapon}> · {weaponName}</span>
                      ) : null}
                    </Link>
                  ) : (
                    <span>
                      {charName}
                      {weaponName ? (
                        <span className={styles.carrierWeapon}> · {weaponName}</span>
                      ) : null}
                    </span>
                  )}
                </div>
              ) : null}
              <div className={styles.matrixControls}>
                <Choice<number>
                  value={count}
                  onChange={setPieceCount}
                  label={t("Set pieces", "Части комплекта")}
                  options={effects.map((entry, index) => {
                    const pieces = orderedMatrixEffectPieceCount(entry, index);
                    return [pieces, `${pieces} ${t("pieces", "части")}`];
                  })}
                />
                <Choice<number>
                  value={star?.star ?? rank}
                  onChange={setRank}
                  label={strings.starRank}
                  options={(effect?.stars ?? []).map((row) => [row.star, `★${row.star}`])}
                />
              </div>
              <div
                className={styles.matrixEffect}
                ref={scroll}
                role="region"
                tabIndex={0}
                aria-label={t("Set effect", "Эффект комплекта")}
                data-piece-count={count}
                data-buff-id={star?.buff_id ?? undefined}
              >
                {star ? (
                  <GameRichText
                    text={star.rich || star.text || star.text_en || ""}
                    rank={star.star}
                    links={links}
                  />
                ) : (
                  <p>{t("Effect unavailable in snapshot.", "Эффект отсутствует в выгрузке.")}</p>
                )}
              </div>
            </div>
          </div>
        ) : (
          <Pending loading={loading} retry={retry} />
        )}
      </div>
    </InfoPanel>
  );
}
function Relics({ data, loading, retry }: Props) {
  const { locale } = useI18n(),
    t = localeText(locale);
  const [mode, setMode] = useState<Mode>("gacha"),
    [picked, setPicked] = useState(""),
    [rank, setRank] = useState(1),
    [tab, setTab] = useState<"base" | "adv">("base");
  const choiceEpoch = useRef(0);
  const group = data.relics?.[mode], records = group?.rows ?? [];
  const selected = records.find((item) => item.id === picked) ?? records[0] ?? null,
    item = availableItem(group, selected?.id);
  const effect = item?.stars?.find((entry) => entry.star === rank) ?? item?.stars?.[0];
  const property = item?.property;
  const propertyLabel = property
    ? (
        {
          Attack: t("Attack", "Атака"),
          Assist: t("Assist", "Поддержка"),
          Defense: t("Defense", "Защита"),
          Function: t("Function", "Функция"),
          Survive: t("Survive", "Выживание"),
        } as Record<string, string>
      )[property] || property
    : undefined;
  const reset = () => {
    setRank(1);
    setTab("base");
  };
  return (
    <InfoPanel
      id="relics"
      title={t("Relics & gadgets", "Реликвии")}
      description={t(
        "Relic effects, advancements and cooldowns.",
        "Эффекты, улучшения и перезарядка реликвий.",
      )}
      controls={
        <ModeChoice
          value={mode}
          choiceEpoch={choiceEpoch}
          prepare={(next) => { const row = data.relics?.[next].rows[0]; return prepareInfoImages([row?.drawing || row?.card_image || row?.item_icon]); }}
          onChange={(next) => {
            setMode(next);
            setPicked("");
            reset();
          }}
        />
      }
      href={href("relics", { server: mode, ...(selected ? { relic: selected.id } : {}) })}
      catalog={href("relics", { server: mode })}
      count={group?.total}
      action={t("Open relic", "Открыть реликвию")}
    >
      <div className={styles.stack}>
        <Picker
          records={records}
          selected={selected?.id}
          onChange={(id) => {
            setPicked(id);
            reset();
          }}
          label={t("Latest in catalog", "Последние в каталоге")}
          name={itemName}
          image={(item) => item.item_icon || item.attack_icon || item.card_image}
          prepare={(item) => prepareInfoImages([item.drawing || item.card_image || item.item_icon])}
          choiceEpoch={choiceEpoch}
        />
        {item ? (
          <div className={styles.relicSpot} data-panel={tab}>
            <div className={styles.relicArt}>
              <Pic src={item.drawing || item.card_image || item.item_icon} alt={itemName(item)} />
            </div>
            <div className={styles.relicInfo}>
              <header className={styles.entityHead}>
                <div className={styles.badgeRow}>
                  <SmallBadge value={item.quality} />
                  <SmallBadge
                    value={property}
                    icon={
                      property
                        ? `/datamine/shared/assets/icons/relics/type_${property.toLowerCase()}.webp`
                        : undefined
                    }
                    label={propertyLabel}
                  />
                  {typeof item.cooldown === "number" && item.cooldown > 0 ? (
                    <span>
                      {t("Cooldown", "Перезарядка")}{" "}
                      <b>
                        {num(item.cooldown, locale)} {t("s", "с")}
                      </b>
                    </span>
                  ) : null}
                </div>
                <h3>{itemName(item)}</h3>
              </header>
              <div className={styles.mobileSwitch}>
                <Choice<"base" | "adv">
                  value={tab}
                  onChange={setTab}
                  options={[
                    ["base", t("Effect", "Эффект")],
                    ["adv", t("Advancements", "Улучшения")],
                  ]}
                  label={t("Relic details", "Сведения о реликвии")}
                />
              </div>
              <section className={`${styles.effectCard} ${styles.relicBase}`}>
                <h4>{t("Base effect", "Базовый эффект")}</h4>
                <div className={styles.scroll} tabIndex={0}>
                  <GameRichText text={textFor(item, locale)} />
                </div>
              </section>
              <section className={`${styles.effectCard} ${styles.relicAdv}`}>
                <header className={styles.effectHead}>
                  <h4>{t("Advancements", "Улучшения")}</h4>
                  <Choice<number>
                    value={effect?.star ?? rank}
                    onChange={setRank}
                    options={(item.stars ?? []).map((s) => [s.star, `${s.star}★`])}
                    label={t("Advancement level", "Уровень улучшения")}
                  />
                </header>
                <div className={styles.scroll} tabIndex={0}>
                  <GameRichText text={textFor(effect, locale)} />
                </div>
              </section>
            </div>
          </div>
        ) : (
          <Pending loading={loading} retry={retry} />
        )}
      </div>
    </InfoPanel>
  );
}
/** Keep the actual game text in the native renderer; when it does not fit, show a sentence excerpt and its exact link. */
function FitPetEffect({ text, href: open, label }: { text: string; href: string; label: string }) {
  const { locale } = useI18n(),
    box = useRef<HTMLDivElement>(null),
    probe = useRef<HTMLDivElement>(null);
  const [choice, setChoice] = useState({ source: text, text, shortened: false });
  useLayoutEffect(() => {
    const area = box.current,
      measure = probe.current;
    if (!area || !measure) return;
    let lastSize = "";
    const select = () => {
      if (!area.clientWidth || !area.clientHeight) return;
      const size = `${area.clientWidth}:${area.clientHeight}`;
      if (lastSize === size) return;
      lastSize = size;
      measure.style.width = `${area.clientWidth}px`;
      const fits = (value: string, reserve = 0) => {
        measure.innerHTML = formatGameRichText(value);
        return measure.getBoundingClientRect().height + reserve <= area.clientHeight + 1;
      };
      let display = text,
        shortened = false;
      if (!fits(text)) {
        const segments = Array.from(
          new Intl.Segmenter(locale, { granularity: "sentence" }).segment(text),
        ).map((v) => v.segment);
        let lo = 1,
          hi = segments.length - 1,
          best = 0;
        while (lo <= hi) {
          const mid = (lo + hi) >> 1;
          if (fits(segments.slice(0, mid).join("").trim(), 19)) {
            best = mid;
            lo = mid + 1;
          } else hi = mid - 1;
        }
        display = segments.slice(0, best).join("").trim();
        shortened = true;
      }
      setChoice((old) =>
        old.source === text && old.text === display && old.shortened === shortened
          ? old
          : { source: text, text: display, shortened },
      );
    };
    select();
    const observer = new ResizeObserver(select);
    observer.observe(area);
    return () => observer.disconnect();
  }, [text, locale]);
  const shown = choice.source === text ? choice : { source: text, text, shortened: false };
  return (
    <div ref={box} className={styles.fitEffect}>
      {shown.text ? <GameRichText text={shown.text} /> : null}
      {shown.shortened ? (
        <Link href={open} prefetch={false} className={styles.effectMore}>
          {label} ↗
        </Link>
      ) : null}
      <div ref={probe} aria-hidden="true" className={`game-rich-text ${styles.fitMeasure}`} />
    </div>
  );
}
function Pets({ data, loading, retry }: Props) {
  const { locale } = useI18n(),
    t = localeText(locale),
    strings = getPetsStrings(locale);
  const [mode, setMode] = useState<Mode>("gacha"),
    [picked, setPicked] = useState(""),
    [skill, setSkill] = useState(0),
    [rank, setRank] = useState(4),
    [tab, setTab] = useState<"skills" | "modules">("skills");
  const choiceEpoch = useRef(0);
  const group = data.pets?.modes[mode], records = group?.rows ?? [];
  const selected = records.find((item) => item.id === picked) ?? records[0] ?? null,
    detail = availableItem(group, selected?.id),
    item = detail ? normalizePetStats(detail) : null;
  const actualLevel = mode === "mmo" ? 1 : item?.stats_progression?.max_level,
    stats = actualLevel != null ? item?.stats_progression?.levels?.[String(actualLevel)] : null;
  const skills = item?.skills ?? [],
    active = skills[skill] ?? skills[0];
  const cooldown = (active as (typeof active & { cooldown?: number }) | undefined)?.cooldown;
  const family = data.pets?.modules ?? [];
  const ownKeys = new Set(
    [item?.id, item?.name, item?.name_en, item?.name_ru]
      .filter(Boolean)
      .map((v) => String(v).toLowerCase().trim()),
  );
  const ownerKeys = (module: PetModuleFamily) =>
    [module.owner_id, module.owner, module.owner_en, module.owner_ru]
      .filter(Boolean)
      .map((v) => String(v).toLowerCase().trim());
  const own = family.find((module) => ownerKeys(module).some((key) => ownKeys.has(key)));
  const module =
    mode === "gacha"
      ? (own ??
        family.find((m) => m.family_id === "ssr_1" && !ownerKeys(m).length) ??
        family.find((m) => !ownerKeys(m).length))
      : undefined;
  const moduleLevel =
    module?.levels?.find((level) => level.level === rank) ?? module?.levels?.at(-1);
  const moduleHref = module
    ? href("pets", { server: "gacha", category: "modules", module: module.family_id || module.id })
    : href("pets", { server: mode });
  const element = item?.element_norm || item?.element || "",
    role = item?.role_norm || item?.role || "";
  const elemConfig = (
    {
      phys: ["wu", strings.elemPhys],
      physical: ["wu", strings.elemPhys],
      fire: ["huo", strings.elemFlame],
      flame: ["huo", strings.elemFlame],
      frost: ["bing", strings.elemFrost],
      volt: ["lei", strings.elemVolt],
      altered: ["powers", strings.elemAltered],
    } as Record<string, [string, string]>
  )[element];
  const roleConfig = (
    {
      dps: ["qianggong", "DPS"],
      tank: ["fangyu", t("Tank", "Танк")],
      healer: ["zengyi", t("Healer", "Хил")],
      benediction: ["zengyi", t("Benediction", "Благословение")],
    } as Record<string, [string, string]>
  )[role];
  const reset = () => {
    setSkill(0);
    setRank(4);
    setTab("skills");
  };
  return (
    <InfoPanel
      id="pets"
      title={t("Smart servants", "Боевые спутники")}
      description={t(
        "Servant stats, combat skills and skill modules.",
        "Характеристики, боевые навыки и модули спутников.",
      )}
      controls={
        <ModeChoice
          value={mode}
          choiceEpoch={choiceEpoch}
          prepare={(next) => { const row = data.pets?.modes[next].rows[0]; return prepareInfoImages([row?.photo || row?.icon]); }}
          onChange={(value) => {
            setMode(value);
            setPicked("");
            reset();
          }}
        />
      }
      catalog={href("pets", { server: mode })}
      href={href("pets", { server: mode, ...(selected ? { pet: selected.id } : {}) })}
      count={group?.total}
      action={t("Open servant", "Открыть спутника")}
    >
      <div className={styles.stack}>
        <Picker
          records={records}
          selected={selected?.id}
          onChange={(id) => {
            setPicked(id);
            reset();
          }}
          label={t("Latest combat servants", "Последние боевые спутники")}
          name={itemName}
          image={(item) => item.icon || item.photo}
          prepare={(item) => prepareInfoImages([item.photo || item.icon])}
          choiceEpoch={choiceEpoch}
        />
        {item ? (
          <div className={styles.petSpot}>
            <div className={styles.petProfile}>
              <header className={styles.entityHead}>
                <div className={styles.badgeRow}>
                  <SmallBadge value={item.quality} />
                  <SmallBadge
                    value={element}
                    icon={
                      elemConfig
                        ? `Hotta/Content/Resources/UI/wuqi/icon_element_${elemConfig[0]}`
                        : undefined
                    }
                    label={elemConfig?.[1]}
                  />
                  <SmallBadge
                    value={role}
                    icon={
                      roleConfig
                        ? `Hotta/Content/Resources/UI/wuqi/icon_${roleConfig[0]}`
                        : undefined
                    }
                    label={roleConfig?.[1]}
                  />
                </div>
                <h3>{itemName(item)}</h3>
              </header>
              <div className={styles.petArt}>
                <Pic src={item.photo || item.icon} alt={itemName(item)} />
              </div>
              {stats ? (
                <section className={styles.petStats}>
                  <h4>
                    {t("Stats · Lv. ", "Характеристики · Ур. ")}
                    {actualLevel}
                  </h4>
                  <dl>
                    {[
                      [t("ATK", "АТК"), num(stats.atk, locale)],
                      [t("Crit", "Крит"), num(stats.crit, locale)],
                      [
                        t("Crit DMG", "Крит. урон"),
                        typeof stats.crit_dmg === "number"
                          ? `${num(stats.crit_dmg * 100, locale)}%`
                          : "—",
                      ],
                    ].map(([label, value]) => (
                      <div key={label}>
                        <dt>{label}</dt>
                        <dd>{value}</dd>
                      </div>
                    ))}
                  </dl>
                </section>
              ) : null}
            </div>
            <div className={styles.petDetails} data-module={Boolean(module)} data-panel={tab}>
              {module ? (
                <div className={styles.mobileSwitch}>
                  <Choice<"skills" | "modules">
                    value={tab}
                    onChange={setTab}
                    options={[
                      ["skills", t("Skills", "Навыки")],
                      ["modules", t("Modules", "Модули")],
                    ]}
                    label={t("Servant details", "Сведения о спутнике")}
                  />
                </div>
              ) : null}
              <section className={`${styles.effectCard} ${styles.petSkills}`}>
                <h4>{t("Combat skills", "Боевые навыки")}</h4>
                <div
                  className={styles.skillButtons}
                  role="group"
                  aria-label={t("Select a skill", "Выбор навыка")}
                >
                  {skills.map((s, i) => (
                    <button
                      type="button"
                      key={i}
                      aria-pressed={i === skill}
                      onClick={() => setSkill(i)}
                      title={s.name}
                    >
                      <Pic src={s.icon} />
                      <span>{s.name || s.name_en}</span>
                    </button>
                  ))}
                </div>
                <div className={styles.scroll} tabIndex={0}>
                  {active ? (
                    <>
                      <div className={styles.skillName}>
                        <b>{active.name || active.name_en}</b>
                        {typeof cooldown === "number" && cooldown > 0 ? (
                          <small>
                            {t("Cooldown", "Перезарядка")} {num(cooldown, locale)} {t("s", "с")}
                          </small>
                        ) : null}
                      </div>
                      <FitPetEffect
                        text={active.description || active.description_en || ""}
                        href={
                          href("pets", { server: mode, pet: item.id }) + `#pet-skill-${skill + 1}`
                        }
                        label={t("Full skill description", "Полное описание навыка")}
                      />
                    </>
                  ) : null}
                </div>
              </section>
              {module && moduleLevel ? (
                <section className={`${styles.effectCard} ${styles.petModule}`}>
                  <header className={styles.effectHead}>
                    <h4>{t("Module example", "Пример модуля")}</h4>
                    <Choice<number>
                      value={moduleLevel.level}
                      onChange={setRank}
                      options={(module.levels ?? []).map((level) => [
                        level.level,
                        ["I", "II", "III", "IV"][level.level - 1] || level.level,
                      ])}
                      label={t("Module level", "Уровень модуля")}
                    />
                  </header>
                  <div className={styles.moduleMeta}>
                    <Pic src={moduleLevel.icon || module.icon} />
                    <div>
                      <b>
                        {(locale === "ru" ? moduleLevel.name_ru : moduleLevel.name_en) ||
                          moduleLevel.name_en ||
                          moduleLevel.id}
                      </b>
                      <small>
                        {own ? strings.moduleExclusive : strings.moduleUniversal} ·{" "}
                        {t("Load", "Нагрузка")}{" "}
                        {num(moduleLevel.need_load ?? module.need_load, locale)}
                      </small>
                    </div>
                    <Link
                      prefetch={false}
                      href={moduleHref}
                      aria-label={t("Open module", "Открыть модуль")}
                    >
                      <Arrow />
                    </Link>
                  </div>
                  <div className={styles.scroll} tabIndex={0}>
                    <FitPetEffect
                      text={
                        (locale === "ru" ? moduleLevel.desc_ru : moduleLevel.desc_en) ||
                        moduleLevel.desc_en ||
                        ""
                      }
                      href={moduleHref}
                      label={t("Full module description", "Полное описание модуля")}
                    />
                  </div>
                </section>
              ) : null}
            </div>
          </div>
        ) : (
          <Pending loading={loading} retry={retry} />
        )}
      </div>
    </InfoPanel>
  );
}
function Food({ data, loading, retry }: Props) {
  const { locale } = useI18n(),
    t = localeText(locale),
    [picked, setPicked] = useState("");
  const group = data.food?.dishes, records = group?.rows ?? [];
  const selected = records.find((item) => item.id === picked) ?? records[0] ?? null,
    item = availableItem(group, selected?.id);
  const open = href("food", {
      server: "gacha",
      view: "dishes",
      ...(selected ? { item: selected.id } : {}),
    }),
    catalog = href("food", { server: "gacha", view: "dishes" }),
    quality = foodQuality(item?.rarity, locale);
  const categories = [
    ["dishes", t("Dishes", "Блюда"), group?.total],
    ["potions", t("Potions", "Зелья"), data.food?.potions],
    ["ingredients", t("Ingredients", "Ингредиенты"), data.food?.ingredients],
  ] as const;
  const markers = item ? getDishCornerBadges(item, locale === "ru") : null;
  const effects = item ? localizeEffectLines(item.formatted_effects ?? [], locale) : [];
  return (
    <InfoPanel
      id="food"
      title={t("Food & recipes", "Еда и рецепты")}
      description={t(
        "Dishes, their effects, recipes and ingredient sources.",
        "Блюда, их эффекты, рецепты и места получения ингредиентов.",
      )}
      href={open}
      catalog={catalog}
      action={t("Open recipe", "Открыть рецепт")}
    >
      <div className={styles.foodStack}>
        <nav
          className={styles.foodCatalog}
          aria-label={t("Food catalog sections", "Разделы каталога еды")}
        >
          {categories.map(([id, label, count]) => (
            <Link key={id} href={href("food", { server: "gacha", view: id })} prefetch={false}>
              {label} <b>{count ?? "—"}</b>
              <span aria-hidden="true">↗</span>
            </Link>
          ))}
        </nav>
        <Picker
          records={records}
          selected={selected?.id}
          onChange={setPicked}
          label={t("Example dishes", "Примеры блюд")}
          name={itemName}
          image={(item) => item.icon}
        />
        {item ? (
          <article
            className={styles.foodSelected}
            data-dish-id={item.id}
            data-rarity={(item.rarity || "N").toLowerCase()}
          >
            <div className={styles.foodMain}>
              <div className={styles.foodIdentity}>
                <Link
                  href={open}
                  prefetch={false}
                  className={`${food.iconBox} ${quality.iconClass} ${styles.foodArt}`}
                >
                  <Pic src={item.icon} alt={itemName(item)} />
                  {markers &&
                    (["tl", "tr"] as const).map((key) => {
                      const marker = markers[key];
                      return marker ? (
                        <span
                          key={key}
                          title={marker.title}
                          className={`${key === "tl" ? food.cornerBadgeTL : food.cornerBadgeTR} ${marker.isHeal ? food.cornerBadgeHeal : ""}`}
                        >
                          <Pic src={marker.icon} className={food.cornerBadgeIcon} />
                        </span>
                      ) : null;
                    })}
                </Link>
                <div>
                  <div className={styles.badgeRow}>
                    <GameBadge variant={quality.variant} className={food.foodRarityBadge} size="sm">
                      {quality.label}
                    </GameBadge>
                    {item.star ? (
                      <span className={styles.foodStars}>{"★".repeat(item.star)}</span>
                    ) : null}
                  </div>
                  <h3>{itemName(item)}</h3>
                  {locale === "ru" && item.name_en !== item.name_ru ? (
                    <small>{item.name_en}</small>
                  ) : null}
                </div>
              </div>
              <div className={styles.foodEffects}>
                <h4>{t("Dish effects", "Эффекты блюда")}</h4>
                {(effects.length ? effects : [item.effect_text || ""]).map((line, i) => (
                  <div key={i} className={food.effectText}>
                    <RichTextDisplay text={line} />
                  </div>
                ))}
              </div>
            </div>
            <section className={styles.foodRecipe}>
              <h4>{t("Recipe ingredients", "Ингредиенты по рецепту")}</h4>
              <div>
                {item.recipe?.ingredients?.map((ingredient) => (
                  <Link
                    key={ingredient.id}
                    prefetch={false}
                    className={`${food.ingredientChip} ${styles.ingredient}`}
                    data-rarity={(ingredient.rarity || "N").toLowerCase()}
                    href={href("food", {
                      server: "gacha",
                      view: "ingredients",
                      item: ingredient.id,
                    })}
                    title={`${itemName(ingredient)} ×${ingredient.count}`}
                  >
                    <span className={food.ingredientIconStage}>
                      <Pic src={ingredient.icon} className={food.ingredientIcon} />
                      <span className={food.ingredientCountBadge}>×{ingredient.count}</span>
                    </span>
                    <span className={food.ingredientName}>{itemName(ingredient)}</span>
                  </Link>
                ))}
              </div>
            </section>
          </article>
        ) : (
          <Pending loading={loading} retry={retry} />
        )}
      </div>
    </InfoPanel>
  );
}
export function InfoCatalogShowcase({ card, ...props }: Props & { card: InfoCardConfig }) {
  switch (card.id) {
    case "matrices":
      return <Matrices {...props} />;
    case "relics":
      return <Relics {...props} />;
    case "pets":
      return <Pets {...props} />;
    case "food":
      return <Food {...props} />;
    case "cosmetics":
      return <CosmeticsShowcase data={props.data.cosmetics} loading={props.loading} retry={props.retry} />;
    case "arts":
      return <ArtsShowcase data={props.data.arts} loading={props.loading} retry={props.retry} />;
  }
}
