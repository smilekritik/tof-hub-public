"use client";
import dynamic from "next/dynamic";
import { createContext, useContext, Fragment, useCallback, useMemo, useState, useRef, useEffect, useLayoutEffect, type Dispatch, type SetStateAction, type ReactNode, type MouseEvent } from "react";
import {
  Button,
  Dialog,
  EmptyState,
  useToast,
  Modal,
  Tooltip,
  GameRichText,
  FilterChip,
  CatalogSearch,
} from "@tof-hub/ui";
import { useLocale } from "@/lib/i18n";
import { localized } from "@tof-hub/i18n";
import { gameAsset } from "@tof-hub/game-assets";
import { contentModeLabel } from "./content";
import { copyText } from "@/lib/clipboard";
import { scrollToSection } from "@/lib/scroll-to-section";
import { MULTYPE_COPY } from "../datamine/multype/multype-copy";
import { MultypeGuideLink } from "../datamine/multype/guide-link";
import { multiplierColumn, multiplierStatLabels } from "./stat-labels";
import { OWNER_CHANGED, OWNER_KEY, readBrowserOwner } from "../players/browser-owner";
import { DRAFT_KEY } from "../build/draft-key";
import { latestBrowserBuild, RANKING_BUILD_KEY } from "../build/ranking-build";
import { calculationHash, readCalculation } from "./calculation-link";
import { focusPlayer, readBoard, saveBoard, type Squad } from "./saved-squad";
import { localeText } from "@/lib/i18n/text";
import { useGameData } from "@/lib/game-data-client";
import { useSiteHeaderInset } from "@/components/site-shell/use-site-header-inset";
import { RouteLoading } from "@/components/site-shell/route-loading";
import { useAnimatedDetails } from "../info-sections/common/use-animated-details";
import {
  resistanceImpact,
  settingId,
  buffValue,
  buffLinks,
  setLinkPartner,
  type BuffCatalog,
  type BuffLine,
} from "@tof-hub/game-domain";
import type { BuildCatalog } from "../build/types";
import { PRESET_LIST, restorePresetMarks } from "../comp/presets";
import { compPresetPath, deserializeSquadState } from "../comp/codecs";
import { CompTooltip, type TipEffect } from "../comp/components/CompTooltip";
import { CompPresetSelect } from "../comp/components/CompPresetSelect";
import { movePlayerInList } from "../comp/state";
import { getCompStrings } from "../comp/copy";
import { activeRoleResonance } from "../build/weapon-resonances";
import { categoryLabel, attributeLabel, buffFileLabel } from "../datamine/multype/multype-labels";
import { Equipment, bossCritIcon, Thumb, sourceIcon, contentArt, label } from "./equipment";
import {
  player,
  presetTeam,
  applyDefaultConsumables,
  applyEncounterPreset,
  matchPresetElement,
  presetLineup,
  compPreset,
  calculate,
  collect,
  incomingBuff,
  partyResistance,
  effectRows,
  type ImpactMode,
  type SlotImpact,
  effectModule,
  effectImpact,
  stackingComparison,
  slotBreakdown,
  impactText,
  matrixOwner,
  groupEffects,
  type Player,
} from "./model";
import { TeamEffects } from "./team-effects";
import type { TeamRule } from "./team-catalog";
import rv from "../build/build.module.css";
import { ContentBar } from "./content-bar";
import tipStyles from "../comp/components/slot-tip.module.css";
import s from "./style.module.css";

const MultiplierTable = dynamic(() => import("./multiplier-table"));

// Presets, Comp links and older saved boards can put the selected player last.
// Keep the other players in their original relative order.
function mainFirst(squad: Squad) {
  const index = squad.players.findIndex(p => p.id === squad.target);
  return index > 0 ? { ...squad, players: movePlayerInList(squad.players, index, 0) } : squad;
}

export function MultiplierPage() {
  const cat = useGameData<BuildCatalog>("build-page", { namespace: "" });
  const rules = useGameData<BuffCatalog>("multiplier", { namespace: "" });
  const { locale } = useLocale(),
    t = localeText(locale);
  const [attempt, setAttempt] = useState(0);
  const { error: catError, reload: reloadCat } = cat;
  const { error: rulesError, reload: reloadRules } = rules;
  const retry = useCallback(
    () =>
      Promise.allSettled([
        ...(catError ? [reloadCat()] : []),
        ...(rulesError ? [reloadRules()] : []),
      ]),
    [catError, rulesError, reloadCat, reloadRules],
  );
  const [hash, setHash] = useState(() => typeof window === "undefined" ? "" : window.location.hash);
  useEffect(() => {
    const update = () => setHash(window.location.hash);
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  const failed = !!(cat.error || rules.error);
  const pending = cat.isLoading || rules.isLoading;
  useEffect(() => {
    if (!failed || pending || attempt >= 2) return;
    const timer = window.setTimeout(
      () => {
        setAttempt((n) => n + 1);
        void retry();
      },
      (attempt + 1) * 1200,
    );
    return () => window.clearTimeout(timer);
  }, [failed, pending, attempt, retry]);
  if (failed && !pending && attempt >= 2)
    return (
      <EmptyState
        title={t("Could not load game data", "Не удалось загрузить данные")}
        description={null}
        action={
          <Button
            onClick={() => {
              setAttempt(0);
              void retry();
            }}
          >
            {t("Retry", "Повторить")}
          </Button>
        }
      />
    );
  if (!cat.data || !rules.data) return <RouteLoading />;
  const shared = hash.startsWith("#calc=") ? hash : "";
  return <Board key={shared} hash={shared} cat={cat.data} db={rules.data} />;
}

const presets = PRESET_LIST.filter((p) => p.server === "standard");
const fmt = (n: number) => String(+n.toFixed(2));
const mult = (n: number | null) => n === null || !Number.isFinite(n) ? "—" : "×" + n.toFixed(3);
const pct = (n: number) => fmt(n) + "%";
const delta = (n: number) => (n > 0 ? "+" : "") + fmt(n) + "%";
const term = (n: number, format: (value: number) => string) => (n < 0 ? " − " : " + ") + format(Math.abs(n));
const sumPercentages = (lines: { amount: number }[]) =>
  lines.map(({ amount }, i) => i ? term(amount, pct) : pct(amount)).join("");
const damageStats = ["final", "elemental", "taken"] as const;
function sourceFiles(x: BuffLine) {
  return [...new Set(x.rule.links?.map(([, , file]) => file))];
}
function selectingText(event: MouseEvent<HTMLButtonElement>) {
  const selection = window.getSelection();
  return event.detail > 0 && selection && !selection.isCollapsed &&
    event.currentTarget.contains(selection.anchorNode);
}

function EffectPreview({ children }: { children: ReactNode }) {
  const { locale } = useLocale();
  const t = localeText(locale);
  const preview = useRef<HTMLDivElement>(null);
  const [clipped, setClipped] = useState(false);
  useLayoutEffect(() => {
    const box = preview.current!;
    const measure = () => setClipped(box.scrollHeight > box.clientHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    observer.observe(box.firstElementChild!);
    return () => observer.disconnect();
  }, []);
  return (
    <>
      <div className={s.preview} ref={preview} inert={clipped}>{children}</div>
      {clipped && (
        <div className={s.previewMore}>
          {t("Open the row for full details", "Нажмите на строку для полного описания")}
        </div>
      )}
    </>
  );
}

function EffectDetails({
  hint,
  inset,
  jumping,
  children,
}: {
  hint: ReactNode;
  inset: number;
  jumping: boolean;
  children: ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  return (
    <Tooltip
      portal
      interactive
      delayMs={170}
      viewportTopInset={inset + 6}
      dismissOnAction
      disabled={expanded || jumping}
      className={s.hint}
      content={<EffectPreview>{hint}</EffectPreview>}
    >
      <details onToggle={(event) => setExpanded(event.currentTarget.open)}>{children}</details>
    </Tooltip>
  );
}
const product = (values: number[]) => values.map((v) => String(+v.toFixed(5))).join(" × ");
function loadoutKey({ weapons, traitId, traitPoints, relics, synthesis, content, markWeaponId }: Player) {
  return JSON.stringify([weapons, traitId, traitPoints, relics, synthesis, content?.consumables, markWeaponId]);
}
function StatGroup({ id, title, caption, children }: {
  id: string; title: string; caption?: string; children: ReactNode;
}) {
  const [open, setOpen] = useState(true);
  const Heading = caption ? "h3" : "h2";
  return (
    <section className={s.statGroup} aria-labelledby={id}>
      <Heading>
        <button id={id} type="button" className={s.statToggle} aria-expanded={open}
          aria-controls={id + "-body"} onClick={() => setOpen(value => !value)}>
          {title}
          {caption && <small>{caption}</small>}
        </button>
      </Heading>
      <div id={id + "-body"} className={s.sectionRows} inert={!open}>
        <div>{children}</div>
      </div>
    </section>
  );
}

// Keep disclosure clicks local so a large squad does not recalculate the board before the first frame.
type PanelFlags = Record<string, boolean>;
const PanelContext = createContext<[PanelFlags, Dispatch<SetStateAction<PanelFlags>>] | null>(null);

function PanelState({ children, jump }: { children: ReactNode; jump?: { key: string } }) {
  const state = useState<PanelFlags>({});
  const [, setFlags] = state;
  useLayoutEffect(() => {
    if (jump) setFlags(old => Object.fromEntries(
      Object.entries(old).filter(([id]) => id !== jump.key && !id.startsWith(jump.key + "/")),
    ));
  }, [jump, setFlags]);
  return <PanelContext.Provider value={state}>{children}</PanelContext.Provider>;
}

function EffectGroup({ name, heading, onToggle, children }: {
  name: string;
  heading: ReactNode;
  onToggle?: (button: HTMLButtonElement) => void;
  children: ReactNode;
}) {
  const [collapsed, setCollapsed] = useContext(PanelContext)!;
  const folded = !!collapsed[name];
  const button = (
    <button
      type="button"
      className={onToggle ? undefined : s.groupHeading}
      aria-expanded={!folded}
      aria-controls={"rows-" + name}
      onClick={event => {
        if (selectingText(event)) return;
        onToggle?.(event.currentTarget);
        setCollapsed(old => ({ ...old, [name]: !old[name] }));
      }}
    >
      {heading}
    </button>
  );
  return (
    <>
      {onToggle ? <h3 className={s.category} id={"effects-" + name}>{button}</h3> : button}
      <div className={s.sectionRows} id={"rows-" + name} inert={folded}>
        <div>{children}</div>
      </div>
    </>
  );
}

function FactorPanel({ name: key, heading, children: body, nested }: {
  name: string; heading: ReactNode; children: ReactNode; nested: boolean;
}) {
  const [expanded, setExpanded] = useContext(PanelContext)!;
  const open = expanded[key] ?? false;
  const content = (
    <>
      <button
        type="button"
        className={nested ? s.factorPart : s.factorHeader}
        aria-expanded={open}
        aria-controls={"factor-" + key}
        onClick={() => setExpanded(prev => ({ ...prev, [key]: !prev[key] }))}
      >
        {heading}
      </button>
      <div id={"factor-" + key} className={s.sectionRows} inert={!open}>
        <div>{body}</div>
      </div>
    </>
  );
  return nested ? content : <div className={s.factorBlock}>{content}</div>;
}

function FactorToggle({ sectionKeys, factorKeys, inset }: {
  sectionKeys: string[]; factorKeys: string[]; inset: number;
}) {
  const [expanded, setExpanded] = useContext(PanelContext)!;
  const t = localeText(useLocale().locale);
  const allOpen = factorKeys.every((key) => expanded[key]);
  const factorsClosed = !sectionKeys.some((key) => expanded[key]);
  const toggleLabel = factorsClosed ? t("Expand sections", "Раскрыть разделы")
    : allOpen ? t("Collapse all", "Свернуть всё") : t("Expand all", "Раскрыть всё");
  return (
    <Tooltip portal dismissOnAction viewportTopInset={inset} content={toggleLabel}>
      <button
        type="button"
        aria-label={toggleLabel}
        aria-expanded={allOpen}
        aria-controls="damage-factors"
        onClick={() =>
          setExpanded(({ solo, allies }) => ({
            solo, allies,
            ...(!allOpen && Object.fromEntries(
              (factorsClosed ? sectionKeys : factorKeys).map(key => [key, true]),
            )),
          }))
        }
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="1.8"
          aria-hidden="true"
        >
          <path d={factorsClosed ? "m6 9 6 6 6-6" : "m6 5 6 6 6-6M6 13l6 6 6-6"} />
        </svg>
      </button>
    </Tooltip>
  );
}

function Board({ cat, db, hash }: { cat: BuildCatalog; db: BuffCatalog; hash: string }) {
  useAnimatedDetails({ containerSelector: "#multiplier-board", dependencyKey: db.version });
  const { locale } = useLocale(),
    t = localeText(locale);
  const { notify } = useToast();
  const [teamOpen, setTeamOpen] = useState(false);
  const [tableOpen, setTableOpen] = useState(false);
  const tableButton = useRef<HTMLButtonElement>(null);
  const closeTable = useCallback(() => {
    setTableOpen(false);
    tableButton.current?.focus({ preventScroll: true });
  }, []);
  const tableTitle = t("Multiplier table", "Таблица множителей");
  const closeTeam = useCallback(() => setTeamOpen(false), []);
  const elNames: Record<string, string> = {
    Physical: t("Physical", "Физический"),
    Flame: t("Flame", "Огонь"),
    Volt: t("Volt", "Вольт"),
    Frost: t("Frost", "Лёд"),
    Altered: t("Altered", "Изменённый"),
  };
  // Editorial Comp defaults selected by the user. Catalog entries retain the exact derived value.
  const defaults = [
    { id: "comp4", name: "OoW", res: partyResistance },
    { id: "comp8", name: t("Raid", "Рейд"), res: 80 },
  ];
  const { oow, raid } = db.critPresets ?? {};
  const critDefaults = [
    ...(oow ? [{ id: "comp4", name: "OoW", res: oow.resistance }] : []),
    ...(raid ? [{ id: "comp8", name: t("Raid", "Рейд"), res: raid.resistance }] : []),
  ];
  function enemyDefault(mode: number) {
    const enemy = "comp" + mode;
    return { enemy, manualRes: false, custom: "0", critEnemy: critDefaults.find(d => d.id === enemy)?.id, customCrit: "0" };
  }
  function resValue(id: string, value: string, crit = false) {
    const n = id
      ? (crit ? critDefaults : defaults).find((d) => d.id === id)?.res
      : /^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(value.trim())
        ? Number(value.replace(",", "."))
        : null;
    return n != null && Number.isFinite(n) ? n : null;
  }
  const demo = () => {
    return {
      ...enemyDefault(presets[0].mode),
      ...presetLineup(presets[0], cat, db),
      settings: {},
    };
  };
  const [shared] = useState(() => readCalculation(hash));
  const [saved] = useState(() => shared ?? readBoard(cat, db));
  useEffect(() => {
    if (hash && !shared) notify(t("Invalid calculation link. Your team is unchanged.", "Ссылка на расчёт недействительна. Ваш состав сохранён."));
  }, [hash, shared, notify, t]);
  const [squad, setSquad] = useState<Squad>(() => mainFirst(saved?.squad ?? demo()));
  const { players, target, element, settings, enemy, custom } = squad;
  const { critEnemy = "", customCrit = "0" } = squad;
  const resPreset = squad.manualRes ? "" : enemy;
  const enteredRes = resValue(resPreset, custom);
  const resistance = enteredRes === null ? null : Math.min(enteredRes, 99.99);
  const capNote = enteredRes !== resistance && resistance !== null
    ? t("Used in calculation", "В расчёте") + " " + resistance.toLocaleString(locale) + "%" : "";
  const critResistance = resValue(critEnemy, customCrit, true);
  const validTarget = resistance !== null && critResistance !== null;
  const importFor = useRef<string | undefined>(undefined);
  const [draftRevision, setDraftRevision] = useState<string | null | undefined>();
  const [meSource, setMeSource] = useState<Player["importOrigin"]>("build");
  function sourceLabel(origin: Player["importOrigin"]) {
    if (origin === "ranking") return t("Ranking");
    if (origin === "profile") return t("Saved profiles", "Сохранённые профили");
    if (origin === "demo") return t("Demo profile preview", "Демо-профиль");
    if (origin === "file") return ".tofbuild";
    return t("Build");
  }
  useEffect(() => {
    function syncSource() {
      const saved = latestBrowserBuild();
      setMeSource(saved?.ranking ? "ranking" : !saved && readBrowserOwner() ? "profile" : "build");
      setDraftRevision(saved?.revision ?? null);
    }
    function savedBuildChanged(event: StorageEvent) {
      if (event.key === DRAFT_KEY || event.key === RANKING_BUILD_KEY || event.key === OWNER_KEY || event.key === null) syncSource();
    }
    syncSource();
    window.addEventListener(OWNER_CHANGED, syncSource);
    window.addEventListener("storage", savedBuildChanged);
    return () => {
      window.removeEventListener(OWNER_CHANGED, syncSource);
      window.removeEventListener("storage", savedBuildChanged);
    };
  }, []);
  const added = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (added.current)
      document.getElementById("loadout-" + added.current)?.scrollIntoView({ block: "nearest" });
    added.current = undefined;
  }, [players.length]);
  const [filter, show] = useState("all");
  const [view, setView] = useState<"category" | "type" | "slot">(saved?.view ?? "category");
  const bySlot = view === "slot";
  const [impactMode, setImpactMode] = useState<ImpactMode>(saved?.impactMode ?? "slot");
  const [estimateOpen, setEstimateOpen] = useState(false);
  const estimateLabel = t("How damage gain is calculated", "Как считается прирост урона");
  const impactNotes: Record<ImpactMode, string> = {
    slot: t("Each slot shows its own contribution.", "Каждый слот показывает свой вклад."),
    requirement: t(
      "Only effects that require a specific weapon move to it.",
      "К оружию относятся только те эффекты, для которых оно обязательно.",
    ),
    character: t(
      "Each equipped weapon includes its character’s trait and matrices.",
      "Вклад оружия включает трейт и матрицы его персонажа.",
    ),
  };
  const impactModes = {
    slot: t("By slot", "По слотам"),
    requirement: t("By requirement", "По условию"),
    character: t("By weapon", "По оружию"),
  };
  const [search, query] = useState("");
  const [slotJump, setSlotJump] = useState<{ key: string; rowId?: string }>();
  const breakdownColumns = useRef<HTMLDivElement>(null);
  function showSlot(key: string) {
    show("all");
    query("");
    setView("slot");
    setSlotJump({ key });
  }
  useEffect(() => {
    if (!slotJump) return;
    const heading = document.getElementById("effects-" + slotJump.key);
    // The sticky heading can already be pinned. Its section stays in flow.
    const row = slotJump.rowId ? document.getElementById("breakdown-target") : null;
    const section = row ?? heading?.parentElement ?? null;
    (row ?? heading?.querySelector("button"))?.focus({ preventScroll: true });
    const finish = () => setSlotJump((current) => current === slotJump ? undefined : current);
    if (!section) {
      finish();
      return;
    }
    // Like Ranking, use the timed scroll for explicit navigation even if
    // native smooth scrolling is disabled by the browser or operating system.
    return scrollToSection(section, {
      durationMs: 800,
      block: row ? "center" : "start",
      extraInset: breakdownColumns.current?.offsetHeight,
      onAnimationEnd: finish,
    });
  }, [slotJump]);
  const [busy, lock] = useState(false);
  const [buildLink, setBuildLink] = useState<string>();
  const [linkError, setLinkError] = useState("");
  const linkLabel = t("Saved build link", "Ссылка на сохранённый билд");
  const [removeId, setRemoveId] = useState<string>();
  const [pendingFile, confirmFile] = useState<File>();
  const [compCode, setCompCode] = useState<string>();
  const [compError, setCompError] = useState("");
  const compLabels = getCompStrings(locale);
  const codeLabel = t("Comp link or code", "Ссылка или код Comp");
  const inset = useSiteHeaderInset(true);
  const nextId = useRef(0);
  const file = useRef<HTMLInputElement>(null);
  const person = (id: string) =>
    players.find((p) => p.id === id)?.name ||
    t("Player", "Игрок") + " " + (players.findIndex((x) => x.id === id) + 1);
  // Both preset rows switch the encounter. Individual numeric overrides remain editable.
  const encounter = useMemo(() => enemy === "comp4" ? "oow" as const : enemy === "comp8" ? "raid" as const
    : { ...squad.other, allies: players.length - 1 }, [enemy, squad.other, players.length]);
  const sources = useMemo(
    () => players.flatMap((p) => collect(p, cat, db, enemy === "comp4" && p.id === target, encounter, p.id === target)),
    [players, cat, db, enemy, target, encounter],
  );
  const links = useMemo(() => buffLinks(sources), [sources]);
  const hasWound = sources.some((s) => s.rule.reaction?.wound);
  const hasFusion = sources.some((s) => s.rule.reaction && !s.rule.reaction.wound);
  const chooseWound = !hasWound && !hasFusion &&
    sources.some((s) => s.rule.grievous || s.rule.requiresWound);
  const forceWound = !!squad.grievous && chooseWound;
  const hitLabels = {
    general: t("General", "Общий"),
    skill: t("Skill", "Навык"),
    discharge: t("Discharge", "Разрядка"),
  };
  const [hit, setHit] = useState<keyof typeof hitLabels>(saved?.hit ?? "general");
  const lastBoard = useRef({ squad, view, impactMode, hit });
  const saveFailed = useRef(false);
  useEffect(() => {
    const prev = lastBoard.current;
    if (prev.squad === squad && prev.view === view && prev.impactMode === impactMode && prev.hit === hit) return;
    lastBoard.current = { squad, view, impactMode, hit };
    // A shared calculation is a separate workspace. Reloading its edited
    // URL should restore it without overwriting the visitor's own board.
    let ok = true;
    if (shared) {
      try {
        window.history.replaceState(window.history.state, "", calculationHash(lastBoard.current));
      } catch {
        ok = false;
      }
    } else ok = saveBoard(lastBoard.current);
    if (!ok && !saveFailed.current) notify(t(
      "Could not save the team in this browser.",
      "Не удалось сохранить команду в этом браузере.",
    ));
    saveFailed.current = !ok;
  }, [squad, view, impactMode, hit, shared, notify, t]);
  const hasHitBonuses = sources.some((source) => source.owner.id === target && source.rule.hitType);
  const activeSource = sources.find((source) => source.owner.id === target && source.owner.activeSlot !== -1);
  const currentPlayer = players.find((p) => p.id === target);
  const matchesBuild = currentPlayer?.browserImport && currentPlayer.build &&
    currentPlayer.build.weakPointLevel !== undefined && currentPlayer.build.damageBoostLevel !== undefined &&
    Object.values(currentPlayer.build.profiles).every(rows => rows[0]?.buildDamage !== undefined) &&
    (draftRevision === undefined || currentPlayer.browserImport.revision === draftRevision) &&
    currentPlayer.browserImport.loadout === loadoutKey(currentPlayer);
  const build = currentPlayer?.build;
  const profiles = build?.profiles[element];

  function selectPlayer(id: string, nextElement?: string, order = players) {
    change(focusPlayer(squad, id, cat, db, order, nextElement));
  }
  function movePlayer(from: number, to: number) {
    const next = movePlayerInList(players, from, to);
    if (next === players) return;
    if (next[0].id !== target) selectPlayer(next[0].id, undefined, next);
    else change({ players: next });
  }
  const heldLabel = t("In hand", "В руках");
  const hitType = hasHitBonuses ? hit : "general";
  const solve = useCallback(
    (input: typeof sources, options: typeof settings) =>
      calculate(
        input,
        target,
        element,
        options,
        db,
        resistance ?? 0,
        forceWound,
        players.length > 1,
        hitType,
        { resistance: critResistance ?? 0 },
        build ? profiles ?? [] : undefined,
      ),
    [target, element, db, resistance, forceWound, players.length, hitType, critResistance, build, profiles],
  );
  const result = useMemo(() => solve(sources, settings), [solve, sources, settings]);
  const previewContent = useCallback((input: Pick<Squad, "players" | "settings" | "other">) => {
    const previewEncounter = !enemy && input.other ? { ...input.other, allies: input.players.length - 1 } : encounter;
    const roster = input.players.flatMap(p => p.id === target
      ? collect(p, cat, db, enemy === "comp4", previewEncounter)
      : sources.filter(row => row.owner.id === p.id));
    return solve(roster, input.settings).multiplier;
  }, [target, cat, db, enemy, encounter, sources, solve]);
  const afterIgnore = resistanceImpact(result.resistance, result.ignore, 0);
  const active = result.rows.filter((x) => x.state === "active");
  const states = {
    active: t("Active", "Активен"),
    weakPoint: t("Weakness", "Уязвимость") + " · " + elNames[element],
    position: t("Switch weapon", "Смените оружие"),
    hitType: t("Other hit type", "Другой тип удара"),
    missing: t("Missing weapon", "Нет оружия"),
    role: t("Wrong resonance", "Нет резонанса"),
    element: t("Other element", "Другая стихия"),
    pending: t("Trigger", "Активировать"),
    replaced: t("Replaced", "Заменён"),
    unknown: t("Unverified", "Без расчёта"),
    technique: t("Choose a technique", "Выберите технику"),
    composition: t("Check elements", "Состав стихий"),
    stacks: t("Requires full stacks", "Нужны все стаки"),
    conflict: t("Conflicting data", "Расхождение"),
    off: t("Disabled", "Выключен"),
  };
  const stats = multiplierStatLabels(locale);
  const change = (x: Partial<Squad>) => {
    setSquad((a) => mainFirst({ ...a, ...x }));
  };
  function selectEncounter(id: string) {
    const mode = id === "comp4" ? 4 : id === "comp8" ? 8 : undefined;
    const main = { ...currentPlayer! };
    if (mode) applyEncounterPreset(main, mode, element, cat, db);
    else main.content = { ...main.content, mentorGift: true, otherSerum: main.content?.otherSerum ?? "world" };
    const nextEncounter = mode === 4 ? "oow" : mode === 8 ? "raid" : { ...squad.other, allies: players.length - 1 };
    const nextSettings = { ...settings };
    // Only re-enable preset bonuses. Weapon and custom effect toggles stay as edited.
    for (const source of collect(main, cat, db, mode === 4, nextEncounter, true)) {
      if (!mode && !source.source.startsWith("encounter/gift/")) continue;
      if (source.slot === "encounter" && !source.source.startsWith("encounter/custom/") &&
          !source.source.startsWith("encounter/titan/")) delete nextSettings[settingId(source)];
    }
    change({
      ...(mode ? enemyDefault(mode) : { enemy: "", manualRes: false, custom: "50", critEnemy: "", customCrit: "0" }),
      players: players.map(p => p.id === target ? main : p),
      settings: nextSettings,
    });
  }
  function edit(selected: Player, fn: (p: Player) => void) {
    const copy = structuredClone(selected);
    fn(copy);
    const nextPlayers = players.map((p) => (p === selected ? copy : p));
    const available = new Set(collect(copy, cat, db, enemy === "comp4" && copy.id===target, encounter).map(settingId));
    const nextSettings = Object.fromEntries(
      Object.entries(settings).filter(
        ([key]) => !key.startsWith("[") || JSON.parse(key)[0] !== selected.id || available.has(key),
      ),
    );
    change({ players: nextPlayers, settings: nextSettings });
  }
  function holdWeapon(player: Player, index: number) {
    edit(player, (draft) => {
      draft.activeSlot = index;
    });
  }
  function replace(next: Squad) {
    setSquad(mainFirst(next));
    show("all");
    query("");
  }
  function loadPreset(id: string) {
    if (id === "import") {
      setCompError("");
      setCompCode("");
      return;
    }
    const preset = presets.find((x) => x.id === id);
    if (!preset) return;
    replace({
      ...enemyDefault(preset.mode),
      ...presetLineup(preset, cat, db),
      settings: {},
    });
    notify(t("Loaded the primary choices from Comp.", "Загружены основные варианты из Comp."));
  }
  async function shareCalculation() {
    try {
      const fragment = calculationHash({ squad, view, impactMode, hit });
      const url = new URL(fragment, window.location.origin + window.location.pathname);
      notify((await copyText(url.href)) ? compLabels.linkCopied : compLabels.linkCopyError);
    } catch {
      notify(t("Could not create a calculation link.", "Не удалось создать ссылку на расчёт."));
    }
  }
  async function sharePreset() {
    const state = compPreset(players, links, t("Squad composition", "Состав отряда"), cat);
    if (!state) {
      notify(t("Comp supports up to 8 players.", "Comp поддерживает до 8 игроков."));
      return;
    }
    const url = new URL(compPresetPath(state), window.location.origin).href;
    notify((await copyText(url)) ? compLabels.linkCopied : compLabels.linkCopyError);
  }
  function importComp() {
    const decoded = deserializeSquadState(compCode ?? "");
    const state = decoded && restorePresetMarks(decoded);
    if (state?.server === "mmo") {
      setCompError(t("Only Gacha builds are supported.", "Поддерживаются только сборки Gacha."));
      return;
    }
    const team = state && presetTeam(state, cat);
    if (
      !state ||
      !team?.some((p) => p.weapons.some((w) => w.id) || p.traitId || p.relics.some((r) => r.id))
    ) {
      setCompError(
        t(
          "No Gacha equipment found. Check the Comp link or code.",
          "Снаряжение Gacha не найдено. Проверьте ссылку или код Comp.",
        ),
      );
      return;
    }
    const primary =
      team.find(
        (p, i) =>
          (state.players[i].customRole ?? activeRoleResonance(p, cat)?.id) === "dps" &&
          p.weapons.some((w) => w.id),
      ) ??
      team.find((p) => p.weapons.some((w) => w.id)) ??
      team[0];
    const first = primary.weapons.find((w) => w.id);
    const firstItem = cat.weapons.find((w) => w.id === first?.id);
    const importedElement = firstItem?.selectableElements?.find((e) => e.id === first?.element)?.elements[0] ??
      firstItem?.elements[0] ?? element;
    applyEncounterPreset(primary, state.mode, importedElement, cat, db);
    replace({
      ...enemyDefault(state.mode),
      players: team,
      target: primary.id,
      settings: {},
      element: importedElement,
    });
    setCompCode(undefined);
    notify(t("Loaded the primary choices from Comp.", "Загружены основные варианты из Comp."));
  }
  async function load({upload, link, demo}: {upload?: File; link?: string; demo?: boolean} = {}) {
    const me = !upload && !link && !demo;
    const selected =
      players.find((p) => p.id === (me ? target : importFor.current ?? target)) ?? players[0];
    lock(true);
    try {
      const savedBuild = me ? latestBrowserBuild() : undefined;
      const owner = me && !savedBuild ? readBrowserOwner() : null;
      if (me && !savedBuild && !owner) {
        notify(t(
          "No personal Gacha build is saved here. Save one in Build on this site or import a .tofbuild file.",
          "На этом сайте нет личной сборки Gacha. Сохраните её в Build или импортируйте файл .tofbuild.",
        ));
        return;
      }
      const [{ restoreDraft }, capture, { playerFromBuild }] = await Promise.all([
        import("../build/model"), import("../build/capture-import"), import("./build-fighter"),
      ]);
      const imported =
        upload ? await capture.importBuildCapture(upload, cat, locale) : undefined;
      const notice =
        imported
          ? capture.publicationNotice(imported.publication, locale) +
            capture.serverRefusalNotice(imported.serverRefusal, locale, imported.outdatedExporter)
          : "";
      let draft = demo ? structuredClone(cat.demoDraft) :
        imported?.draft ?? (savedBuild?.draft ? restoreDraft(savedBuild.draft, cat) : null);
      if (savedBuild?.ranking) {
        const { data, digest } = savedBuild.ranking;
        draft = (await capture.buildCaptureFromResult({ data, source: { digest } }, cat, locale)).draft;
      } else if (link || owner) {
        const { parseBuildLink, loadLinkedBuild } = await import("../build/profiles");
        const address = link ? parseBuildLink(link, window.location.origin) : owner && { uid: owner.uid, slot: undefined };
        if (!address) {
          setLinkError(t("Paste a link to a saved Gacha build.", "Вставьте ссылку на сохранённый билд Gacha."));
          return;
        }
        draft = await loadLinkedBuild(address.uid, address.slot, cat, locale);
      }
      if (!draft) {
        notify(t("Cannot read this build", "Не удалось прочитать сборку"));
        return;
      }
      if (draft.weapons.some((w) => w.id.endsWith("-mmo"))) {
        notify(
          t("Only Gacha builds are supported.", "Поддерживаются только сборки Gacha.") + notice,
        );
        return;
      }
      // Refresh captured totals, but keep the Titan levels visible in the edited Build.
      const equippedGear = draft.gear;
      let cached = false;
      if (savedBuild?.draft && draft.captureSource?.kind === "file") {
        try {
          const refreshed = await capture.refreshCapturedDraft(draft, cat, locale);
          // The saved Build may have changed its food since capture.
          draft = { ...refreshed, consumables: draft.consumables ?? refreshed.consumables };
        } catch {
          cached = true;
        }
      }
      const updated = playerFromBuild(selected.id, selected.name, draft, cat, db, equippedGear);
      updated.importOrigin = demo ? "demo" : upload ? "file" : link || owner ? "profile" :
        savedBuild?.ranking ? "ranking" : "build";
      // Preserve the encounter setup on re-import.
      updated.content = { ...selected.content, autoFood: false, ...updated.content };
      if (selected.id === target) {
        const importedElement = updated.build?.element || element;
        matchPresetElement(updated, element, importedElement, db);
        applyDefaultConsumables(updated, importedElement, cat);
      }
      const revision = savedBuild?.revision;
      if (revision) {
        setDraftRevision(revision);
        updated.browserImport = { loadout: loadoutKey(updated), revision };
      }
      replace({
        ...squad,
        players: players.map((p) => (p === selected ? updated : p)),
        element: selected.id === target ? updated.build?.element || element : element,
        settings: Object.fromEntries(
          Object.entries(settings).filter(
            ([key]) => !key.startsWith("[") || JSON.parse(key)[0] !== selected.id,
          ),
        ),
      });
      if (link || demo) setBuildLink(undefined);
      notify(cached ? t(
        "Could not refresh the saved capture. Its cached values are still shown.",
        "Не удалось обновить сохранённый файл. Показаны данные из кэша.",
      ) : t("Build imported", "Сборка импортирована") + " · " + sourceLabel(updated.importOrigin) + " · " + updated.name + notice);
    } catch (err) {
      if (link) {
        setLinkError(t("This build is unavailable or private.", "Билд недоступен или скрыт."));
        return;
      }
      notify(
        upload && err instanceof Error
          ? err.message
          : t("Cannot read this build", "Не удалось прочитать сборку"),
      );
    } finally {
      lock(false);
    }
  }
  const filters: Record<string, string> = {
    all: t("All", "Все"),
    active: states.active,
    inactive: t("Inactive", "Неактивные"),
    pending: t("Triggers", "Условия"),
    blocked: t("Unmet requirements", "Не выполнено"),
    team: t("From allies", "От союзников"),
    unknown: t("Unverified", "Без расчёта"),
  };
  const slots = useMemo(
    () => slotBreakdown(result, target, db, impactMode, cat),
    [result, target, db, impactMode, cat],
  );
  const slotByRow = useMemo(
    () => new Map(slots.flatMap((slot) => slot.rows.map((row) => [row, slot] as const))),
    [slots],
  );
  // A stacked effect can have both active and disabled owners. Show each
  // inactive copy so the list matches the counter even in category view.
  const separateOwners = bySlot || filter === "inactive";
  const displayRows = useMemo(
    () => effectRows(result.rows, target, separateOwners),
    [result, target, separateOwners],
  );
  type DisplayRow = (typeof displayRows)[number];
  const gainLabel = t("Damage gain", "Прирост урона");
  const gains = useMemo(() => {
    const values = new Map<DisplayRow, ReturnType<typeof effectImpact>>();
    for (const row of displayRows) {
      if (
        row.state === "conflict" ||
        row.rule.conflict ||
        ["unknown", "hitIgnore", "shieldIgnore", "enemyAtk"].includes(row.rule.stat) ||
        (critResistance === null && ["critRate", "critDamage", "critIgnore", "critShred"].includes(row.rule.stat)) ||
        (resistance === null && ["ignore", "shred"].includes(row.rule.stat))
      )
        continue;
      values.set(row, effectImpact(result, row.copies ?? [row], db));
    }
    return values;
  }, [displayRows, result, db, resistance, critResistance]);
  function stackingDetails(row: DisplayRow) {
    const gain = gains.get(row);
    const comparison = gain && stackingComparison(result, row, gain.factor);
    if (!comparison) return null;
    const { other, gain: actual, change } = comparison;
    return (
      <dl className={s.stackingDetails}>
        <dt>{t("Other bonuses in group", "Остальные бонусы группы")}</dt>
        <dd>{delta(other)}</dd>
        <dt>{gainLabel}</dt>
        <dd>{delta(row.amount)} → <strong>{delta(actual)}</strong></dd>
        <dt>{t("Change vs. nominal", "Отклонение от номинала")}</dt>
        <dd>{delta(change)}</dd>
      </dl>
    );
  }
  function capComparison(row: DisplayRow) {
    const stat = row.rule.stat;
    if (row.state !== "active" || (stat !== "ignore" && stat !== "shred")) return null;
    const gain = gains.get(row);
    if (!gain) return null;
    const applied = stat === "ignore" ? gain.ignoreGain : gain.shredGain;
    const excess = row.amount - applied;
    if (excess < 0.001) return null;
    return (
      <div className={s.gainDetails}>
        {stats[stat]} · {pct(result[stat] - applied)} → {pct(result[stat])}
        <strong>+{pct(applied)} ({t("Over cap", "Сверх лимита")} +{pct(excess)})</strong>
      </div>
    );
  }
  function slotComparison(row: DisplayRow) {
    const slot = bySlot && slotByRow.get(row);
    const gain = gains.get(row);
    if (!slot || slot.kind === "reaction" || slot.kind === "encounter" || !gain || row.state !== "active") return null;
    const factor = slot.weakPointCredit?.row === row
      ? slot.weakPointCredit.factor
      : gain.factor;
    if (factor === null || factor === 0 || factor === 1 || slot.factor === null) return null;
    return (
      <div className={s.gainDetails}>
        {t("Slot without → with effect", "Слот без эффекта → с ним")}
        <strong>
          {impactText(slot.factor / factor)} → {impactText(slot.factor)}
        </strong>
      </div>
    );
  }
  const ownersOf = (x: DisplayRow) =>
    incomingBuff(x) ? filters.team :
    x.copies?.map((c) => person(c.owner.id) + " R" + c.level).join(", ") ?? person(x.owner.id);
  function ownerNames(x: DisplayRow) {
    if (incomingBuff(x)) return filters.team;
    return (x.copies ?? [x]).map(({ owner, level }) => {
      const role = cat.roleResonances.items.find((item) => item.id === owner.role);
      return (
        <span className={s.roleCondition} key={owner.id}>
          {role?.icon && <img src={role.icon} alt={localized(role.name, locale)} />}
          <span>
            {person(owner.id)}
            {x.copies && " R" + level}
          </span>
        </span>
      );
    });
  }
  function equippedOn(x: BuffLine) {
    if (!x.source.startsWith("matrix/")) return "";
    const index = Number(x.slot.split("/")[0].slice(1));
    const weapon = cat.weapons.find((item) => item.id === x.owner.weapons[index]);
    return weapon ? localized(weapon.weapon, locale) : "";
  }
  const matches = (x: DisplayRow, k: string) =>
    k === "all" ||
    (k === "inactive" && x.state !== "active") ||
    (k === "team" && (incomingBuff(x) || (x.copies ?? [x]).some((c) => c.owner.id !== target))) ||
    (k === "pending" &&
      (x.state === "pending" || x.state === "off" || (x.rule.event && x.state === "active"))) ||
    (k === "blocked" &&
      [
        "missing",
        "technique",
        "composition",
        "weakPoint",
        "stacks",
        "role",
        "element",
        "hitType",
        "position",
      ].includes(x.state)) ||
    (k === "unknown" && ["unknown", "conflict"].includes(x.state)) ||
    x.state === k;
  function effectArt(row: BuffLine) {
    return row.slot === "encounter"
      ? contentArt(cat, db, row.rule, element)
      : { icon: sourceIcon(cat, row.source, row.rule.skillIcon), monochrome: false };
  }
  function sourceName(row: BuffLine, characterName?: string) {
    if (row.slot === "encounter") return localized(row.rule.skillName,locale) ?? row.source;
    if (row.slot === "role") return label(cat, row.source, locale);
    if (row.rule.reaction)
      return locale === "ru" ? row.rule.reaction.ru : row.rule.reaction.en;
    if (row.slot === "resonance")
      return (
        label(cat, row.source, locale) + " · " + t("Elemental resonance", "Стихийный резонанс")
      );
    const kind = row.source.split("/")[0];
    if (row.rule.selection) {
      const owner = cat.weapons.find((w) => w.id === row.source.split("/")[1]);
      const choice = [...(owner?.selectableSkills ?? []), ...(owner?.selectableModes ?? [])].find(
        (o) => o.id === row.rule.selection,
      );
      if (choice)
        return (
          label(cat, row.source, locale) +
          " · " +
          (kind === "trait" ? t("Trait", "Трейт") + " · " : "") +
          (/\/A[1-6]$/.test(row.rule.key) ? row.rule.key.split("/").at(-1) + " · " : "") +
          localized(choice.name, locale)
        );
    }
    if (row.rule.skillName)
      return label(cat, row.source, locale) + " · " + localized(row.rule.skillName, locale);
    if (row.slot.startsWith("synthesis/"))
      return (
        label(cat, row.source, locale) +
        " · A" +
        (6 + (row.rule.from ?? 0)) +
        " · " +
        t("Synesthesia", "Синтез") +
        " S" +
        row.rule.from
      );
    return (
      (characterName || label(cat, row.source, locale)) +
      (kind === "matrix"
        ? " · " + row.slot.split("/")[1] + " " + t("pieces", "шт.") + " · " + row.level + "★"
        : kind === "trait"
          ? " · " + t("Trait", "Трейт")
          : kind === "weapon" && row.slot !== "resonance"
            ? row.rule.key.includes("/skill/")
              ? " · " +
                (row.rule.activation === "discharge"
                  ? t("Discharge", "Разрядка")
                  : t("Skill", "Навык"))
              : " · A" +
                (row.rule.from ?? row.level) +
                (row.rule.activation === "skill"
                  ? " · " + t("Skill", "Навык")
                  : row.rule.activation === "discharge"
                    ? " · " + t("Discharge", "Разрядка")
                    : "")
            : kind === "relic"
              ? row.rule.simultaneous
                ? ""
                : " · R" + row.level
              : "")
    );
  }
  const order = [
    "final",
    "elemental",
    "taken",
    "atk",
    "common",
    "flatAtk",
    "postAtk",
    "ignore",
    "shred",
    "hitIgnore",
    "shieldIgnore",
    "enemyAtk",
    "critRate",
    "critDamage",
    "critShred",
    "critIgnore",
    "unknown",
  ] as const;
  const untypedStats = [
    "common",
    "enemyAtk",
    "unknown",
    "critRate",
    "critDamage",
    "critShred",
    "critIgnore",
  ];
  const allElements = t("All elements", "Все стихии");
  const critResLabel = t("Crit resistance", "Сопротивление критам");
  const resLabel = t("Enemy resistance", "Сопротивление цели");
  const resistances = [
    { id: "res-percent", title: resLabel, value: resistance, preset: resPreset, raw: custom, options: defaults,
      icon: cat.resistanceIcons[element]?.icon && <img alt="" width={16} height={16} src={cat.resistanceIcons[element].icon}
        className="resistance-icon" data-resistance-element={element} /> },
    { id: "crit-res-percent", title: critResLabel, value: critResistance, preset: critEnemy, raw: customCrit, options: critDefaults,
      icon: bossCritIcon && <img alt="" width={16} height={16} src={gameAsset(bossCritIcon)} /> },
  ];
  function resistanceInput({ id, title, value, preset, raw }: typeof resistances[number], compact = false) {
    return (
      <input
        type="text"
        id={compact ? "content-" + id : id}
        inputMode="decimal"
        aria-label={(compact ? t("Content buffs", "Бафы контента") + " · " : "") + title + " %"}
        aria-invalid={value === null}
        aria-describedby={id === "res-percent" && capNote ? (compact ? "content-res-cap" : "res-cap") : undefined}
        value={preset ? (value === null ? "" : fmt(value)) : raw}
        onFocus={(event) => event.target.select()}
        onChange={(event) => change(id === "crit-res-percent"
          ? { critEnemy: "", customCrit: event.target.value }
          : { manualRes: true, custom: event.target.value })}
      />
    );
  }
  const grievousLabel = t("Grievous target", "Тяжёлое ранение цели");
  const perOwnerText = t(
    "Player observation: this effect stacks across different owners.",
    "По наблюдениям игроков эффекты разных владельцев складываются.",
  );
  function scopeElements(elements?: string[]) {
    if (!elements?.length || elements.length >= Object.keys(elNames).length) return;
    return elements.map(e => ({ name: elNames[e] ?? e, icon: cat.elementIcons[e]?.icon }));
  }
  function elementScope(elements?: string[]) {
    return scopeElements(elements)?.map(({ name, icon }) => (
      <span className={s.scopeElement} key={name}>
        {icon && <Thumb src={icon} />}
        {name}
      </span>
    )) ?? allElements;
  }
  function tipEffect(r: BuffLine["rule"]): TipEffect {
    const effect = r.previewCopies ? stats.final : stats[r.stat];
    if (untypedStats.includes(r.stat)) return { effect };
    const elements = scopeElements(r.elements);
    return elements ? { effect, elements } : { effect: effect + " · " + allElements };
  }
  function effectScope(x: BuffLine) {
    const { effect, elements } = tipEffect(x.rule);
    return elements ? effect + " · " + elements.map(e => e.name).join(" / ") : effect;
  }
  const titanOrigin = build ? t("Build") : t("Reference player", "Эталонный игрок");
  function origin(x: BuffLine) {
    if (x.rule.key.startsWith("encounter/titan/")) return titanOrigin;
    const mode = contentModeLabel(x.rule, t("Bygone", "Былое"));
    if (mode) return mode;
    if (x.slot === "encounter") return x.source.startsWith("encounter/oow/") || x.source === "OoW"
      ? t("Origin of War", "Истоки войны")
      : localized(cat.consumables.find(group=>group.id===x.source.split("/")[1])?.name, locale) ?? t("Content buffs","Бафы контента");
    if (x.slot.startsWith("synthesis/")) return t("Synesthesia", "Синтез");
    const kind = x.source.split("/")[0];
    const modules = [...new Set((x.rule.links ?? []).map(([m]) => categoryLabel(m, locale)))];
    return x.slot === "resonance"
      ? t("Elemental resonance", "Стихийный резонанс")
      : modules.length === 1
        ? modules[0]
        : kind === "trait"
          ? t("Trait", "Трейт")
          : kind === "matrix"
            ? t("Matrices", "Матрицы")
            : kind === "relic"
              ? t("Relic", "Реликвия")
              : t("Weapon", "Оружие");
  }
  function description(x: BuffLine) {
    if (x.source === "OoW" && !x.rule.skillName) return origin(x) + " · " + stats.critRate + " " + delta(x.rule.pct);
    const src = x.rule.original ?? x.rule;
    return (locale === "ru" ? src.ru : src.en) || src.en;
  }
  const signedNumber = (value: number) => Math.round(value).toLocaleString(locale, { signDisplay: "exceptZero" });
  function bonus(x: BuffLine) {
    const r = x.rule;
    if (r.flatAmount) return signedNumber(r.flatAmount);
    if (r.baseAtkPerPercent || r.hpScale) return "+" + pct(buffValue(x));
    if (r.flatCap) return "+" + (r.flatCap * (x.count || 1)).toLocaleString(locale);
    if (r.simultaneous) return x.count + " × " + pct(r.pct);
    if (r.crystals) return pct(x.amount);
    if (r.stackTotals) return "+" + pct(r.stackTotals[x.count - 1] ?? r.pct);
    if (r.previewCopies) return x.count + " × " + pct(r.pct);
    if (r.composition?.perWeapon || r.perDistinctElement)
      return x.units + " × " + pct(r.pct) + " = " + pct(x.units * r.pct);
    if (!r.pct || r.stat === "unknown") return "—";
    if (r.stat === "shred" || r.stat === "critShred") return delta(-r.pct * (x.count || 1));
    if (r.stat === "hitIgnore") return pct(Math.min(db.caps.personalIgnorePerElement, r.pct));
    return (
      (r.pct < 0 ? "" : r.stat === "enemyAtk" ? "−" : "+") +
      pct(r.pct * (x.count || 1))
    );
  }
  function effectSummary(row: BuffLine) {
    const name = sourceName(row);
    const prefix = label(cat, row.source, locale) + " · ";
    const short = row.source.startsWith("matrix/")
      ? row.slot.split("/")[1] + " " + t("pieces", "шт.")
      : row.source.startsWith("relic/")
        ? row.rule.key.endsWith("/initial") ? t("Base", "База") : "R" + row.rule.from
        : name.startsWith(prefix) ? name.slice(prefix.length) : name;
    const activation = row.rule.activation;
    const type = row.rule.skillName && activation
      ? activation === "skill" ? t("Skill", "Навык") : t("Discharge", "Разрядка")
      : undefined;
    const stat = row.rule.stat;
    const amount = stat === "flatAtk" || stat === "postAtk" ? signedNumber(row.amount) : delta(row.amount);
    const stacks = row.limit > 1 ? row.count + "/" + row.limit : undefined;
    return {
      name: [type, short, stacks].filter(Boolean).join(" · "),
      amount,
      effect: amount + " " + stats[stat],
      elements: tipEffect(row.rule).elements,
    };
  }
  function requirement(x: BuffLine, withIcons = false) {
    const { role, requires, composition, teamStage, crystals } = x.rule;
    const missing = requires?.filter((w) => !x.owner.weapons.includes(w));
    const roles = [role ?? []].flat().map((id) => {
      const item = cat.roleResonances.items.find((a) => a.id === id);
      return { id, name: item ? localized(item.name, locale) : id, icon: item?.icon };
    });
    const required = missing?.length ? missing : requires;
    const conditions = [
      x.rule.flatCap && t("At cap", "Максимум"),
      x.rule.hpScale &&
        (x.owner.maxHp === undefined
          ? t("At cap", "Максимум")
          : x.owner.maxHp.toLocaleString(locale) + " HP"),
      x.rule.baseAtkPerPercent &&
        (x.owner.baseAtk === undefined
          ? t("At cap", "Максимум")
          : x.owner.baseAtk.toLocaleString(locale) + " ATK"),
      x.rule.bossOnly && t("Bosses only", "Только боссы"),
      x.rule.encounterCondition === "multiple" && t("2+ targets", "2+ цели"),
      x.rule.encounterCondition === "perTarget" && t("Per target", "За каждую цель"),
      x.rule.encounterCondition === "afterKill" && t("After a kill", "После убийства"),
      x.rule.resonance &&
        t("Elemental resonance", "Стихийный резонанс") + " · " + elNames[x.rule.resonance],
      required?.map((id) => label(cat, "weapon/" + id, locale)).join(" + "),
      roles.length > 0 &&
        (withIcons
          ? roles.map(({ id, name, icon }, i) => (
              <Fragment key={id}>
                {i > 0 && " / "}
                <span className={s.roleCondition}>
                  {icon && <Thumb src={icon} />}
                  {name}
                </span>
              </Fragment>
            ))
          : roles.map((r) => r.name).join(" / ")),
      composition &&
        (composition.sameElement ? t("Same element", "Одна стихия") + " · " : "") +
          [composition.element]
            .flat()
            .map((e) => elNames[e] ?? e)
            .join(" / ") +
          " · " +
          x.equipped +
          (composition.perWeapon ? "×" : " / " + composition.count),
      x.rule.position && (x.rule.position === "main" ? heldLabel : t("Off hand", "В кармане")),
      x.rule.hitType && hitLabels[x.rule.hitType],
      x.rule.hostElement &&
        t("Weapon", "Оружие") + " · " + (elNames[x.rule.hostElement] ?? x.rule.hostElement),
      teamStage && "S" + teamStage + " → " + t("Team", "Команда") + (x.rule.team ? " ✓" : ""),
      crystals && t("Crystals", "Кристаллы") + " · " + x.count + " / " + x.limit,
      x.rule.sharedTrigger && t("Linked trigger", "Общее условие"),
      x.rule.simultaneous &&
        t("Simultaneous casts", "Одновременно") + " · " + x.count + " / " + x.limit,
    ].filter(Boolean);
    if (!withIcons || !roles.length) return conditions.join(" · ");
    return conditions.map((part, i) => (
      <Fragment key={i}>
        {i > 0 && " · "}
        {part}
      </Fragment>
    ));
  }
  function reviewNote(rule: TeamRule) {
    if (rule.copyBasePct !== undefined) return t(
      "In a team, each holder counts once, including the owner. All players are assumed to be in the same area.",
      "В команде каждый игрок с этим оружием даёт один стак, включая владельца. Считаем, что все в одной зоне.",
    );
    const note = locale === "ru" ? rule.reviewNote?.ru : rule.reviewNote?.en;
    const inferred =
      rule.inferred ||
      new Set(rule.links?.map((l) => l[0])).size > 1 ||
      (!rule.conflict &&
        !rule.links?.length &&
        ["final", "elemental", "taken"].includes(rule.stat));
    return [note, inferred && t("Inferred source", "Предполагаемый источник")]
      .filter(Boolean)
      .join(" · ");
  }
  function fileList(files: string[], links?: BuffLine["rule"]["links"], compact = false) {
    if (!files.length) return null;
    const copy = MULTYPE_COPY[locale];
    const groups = new Map<string, { mappings: Map<string, Set<string>>; names: string[] }>();
    for (const file of links ? files : []) {
      const mappings = new Map<string, Set<string>>();
      for (const [module, attr, path] of links ?? []) {
        if (path !== file) continue;
        const attrs = mappings.get(module) ?? new Set<string>();
        attrs.add(attr);
        mappings.set(module, attrs);
      }
      const key = JSON.stringify(Array.from(mappings, ([module, attrs]) => [module, ...attrs]));
      const group = groups.get(key) ?? { mappings, names: [] };
      group.names.push(file);
      groups.set(key, group);
    }
    const fileButton = (file: string) => (
      <button
        type="button"
        key={file}
        aria-label={copy.copyOriginalAria.replace("{key}", file)}
        onClick={async () =>
          notify(
            (await copyText(file))
              ? copy.copiedOriginal.replace("{key}", buffFileLabel(file))
              : copy.copyOriginalFailed,
          )
        }
      >
        <span>{buffFileLabel(file)}</span>
        <svg
          aria-hidden="true"
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinejoin="round"
        >
          <rect x="8" y="8" width="13" height="13" rx="2" />
          <path d="M15 5V4a1 1 0 0 0-1-1H5a2 2 0 0 0-2 2v9a1 1 0 0 0 1 1h1" />
        </svg>
      </button>
    );
    return (
      <div className={s.buffFiles}>
        {!compact && <span className={s.detailHeading}>{copy.aiSourceFiles}</span>}
        {groups.size
          ? Array.from(groups, ([id, { mappings, names }]) => {
              const fields = Array.from(mappings, ([module, attrs]) => {
                const category = categoryLabel(module, locale);
                const attr = Array.from(attrs).join(" · ");
                const attribute = Array.from(attrs, (a) =>
                  attributeLabel(module, a, locale),
                ).join(" · ");
                return (
                  <Fragment key={module}>
                    <div className={s.mapping}>
                      {category} <span>→</span> {attribute}
                    </div>
                    {(category !== module || attribute !== attr) && (
                      <code>
                        {module} → {attr}
                      </code>
                    )}
                  </Fragment>
                );
              });
              return (
                <div key={id} className={s.fileGroup}>
                  {!compact && fields}
                  {names.map(fileButton)}
                  {compact && fields}
                </div>
              );
            })
          : files.map(fileButton)}
      </div>
    );
  }
  function effectNotes(x: DisplayRow, conditions: ReactNode) {
    return <>
      {(x.state !== "active" || conditions || x.rule.perOwner) && (
        <div className={s.tipNote}>
          {x.state !== "active" && <strong>{states[x.state]}</strong>}
          {conditions && <span>{conditions}</span>}
          {x.rule.perOwner && <span>{perOwnerText}</span>}
        </div>
      )}
      {reviewNote(x.rule) && <div className={s.tipNote}>{reviewNote(x.rule)}</div>}
    </>;
  }
  function hint(x: DisplayRow, conditions: ReactNode, files: string[]) {
    const text = description(x);
    const art = effectArt(x);
    const [main, sub] = multiplierColumn(x, element);
    return (
      <div className={s.tipBody}>
        <div className={tipStyles.source} data-trait={x.source.startsWith("trait/") || undefined} data-encounter={art.monochrome || undefined}>
          <Thumb src={art.icon} />
          <div>
            <strong>{sourceName(x)}</strong>
            <div className={s.ownerNames}>{ownerNames(x)}</div>
            {equippedOn(x) && (
              <div>
                {t("Weapon", "Оружие")} · {equippedOn(x)}
              </div>
            )}
          </div>
          {main && (
            <div className={tipStyles.category}>
              <b>{contentModeLabel(x.rule, t("Bygone", "Былое")) ?? typeNames[main] ?? categoryLabel(main, locale)}</b>
              <b>{attributeLabel(main, sub, locale)}</b>
            </div>
          )}
        </div>
        <div className={tipStyles.value}>
          <b>{bonus(x)}</b>{" "}
          {x.rule.elements?.length ? (
            <>
              {stats[x.rule.stat]} · {elementScope(x.rule.elements)}
            </>
          ) : (
            effectScope(x)
          )}
        </div>
        {capComparison(x)}
        {slotComparison(x)}
        {text && (
          <GameRichText text={text} rank={x.source.startsWith("matrix/") ? x.level : undefined} />
        )}
        {effectNotes(x, conditions)}
        {fileList(files)}
      </div>
    );
  }
  function categoryTotal(stat: (typeof order)[number]) {
    if (stat === "flatAtk" || stat === "postAtk") return signedNumber(result[stat]);
    if (stat === "final" || stat === "elemental" || stat === "taken")
      return mult(result.damage[stat]);
    if (stat === "ignore" || stat === "shred" || stat === "atk" || stat === "common" ||
        stat === "critRate" || stat === "critDamage" || stat === "critShred" || stat === "critIgnore")
      return pct(result[stat]);
    return "";
  }
  function groupFormula(group: {key: string; lines: BuffLine[]}) {
    const sum = sumPercentages(group.lines);
    return group.key === "elemental/build"
      ? "(" + sum + ") / " + pct(100 * (1 + (result.fighter.buildDamage ?? 0)))
      : sum;
  }
  const familyLabels = {
    passive: t("Passive weapon effects", "Пассивные эффекты оружия"),
    active: t("Active weapon effects", "Активные эффекты оружия"),
    matrix: compLabels.colMatrices,
    trait: t("Traits", "Трейты"),
    relic: compLabels.colRelics,
    profession: categoryLabel("ModuleExtraType_ProfessionPassive", locale),
    oow: "Wormhole",
    fce: "FCE",
    titan: t("Build DMG%", "Урон из Build"),
    exceptions: t("Exceptions", "Исключения"),
    normal: attributeLabel("NoModule", "FinalDamageExtraUpMult", locale),
    untyped: categoryLabel("NoModule", locale),
    activeRelicDebuff: categoryLabel("ModuleExtraType_CardActive", locale),
    finalDebuff: t("Final damage", "Финальный урон"),
    elementalDebuff: t("Elemental damage", "Стихийный урон"),
  };
  function damageEquation(stat: (typeof damageStats)[number], showTotal = true) {
    const factors = result.breakdown[stat].filter((p) => p.groups.length).map((p) => p.factor);
    if (factors.length < 2) return null;
    return (
      <>
        {factors.map((value, i) => (
          <span key={i}>
            {i > 0 && " × "}
            {+value.toFixed(5)}
          </span>
        ))}
        {showTotal && <span> ≈ {+result.damage[stat].toFixed(3)}</span>}
      </>
    );
  }
  function categoryEquation(stat: (typeof order)[number], category: BuffLine[]) {
    if (stat === "final" || stat === "elemental" || stat === "taken") return damageEquation(stat, false);
    if (stat !== "atk" && stat !== "common" && stat !== "ignore" && stat !== "shred") return null;
    const terms = category.filter((row) => row.state === "active");
    const excess =
      stat === "ignore" ? result.excessIgnore : stat === "shred" ? result.excessShred : 0;
    if (terms.length < 2 && !excess) return null;
    return (
      <>
        {terms.map((row, i) => (
          <span key={row.id}>
            {i ? term(row.amount, pct) : pct(row.amount)}
          </span>
        ))}
        {excess > 0 && (
          <span>
            {" = "}{pct(result[stat] + excess)}{" "}
            ({t("Over cap", "Сверх лимита")} +{pct(excess)})
          </span>
        )}
      </>
    );
  }
  const sectionKeys = [...damageStats, "reference", "res"];
  const factorKeys = [
    ...sectionKeys,
    "flatAtk", ...(result.postAtk ? ["postAtk"] : []), "atk", "critRate", "critDamage", "critResistance",
    ...["ignore", "shred"].filter(key => active.some(row => row.rule.stat === key)),
    ...damageStats.flatMap((stat) =>
      result.breakdown[stat]
        .filter((part) => part.groups.length)
        .map((part) => stat + "-" + part.family),
    ),
  ];
  function disclosure(key: string, heading: ReactNode, body: ReactNode, nested = false) {
    return <FactorPanel key={key} name={key} heading={heading} nested={nested}>{body}</FactorPanel>;
  }
  function slotTitle({ kind, index, source }: Pick<SlotImpact, "kind" | "index" | "source">) {
    if (kind === "encounter") return localized(sources.find(s=>s.source===source)?.rule.skillName,locale) ?? source;
    if (kind === "resonance") return t("Elemental resonance", "Стихийный резонанс");
    if (kind === "reaction") return t("Reactions", "Реакции");
    const type =
      kind === "weapon"
        ? t("Weapon", "Оружие")
        : kind === "matrix"
          ? compLabels.colMatrices
          : kind === "trait"
            ? t("Trait", "Трейт")
            : kind === "role"
              ? familyLabels.profession
              : t("Relic", "Реликвия");
    const name =
      kind === "weapon"
        ? localized(cat.weapons.find((w) => w.id === source.split("/")[1])?.weapon, locale)
        : label(cat, source, locale);
    return type + (kind !== "trait" && kind !== "role" ? " " + (index + 1) : "") + " · " + name;
  }
  const queryText = search.trim().toLowerCase();
  const slotMatches = new Set(
    bySlot && queryText
      ? slots
          .filter((slot) =>
            [slot, ...slot.parts].some((part) => {
              const { kind, source } = part;
              const names =
                kind === "weapon"
                  ? cat.weapons.find((w) => w.id === source.split("/")[1])?.weapon
                  : undefined;
              return [
                slotTitle(part),
                names?.en,
                names?.ru,
                label(cat, source, "en"),
                label(cat, source, "ru"),
              ].some((n) => n?.toLowerCase().includes(queryText));
            }),
          )
          .map((s) => s.key)
      : [],
  );
  const rows = displayRows.filter(
    (x) =>
      matches(x, filter) &&
      (!queryText ||
        (bySlot && slotMatches.has(slotByRow.get(x)!.key)) ||
        [
          ownersOf(x),
          equippedOn(x),
          ...sourceFiles(x),
          sourceName(x),
          effectScope(x),
          origin(x),
          description(x),
          requirement(x),
          x.rule.key,
          x.rule.en,
          x.rule.ru,
        ]
          .join(" ")
          .toLowerCase()
          .includes(queryText)),
  );
  const selectLine = (x: DisplayRow, count: number) => {
    const next = { ...settings };
    if (x.copies)
      x.copies.forEach((c, n) => {
        next[settingId(c)] = Number(n < count);
      });
    else {
      if (count && x.rule.defaultOff) {
        for (const other of result.rows) {
          if (
            other.rule.defaultOff &&
            other.owner.id === x.owner.id &&
            other.slot === x.slot &&
            other.rule.stat === x.rule.stat &&
            other.rule.group === x.rule.group &&
            settingId(other) !== settingId(x)
          )
            next[settingId(other)] = 0;
        }
      }
      next[settingId(x)] = count;
    }
    change({ settings: next });
  };
  const typeNames: Record<string, string> = {
    ModuleExtraType_Wormhole: familyLabels.oow,
    ModuleExtraType_Pet: familyLabels.trait,
    ModuleExtraType_WeaponActive: familyLabels.active,
    ModuleExtraType_WeaponPassive: familyLabels.passive,
    ModuleExtraType_Talent: familyLabels.matrix,
    ModuleExtraType_ProfessionPassive: familyLabels.profession,
    ModuleExtraType_CardPassive: familyLabels.relic,
    ModuleExtraType_CardActive: familyLabels.activeRelicDebuff,
    NoModule: familyLabels.untyped,
  };
  function typeGain(members: DisplayRow[]) {
    // Recalculate once without the visible group. Individual gains overlap
    // within a Multype column and when several effects share a RES cap.
    const included = members.filter((row) => gains.has(row));
    if (!included.length) return "—";
    const gain = included.length === 1
      ? gains.get(included[0])!
      : effectImpact(result, included.flatMap((row) => row.copies ?? [row]), db);
    return (
      <span className={s.gain} title={gainLabel} data-neutral={gain.factor === 1}>
        {impactText(gain.factor)}
      </span>
    );
  }
  function typeGroups(category: typeof rows) {
    const groups = new Map<string, typeof rows>();
    for (const x of category) {
      const key = x.damageColumn?.split("::")[1] ?? x.rule.stat;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(x);
    }
    return Array.from(groups, ([key, rows]) => ({ key, rows, family: null, total: null })).sort(
      (a, b) => order.indexOf(a.rows[0].rule.stat) - order.indexOf(b.rows[0].rule.stat),
    );
  }
  const sections = bySlot
    ? slots.map((slot) => {
        const { factor, baseGain, attackGain } = slot;
        const combined = slot.parts.some((part) => part.key !== slot.key);
        return {
          section: slot.key,
          stat: null,
          title: (
            <span className={s.slotName}>
              {slot.kind !== "reaction" && slot.kind !== "encounter" && <small>{person(slot.ownerId)}</small>}
              {combined ? (
                <>
                  {t("Weapon", "Оружие")} {slot.index + 1} · {label(cat, slot.source, locale)}
                  <span className={s.slotSources}>
                    {slot.parts.map((part) => (
                      <img
                        key={part.key}
                        src={sourceIcon(cat, part.source)}
                        data-trait={part.kind === "trait"}
                        alt={slotTitle(part)}
                      />
                    ))}
                  </span>
                </>
              ) : (
                slotTitle(slot)
              )}
            </span>
          ),
          value: (
            <span className={s.slotImpact}>
              {!!baseGain && (
                <small>
                  {slot.common && !slot.flatAtk ? stats.common : t("Base ATK", "Базовая ATK")}{" "}
                  {baseGain.toLocaleString(locale, { signDisplay: "always" })} →
                </small>
              )}
              {!!attackGain && (
                <small>
                  {attackGain.toLocaleString(locale, { signDisplay: "always" })} ATK →
                </small>
              )}
              {slot.unresolved ? (
                "—"
              ) : (
                impactText(factor)
              )}
            </span>
          ),
          category: slot.rows.filter((x) => rows.includes(x)),
        };
      })
    : view === "type"
      ? [...new Set([...Object.keys(typeNames), ...rows.map((x) => effectModule(x) ?? "")])].map(
          (module) => {
            const category = rows.filter((x) => (effectModule(x) ?? "") === module);
            return {
              section: "type-" + (module || "other"),
              title: module
                ? (typeNames[module] ?? categoryLabel(module, locale))
                : familyLabels.exceptions,
              stat: null,
              value: typeGain(category),
              category,
            };
          },
        )
      : order.map((stat) => ({
          section: stat,
          stat,
          title: stats[stat],
          value: categoryTotal(stat),
          category: rows.filter((x) => x.rule.stat === stat),
        }));
  function showSharedEffect(slotKey: string, effect: BuffLine) {
    const row = displayRows.find(x => x === effect || x.copies?.includes(effect)) ?? effect;
    if (!rows.includes(row)) {
      show("all");
      query("");
    }
    const key = bySlot ? slotKey : view === "type"
      ? "type-" + (effectModule(row) || "other")
      : row.rule.stat;
    setSlotJump({ key, rowId: row.id });
  }
  const onCount = active.filter((x) =>
    [...damageStats, "ignore", "shred", "atk", "common", "flatAtk", "postAtk", "critRate", "critDamage", "critShred", "critIgnore"].includes(x.rule.stat),
  ).length;
  const { projection, fighter } = result;
  const number = (value: number) => Math.round(value).toLocaleString(locale);
  const critLabel = t("Crit", "Крит");
  const fighterLabel = t("ATK and crit", "ATK и криты");
  const buildLabel = t("Imported build", "Импортированная сборка");
  const missingStats = build && (!profiles || build.partialCrit || fighter.universalAttack === null) && (
    <div className={s.buildStats}>
      {!profiles && <span>{t("Missing ATK for this element. Using the Ranking fighter.", "Нет ATK этой стихии. Используется боец Ranking.")}</span>}
      {profiles && build.partialCrit && <span>{t("Missing crit stats use Ranking values.", "Недостающие показатели крита взяты из Ranking.")}</span>}
      {profiles && fighter.universalAttack === null && <span>{t("Universal ATK is unknown. Its bonuses are excluded.", "Общая ATK неизвестна. Бонусы к ней исключены.")}</span>}
    </div>
  );
  function estimateDetails() {
    const universal = fighter.universalAttack;
    const post = (fighter.postPercentAttack ?? 0) + result.postAtk;
    const universalGain = (universal ?? 0) * result.common / 100;
    const attackBonus = fighter.attackPercent * 100 + result.atk;
    const rate = fighter.critChance * 100;
    return (
      <div className={rv.rollValueDialog}>
        <div className={rv.rollValueIntro}>
          <p>{t("We compare the player’s damage with and without an effect. Each percentage shows how much that effect adds to the current setup.", "Сравниваем урон игрока с эффектом и без него. Процент показывает, сколько этот эффект даёт при текущем составе и снаряжении.")}</p>
          <p>{t("Weapon tooltips add effects in the order shown. Each row shows its share of the total damage gain.", "В подсказке оружия эффекты добавляются по очереди сверху вниз. Каждая строка показывает вклад в общий прирост урона.")}</p>
          <p>{t("RES reduction counts from left to right within each player’s row, starting with the top row. Once the cap is reached, later sources can show 0% gain.", "Срез RES учитывается слева направо в каждой строке, по игрокам сверху вниз. После достижения лимита следующие источники могут показывать 0% прироста.")}</p>
        </div>
        <section className={rv.rollValueMethod}>
          <h3 className="font-semibold text-white">
            {profiles ? buildLabel : t("Reference player", "Эталонный игрок")}
            {" · "}{person(target)} · {elNames[element]}
          </h3>
          <div className={rv.rollValueProfile}>
            <div><span>{t("Flat ATK before ATK%", "Базовая ATK до ATK%")}{fighter.inherited && " · " + elNames[fighter.inherited.element]}</span><b>{number(fighter.flatAttack)}</b></div>
            <div><span>{t("ATK%")}</span><b>{delta(fighter.attackPercent * 100)}</b></div>
            <div><span>{t("Universal ATK", "Из неё общая ATK")}</span><b>{universal === null ? "—" : number(universal)}</b></div>
            <div><span>{t("Total ATK", "Итоговая ATK")}</span><b>{number(projection.referenceAttack)}</b></div>
            <div><span>{stats.critRate}</span><b>{pct(rate)}</b></div>
            <div><span>{stats.critDamage}</span><b>{delta(fighter.critDamageBonus * 100)}</b></div>
          </div>
          {profiles ? <p className={rv.rollValueNote}>{t("We remove bonuses already included in the imported stats before applying the selected effects.", "Перед расчётом убираем из характеристик сборки уже учтённые бонусы, чтобы не применить их дважды.")}</p> : !build && (
            <p className={rv.rollValueNote}>{t("Without a Build import, we use the same starting stats as Tools → Ranking.", "До импорта сборки берём исходные характеристики бойца из раздела «Инструменты → Рейтинг».")}</p>
          )}
          {missingStats}
        </section>
        <section className={rv.rollValueMethod}>
          <h3 className="font-semibold text-white">{t("ATK", "ATK")} · {number(projection.referenceAttack)} → {number(projection.attack)} ({mult(projection.attackFactor)})</h3>
          <div className={rv.rollValueIntro}><p>{t("Universal ATK bonuses apply only to the universal part of base ATK. ATK% then scales the whole base, including flat bonuses.", "Бонус к общей атаке считаем только от общей части базовой ATK. Затем ATK% усиливает всю базу вместе с прибавками в единицах.")}</p></div>
          <div className={rv.rollValueFormula}>
            {universal !== null && universalGain !== 0 && (
              <code>{stats.common} · {number(universal)} × {pct(result.common)} ≈ {signedNumber(universalGain)}</code>
            )}
            {(universalGain !== 0 || result.flatAtk !== 0) && (
              <code>
                {t("Base ATK", "Базовая ATK")} · {number(fighter.flatAttack)}
                {universalGain !== 0 && term(universalGain, number)}
                {result.flatAtk !== 0 && term(result.flatAtk, number)} ≈ {number(projection.baseAttack)}
              </code>
            )}
            {result.atk !== 0 && (
              <code>{t("ATK%")} · {pct(fighter.attackPercent * 100)}{term(result.atk, pct)} ≈ {pct(attackBonus)}</code>
            )}
            <code>{number(projection.baseAttack)} × (1{term(attackBonus, pct)}) ≈ {number(projection.nativeAttack)}</code>
            {fighter.inherited && <code>{elNames[element]} · ({number(projection.nativeAttack)} + {number(fighter.inherited.added)}) × (1 + {pct(fighter.inherited.percent * 100)}) ≈ {number(projection.attack - post)}</code>}
            {!!post && <code>{number(projection.attack - post)}{term(post, number)} ≈ {number(projection.attack)}</code>}
          </div>
        </section>
        <section className={rv.rollValueMethod}>
          <h3 className="font-semibold text-white">{critLabel} · {critResistance === null ? "—" : mult(projection.critFactor)}</h3>
          <div className={rv.rollValueIntro}><p>{t("Add crit rate bonuses, subtract the target’s remaining crit resistance, then limit the chance to 0–100%. Only critical hits gain extra crit damage.", "К шансу крита прибавляем бонусы и вычитаем оставшееся сопротивление цели. Ограничиваем результат диапазоном 0–100%. Критический урон усиливает только критические попадания.")}</p></div>
          {critResistance !== null && (
            <div className={rv.rollValueFormula}>
              {projection.remaining !== result.critTarget.resistance && (
                <code>{critResLabel} · {pct(result.critTarget.resistance)} − {pct(result.critTarget.resistance - projection.remaining)} → {pct(projection.remaining)}</code>
              )}
              <code>
                {stats.critRate} · {pct(rate)}{result.critRate !== 0 && term(result.critRate, pct)}
                {projection.remaining < 0 ? " + " : " − "}{pct(Math.abs(projection.remaining))} → {pct(projection.critChance * 100)}
              </code>
              <code>{stats.critDamage} · {delta(fighter.critDamageBonus * 100)} → {delta(projection.critBonus * 100)}</code>
              <code>
                (1 + {pct(projection.critChance * 100)} × {pct(projection.critBonus * 100)}) ÷{" "}
                (1 + {pct(projection.baselineCritChance * 100)} × {pct(fighter.critDamageBonus * 100)}) ≈ {projection.critFactor.toFixed(3)}
              </code>
            </div>
          )}
        </section>
      </div>
    );
  }
  const factors = [
    ...damageStats.map(key => ({ name: stats[key], solo: result.solo[key], full: result.damage[key] })),
    { name: t("ATK", "ATK"), solo: result.solo.attackFactor, full: projection.attackFactor },
    { name: critLabel, solo: result.solo.critFactor, full: result.alliedCuts.beforeCritFactor },
    { name: t("RES", "RES"), solo: result.solo.res, full: result.alliedCuts.beforeResFactor },
  ];
  const cuts = result.alliedCuts;
  const cutsLabel = t("Ally RES and crit RES reductions", "Срезы RES и критрезиста союзниками");
  function partyFactor(key: "solo" | "allies") {
    const solo = key === "solo";
    const total = solo ? result.solo.multiplier : result.team;
    return disclosure(
      key,
      <>
        <span>{solo ? t("Solo", "Соло") : t("Team over solo", "Вклад команды")}</span>
        <b>{mult(total)}</b>
      </>,
      <div className={s.sources}>
        {factors.map(factor => (
          <div key={factor.name}>
            <span>{factor.name}</span>
            <b>{mult(solo ? factor.solo : factor.solo > 0 ? factor.full / factor.solo : null)}</b>
          </div>
        ))}
        {!solo && <>
          <div className={s.sum}>
            <span>{t("Without ally reductions", "Без срезов союзников")}</span>
            <b>{cuts.otherTeam === null ? "—" : mult(cuts.otherTeam)}</b>
          </div>
          <div>
            <span>{stats.shred}<small> · {pct(cuts.beforeRes)} → {pct(result.impact.effective)}</small></span>
            <b>{mult(cuts.res)}</b>
          </div>
          <div>
            <span>{stats.critShred}<small> · {stats.critRate} {pct(cuts.beforeCritChance * 100)} → {pct(projection.critChance * 100)}</small></span>
            <b>{mult(cuts.crit)}</b>
          </div>
          <div className={s.sum}>
            <span>{cutsLabel}</span>
            <b>{cuts.factor === null ? "—" : mult(cuts.factor)}</b>
          </div>
          {total !== null && cuts.otherTeam !== null && cuts.factor !== null && (
            <code>{product([cuts.otherTeam, cuts.factor].map(value => +value.toFixed(3)))} ≈ {total.toFixed(3)}</code>
          )}
        </>}
        {total !== null && <code>
          {solo
            ? product(factors.map(factor => +factor.solo.toFixed(3)))
            : result.multiplier.toFixed(3) + " ÷ " + result.solo.multiplier.toFixed(3)}
          {" ≈ "}{total.toFixed(3)}
        </code>}
      </div>,
    );
  }

  function sourceLine(row: BuffLine, amount: string, detail?: string) {
    return (
      <div key={row.id}>
        <span>{sourceName(row)}{(row.slot !== "encounter" || row.rule.team) && <small> · {incomingBuff(row) ? filters.team : person(row.owner.id)}{detail && " · " + detail}</small>}</span>
        <b>{amount}</b>
      </div>
    );
  }

  function fighterBreakdown() {
    const base = t("Base", "База");
    const total = t("Total", "Итого");
    const universal = fighter.universalAttack;
    const atkPercent = fighter.attackPercent * 100 + result.atk;
    const critBase = fighter.critChance * 100;
    const critTarget = result.critTarget;
    const presetName = critDefaults.find(option => option.id === critEnemy)?.name ?? base;
    const chance = critResistance === null ? "—" : pct(projection.critChance * 100);
    const critBonus = delta(projection.critBonus * 100);
    const rows = (stat: BuffLine["rule"]["stat"]) => active.filter(x => x.rule.stat === stat);
    function percentLines(stat: "atk" | "critRate" | "critDamage") {
      const lines = rows(stat);
      return <>
        {lines.map(row => sourceLine(row, delta(row.amount)))}
        {lines.length > 1 && (
          <div className={s.subtotal}><span>{t("buffs", "Бафы")}</span><b>{delta(result[stat])}</b></div>
        )}
      </>;
    }
    function entry(key: string, name: string, value: string, body: ReactNode) {
      return disclosure(key, <><span>{name}</span><b>{value}</b></>, <div className={s.sources}>{body}</div>, true);
    }
    return (
      <div className={s.reference}>
        <div className={s.summary}>
          <span>ATK · {number(projection.referenceAttack)} → {number(projection.attack)}</span>
          <b>{mult(projection.attackFactor)}</b>
        </div>
        {entry("flatAtk", t("Base ATK", "Базовая ATK"), number(projection.baseAttack), <>
          <div><span>{base} · {elNames[fighter.inherited?.element ?? element]}</span><b>{number(fighter.flatAttack)}</b></div>
          {rows("common").map(row => sourceLine(row,
            universal === null ? "—" : signedNumber(universal * row.amount / 100),
            stats.common + " " + (universal === null ? "—" : number(universal)) + " × " + pct(row.amount),
          ))}
          {rows("flatAtk").map(row => sourceLine(row, signedNumber(row.amount), row.rule.flatCap ? t("At cap", "Максимум") : undefined))}
          <div className={s.sum}><span>{total}</span><b>{number(projection.baseAttack)}</b></div>
        </>)}
        {entry("atk", t("ATK%") + " · " + elNames[fighter.inherited?.element ?? element], delta(atkPercent), <>
          <div><span>{base}</span><b>{delta(fighter.attackPercent * 100)}</b></div>
          {percentLines("atk")}
          <div className={s.sum}><span>{total}</span><b>{delta(atkPercent)}</b></div>
          <code>{number(projection.baseAttack)} × (1{term(atkPercent, pct)}) ≈ {number(projection.nativeAttack)}</code>
        </>)}
        {!!result.postAtk && entry("postAtk",stats.postAtk,signedNumber(result.postAtk),
          rows("postAtk").map(row=>sourceLine(row,signedNumber(row.amount))))}
        <div className={s.summary}>
          <span>{critLabel} · {chance} × {pct(projection.critBonus * 100)}</span>
          <b>{critResistance === null ? "—" : mult(projection.critFactor)}</b>
        </div>
        {entry("critRate", stats.critRate, chance, <>
          <div><span>{base}</span><b>{pct(critBase)}</b></div>
          {percentLines("critRate")}
          {critResistance !== null && <div><span>{critResLabel}</span><b>{projection.remaining < 0 ? "+" : "−"}{pct(Math.abs(projection.remaining))}</b></div>}
          <div className={s.sum}><span>{total}</span><b>{chance}</b></div>
          {critResistance !== null && projection.excessCrit > 0 && (
            <code>{t("Over cap", "Сверх лимита")} {delta(projection.excessCrit)}</code>
          )}
        </>)}
        {entry("critDamage", stats.critDamage, critBonus, <>
          <div><span>{base}</span><b>{delta(fighter.critDamageBonus * 100)}</b></div>
          {percentLines("critDamage")}
          <div className={s.sum}><span>{total}</span><b>{critBonus}</b></div>
        </>)}
        {entry("critResistance", critResLabel, critResistance === null ? "—" : pct(projection.remaining), <>
          <div><span>{presetName}</span><b>{critResistance === null ? "—" : pct(critTarget.resistance)}</b></div>
          {(["critShred", "critIgnore"] as const).flatMap(stat =>
            rows(stat).map(row => sourceLine(row, delta(-row.amount), stats[stat]))
          )}
          <div className={s.sum}><span>{total}</span><b>{critResistance === null ? "—" : pct(projection.remaining)}</b></div>
        </>)}
      </div>
    );
  }
  function statSummary() {
    const {hit} = result;
    const origin = sourceLabel(currentPlayer?.importOrigin);
    const source = !profiles ? t("Ranking") : build?.partialCrit && currentPlayer?.importOrigin !== "ranking"
      ? origin + " + " + t("Ranking") : origin;
    const native = fighter.inherited ? " · " + elNames[fighter.inherited.element] : "";
    const critRate = fighter.critChance * 100 + (result.critTarget.bonus ?? 0) + result.critRate;
    const buildDamageLabel = build ? t("Build DMG%", "Урон из Build") : t("Ranking") + " · " + t("DMG%");
    const cardDamage = build && !profiles ? t("Skipped", "Пропущено")
      : fighter.buildDamage === undefined ? t("Reimport Build", "Повторите импорт")
      : fighter.buildDamage === null ? t("Unavailable", "Нет данных") : pct((fighter.ownDamage ?? fighter.buildDamage) * 100);
    function stat(icon: "element" | "attack" | "crit" | "critDamage" | "shield" | "critRes" | "damage", label: string, value: string, primary = false) {
      const src = icon === "element" ? cat.elementIcons[element]?.icon
        : icon === "critRes" ? bossCritIcon && gameAsset(bossCritIcon)
        : icon === "shield" ? cat.resistanceIcons[element]?.icon : cat.displayIcons[icon]?.icon;
      return (
        <div className={primary ? s.statTotal : undefined}>
          <dt>
            {src && <img alt="" width={18} height={18} src={src}
              className={icon === "shield" ? "resistance-icon" : icon === "element" || icon === "critRes" ? undefined : s.statIcon}
              data-resistance-element={icon === "shield" ? element : undefined} />}
            {label}
          </dt>
          <dd>{value}</dd>
        </div>
      );
    }
    return (
      <StatGroup id="stats-summary" title={t("Stats summary", "Сводка характеристик")}>
        <StatGroup id="player-stats" title={t("Player stats", "Статы игрока")} caption={person(target) + " · " + source}>
          <dl>
            {stat("element", t("Total ATK", "Итоговая ATK") + " · " + elNames[element], number(projection.attack), true)}
            {stat("attack", t("Base ATK", "Базовая ATK") + native, number(projection.baseAttack))}
            {stat("attack", t("ATK%") + native, pct(fighter.attackPercent * 100 + result.atk))}
          </dl>
          <dl>
            {stat("crit", stats.critRate, pct(critRate))}
            {stat("crit", t("Crit chance vs. target", "Шанс крита по цели"), critResistance === null ? "—" : pct(projection.critChance * 100), true)}
            {stat("critDamage", stats.critDamage, pct(projection.critBonus * 100))}
          </dl>
          <dl>
            {stat("shield", stats.ignore, pct(result.ignore))}
            {stat("critRes", stats.critIgnore, pct(result.critIgnore))}
          </dl>
        </StatGroup>
        <StatGroup id="enemy-stats" title={t("Enemy stats", "Статы противника")} caption={elNames[element]}>
          <dl>
            {stat("shield", t("Effective RES", "Итоговое сопротивление"), resistance === null ? "—" : pct(result.impact.effective), true)}
            {stat("critRes", t("Effective crit resistance", "Итоговое сопротивление критам"), critResistance === null ? "—" : pct(projection.remaining), true)}
          </dl>
        </StatGroup>
        <StatGroup id="target-damage" title={t("Average hit vs. target", "Средний удар по цели")} caption={pct(100) + " " + t("ATK", "ATK")}>
          <dl>
            {stat("element", buildDamageLabel + " · " + elNames[element], cardDamage)}
            {fighter.ownDamage !== undefined && fighter.buildDamage != null &&
              stat("element", t("With inheritance", "С наследованием"), pct(fighter.buildDamage * 100))}
          </dl>
          <dl>
            {stat("attack", t("Solo", "Соло") + " · ×1", validTarget ? number(hit.solo) : "—")}
            {stat("damage", t("Team over solo", "Вклад команды"), validTarget && hit.factor !== null ? mult(hit.factor) : "—")}
          </dl>
          <dl>
            {stat("attack", t("Total ATK", "Итоговая ATK"), number(projection.attack))}
          </dl>
          <details className={s.hitFactors}>
            <summary>
              <b>{critResistance === null ? "—" : mult(hit.beforeResFactor)}</b>
              {t("Multiplier before RES", "Множитель до RES")}
            </summary>
            <dl>
              {stat("critDamage", critLabel + (critResistance === null ? "" : " · 1 + " + pct(projection.critChance * 100) + " × " + pct(projection.critBonus * 100)), critResistance === null ? "—" : mult(hit.meanCrit))}
              {stat("element", buildDamageLabel, mult(hit.buildDamageFactor))}
              {damageStats.map(key => <Fragment key={key}>{stat("damage", stats[key], mult(result.damage[key]))}</Fragment>)}
            </dl>
          </details>
          <dl>
            {stat("attack", t("With team before RES", "С командой до RES"), critResistance === null ? "—" : number(hit.beforeRes))}
            {stat("shield", resistance === null ? t("RES", "RES") : "1 − " + pct(result.impact.effective) + " " + t("RES", "RES"), resistance === null ? "—" : "×" + hit.retained.toFixed(4))}
            {stat("attack", t("With team after RES", "С командой после RES"), validTarget ? number(hit.amount) : "—", true)}
            {stat("damage", t("Hit / total ATK", "Урон по цели / итоговая ATK"), validTarget && hit.perAttack !== null ? mult(hit.perAttack) : "—", true)}
          </dl>
        </StatGroup>
      </StatGroup>
    );
  }
  const gainModeLabel = t("Show damage gain (%)", "Показать прирост урона (%)");
  const gainModes = (label: string) => (
    <div className={s.gainModes} role="group" aria-label={gainModeLabel}>
      <span>{label}</span>
      <div className={s.viewModes}>
        {(["slot", "requirement", "character"] as const).map((mode) => (
          <button
            type="button"
            key={mode}
            aria-pressed={mode === impactMode}
            onClick={() => setImpactMode(mode)}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              {mode === "slot" ? <path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z" />
                : mode === "requirement" ? <path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7L12 5M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7L12 19" />
              : <path strokeLinejoin="round" d="m8 14 9-11 4-1-1 5-10 9M5 11l8 8M8.5 15.5 3 21m-1-2 3 3" />}
            </svg>
            {impactModes[mode]}
          </button>
        ))}
      </div>
    </div>
  );
  const importLabel = meSource === "profile" ? t("Import", "Импорт") + " · " + sourceLabel(meSource)
    : t("Import me from Build", "Импортировать меня из Build").replace("Build", meSource === "ranking" ? "Ranking" : "Build");
  const addAllyButton = (
    <button
      type="button"
      className={s.add}
      disabled={busy}
      onClick={() => {
        let id = "ally-" + ++nextId.current;
        while (players.some(p => p.id === id)) id = "ally-" + ++nextId.current;
        added.current = id;
        change({
          players: [
            ...players,
            player(id, t("Player", "Игрок") + " " + (players.length + 1)),
          ],
        });
      }}
    >
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24"
        fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
        <circle cx="9" cy="7.5" r="3.5" />
        <path d="M2 20v-1a6 5 0 0 1 6-5h2a6 5 0 0 1 6 5v1M19 8v6m-3-3h6" />
      </svg>
      {t("Add ally", "Добавить союзника")}
    </button>
  );
  return (
    <main className={s.page} id="multiplier-board">
      {teamOpen && (
        <TeamEffects
          cat={cat}
          db={db}
          inset={inset}
          onClose={closeTeam}
          stats={stats}
          elements={elNames}
          fileList={fileList}
          reviewNote={reviewNote}
        />
      )}
      <header className={s.title}>
        <div className={s.titleModes}>
          <h1>
            {t("Damage multiplier", "Множитель урона")} <small>{t("Gacha", "Гача")}</small>
          </h1>
          {gainModes(gainModeLabel)}
        </div>
        <div className={s.tools}>
          {shared && <button type="button" className={s.importMe} onClick={() => { window.location.hash = ""; }}>
            {t("Back to my team", "К моему составу")}
          </button>}
          {!matchesBuild && (
            <button type="button" className={s.importMe} aria-label={importLabel} disabled={busy} onClick={() => load()}>
              <span>{importLabel.split(/ (me|меня) /).map((part, i) =>
                i === 1 ? <Fragment key={i}> <strong>{part}</strong> </Fragment> : part
              )}</span>
            </button>
          )}
          <button
            type="button"
            className={s.teamButton}
            aria-haspopup="dialog"
            onClick={() => setTeamOpen(true)}
          >
            <svg
              aria-hidden="true"
              width="17"
              height="17"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
            >
              <circle cx="9" cy="8" r="3.5" />
              <path d="M2 20v-2a6 5 0 0 1 6-5h2a6 5 0 0 1 6 5v2M16 5a3.5 3.5 0 0 1 0 6.5M18 14q4 1 4 6" />
            </svg>
            {t("Team buffs", "Баффы команды")}
          </button>
          <MultypeGuideLink locale={locale} newTab />
          {addAllyButton}
          <CompPresetSelect
            id="multiplier-comp"
            locale={locale}
            activePreset=""
            onPresetSelect={loadPreset}
            importMenu={{
              label: t("Import from Comp", "Импорт из Comp"),
              linkLabel: codeLabel + "…",
              disabled: busy,
            }}
          />
          <input
            hidden
            ref={file}
            type="file"
            accept=".tofbuild"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) { setBuildLink(undefined); confirmFile(f); }
            }}
          />
        </div>
      </header>
      {removeId && players.length > 1 && players.some(p => p.id === removeId) && (
        <Dialog
          isOpen compact type="danger"
          title={t("Remove {0} from the team?", "Удалить «{0}» из команды?").replace("{0}", () => person(removeId))}
          cancelLabel={t("Cancel", "Отмена")}
          confirmLabel={t("Remove", "Удалить")}
          onClose={() => setRemoveId(undefined)}
          onConfirm={() => {
            const next = players.filter(p => p.id !== removeId).map(p =>
              p.linkedId === removeId ? { ...p, linkedId: undefined } : p);
            if (target === removeId) selectPlayer(next[0].id, undefined, next);
            else change({ players: next });
            setRemoveId(undefined);
          }}
        />
      )}
      {compCode !== undefined && (
        <Modal
          appearance="tool"
          viewportTopInset={inset}
          isOpen
          onClose={() => setCompCode(undefined)}
          ariaLabel={codeLabel}
          className="info-ui"
        >
          <Modal.Header>
            <Modal.Title>{codeLabel}</Modal.Title>
          </Modal.Header>
          <Modal.Body>
            <form
              className={s.confirm}
              onSubmit={(e) => {
                e.preventDefault();
                importComp();
              }}
            >
              <a href="/tools/comp/" target="_blank" rel="noreferrer">
                {t("Open Comp", "Открыть Comp")} ↗
              </a>
              <input
                autoFocus
                aria-label={codeLabel}
                placeholder={codeLabel}
                maxLength={65536}
                value={compCode}
                onChange={(e) => {
                  setCompCode(e.target.value);
                  setCompError("");
                }}
              />
              {compError && <p role="alert">{compError}</p>}
              <Button type="button" variant="outline" onClick={() => setCompCode(undefined)}>
                {t("Cancel", "Отмена")}
              </Button>
              <Button type="submit" disabled={!compCode.trim()}>
                {t("Load team", "Загрузить команду")}
              </Button>
            </form>
          </Modal.Body>
        </Modal>
      )}
      {buildLink !== undefined && (
        <Modal appearance="tool" viewportTopInset={inset} isOpen className="info-ui"
          ariaLabel={linkLabel} onClose={() => { if (!busy) setBuildLink(undefined); }}>
          <Modal.Header>
            <Modal.Title>{t("Import", "Импорт")} · {person(importFor.current ?? target)}</Modal.Title>
          </Modal.Header>
          <Modal.Body>
            <form className={s.confirm} onSubmit={event => {
              event.preventDefault();
              if (!busy && buildLink.trim()) void load({link: buildLink.trim()});
            }}>
              <a href="/tools/build/profiles/" target="_blank" rel="noreferrer">
                {t("All profiles", "Все профили")} ↗
              </a>
              <input autoFocus aria-label={linkLabel} placeholder={linkLabel} inputMode="url"
                disabled={busy} maxLength={2048} value={buildLink} aria-invalid={!!linkError}
                onChange={event => { setBuildLink(event.target.value); setLinkError(""); }} />
              {linkError && <p role="alert">{linkError}</p>}
              <Button type="button" variant="outline" disabled={busy} onClick={() => load({demo: true})}>
                {sourceLabel("demo")} · {cat.demoDraft.profile.name}
              </Button>
              <Button type="button" variant="outline" disabled={busy} onClick={() => file.current?.click()}>
                {t("Import .tofbuild", "Загрузить .tofbuild")}
              </Button>
              <Button type="submit" disabled={busy || !buildLink.trim()}>
                {t("Import", "Импорт")}
              </Button>
            </form>
          </Modal.Body>
        </Modal>
      )}
      {pendingFile && (
        <Modal
          appearance="tool"
          viewportTopInset={inset}
          isOpen
          onClose={() => confirmFile(undefined)}
          ariaLabel={t("Import .tofbuild", "Загрузить .tofbuild")}
          className="info-ui"
        >
          <Modal.Header>
            <Modal.Title>{t("Import .tofbuild", "Загрузить .tofbuild")}</Modal.Title>
          </Modal.Header>
          <Modal.Body>
            <div className={s.confirm}>
              <p>
                {t(
                  "Build sends this file to the server and may publish your gear and build card in the ranking.",
                  "Build отправит файл на сервер. Экипировка и карточка билда могут появиться в рейтинге.",
                )}
              </p>
              <Button variant="outline" onClick={() => confirmFile(undefined)}>
                {t("Cancel", "Отмена")}
              </Button>
              <Button
                onClick={() => {
                  confirmFile(undefined);
                  void load({upload: pendingFile});
                }}
              >
                {t("Import .tofbuild", "Загрузить .tofbuild")}
              </Button>
            </div>
          </Modal.Body>
        </Modal>
      )}
      <div className={s.board}>
        <div className={s.left}>
          <div className={s.lineup} id="team">
            <a className={s.jump} href="#result">
              {t("Result", "Результат")} ↓
            </a>
            <div className={s.rosterLabels} aria-hidden="true">
              <span>{compLabels.colRolePlayer}</span>
              <span>{compLabels.colTrait}</span>
              <span>{compLabels.colWeapons}</span>
              <span>{compLabels.colMatrices}</span>
              <span>{compLabels.colRelics}</span>
            </div>
            {players.map((p, index) => (
                <Equipment
                  db={db}
                  bygone={typeof encounter === "object" && encounter.mode !== "fce"}
                  key={p.id}
                  inset={inset}
                  playerName={person(p.id)}
                  priority={index}
                  count={players.length}
                  move={movePlayer}
                  link={links.get(p.id)}
                  impacts={slots.filter(slot => slot.kind === "reaction"
                    ? p.id === target
                    : slot.kind !== "encounter" && slot.ownerId === p.id)}
                  titanEffects={p.id === target ? result.rows.filter(row =>
                    row.owner.id === target && row.state === "active" && row.rule.key.startsWith("encounter/titan/")
                  ).map(row => ({ row, slot: slotByRow.get(row)!, factor: effectImpact(result, [row], db).factor })) : []}
                  contributionDetails={effectSummary}
                  onImpact={showSlot}
                  onSharedEffect={showSharedEffect}
                  heldSlot={p.id === target ? activeSource?.owner.activeSlot : undefined}
                  person={(id) => {
                    const member = players.find((x) => x.id === id)!;
                    const role = activeRoleResonance(member, cat);
                    return {
                      name: person(id),
                      icon: role?.icon,
                      role: role ? localized(role.name, locale) : "",
                      number: players.indexOf(member) + 1,
                    };
                  }}
                  onLink={(id) => change({ players: setLinkPartner(players, p.id, id) })}
                  locked={busy}
                  p={p}
                  cat={cat}
                  locale={locale}
                  exclude={db.excluded}
                  target={p.id === target}
                  onTarget={() => selectPlayer(p.id)}
                  onFile={() => {
                    importFor.current = p.id;
                    setLinkError("");
                    setBuildLink("");
                  }}
                  edit={(fn) => edit(p, fn)}
                  remove={players.length > 1 ? () => setRemoveId(p.id) : undefined}
                />
              ))}
            <ContentBar key={target} cat={cat} db={db} squad={squad}
              modes={defaults} onMode={selectEncounter}
              resistances={<>
                {resistances.map(field => (
                  <label key={field.id} data-hint={field.title}>
                    {field.icon || field.title}
                    {resistanceInput(field, true)}%
                  </label>
                ))}
                {capNote && <small id="content-res-cap">{capNote}</small>}
              </>}
              preview={previewContent} multiplier={result.multiplier} typeNames={typeNames} tipEffect={tipEffect}
              impacts={slots.filter(slot => slot.kind === "encounter" && slot.first.owner.id === target)}
              onImpact={showSlot}
              inset={inset} change={change} disabled={busy} elNames={elNames}/>
            <div className={s.impactLegend}>
              {addAllyButton}
              <div className={s.modeNote} aria-live="polite">
                {Object.entries(impactNotes).map(([mode, note]) => (
                  <span key={mode} aria-hidden={mode !== impactMode}>{note}</span>
                ))}
              </div>
              <Tooltip portal dismissOnAction viewportTopInset={inset}
                content={t("Includes player names, stats, equipment, buffs and target settings.", "Ссылка содержит имена, характеристики, снаряжение, бафы и настройки цели.")}>
                <button type="button" disabled={busy} onClick={shareCalculation}>
                  <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
                  </svg>
                  {t("Copy calculation link", "Скопировать расчёт")}
                </button>
              </Tooltip>
              <Tooltip portal dismissOnAction viewportTopInset={inset}
                content={t("Open the team and equipment in Comp without calculation settings.", "Ссылка на состав и снаряжение в Comp без настроек расчёта.")}>
                <button type="button" disabled={busy} onClick={sharePreset}>
                  {t("Copy team for Comp", "Скопировать состав для Comp")}
                </button>
              </Tooltip>
              <button type="button" aria-haspopup="dialog" onClick={() => setEstimateOpen(true)}>
                {estimateLabel}
                <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor">
                  <circle cx="8" cy="8" r="6.5" />
                  <path d="M8 7v4M8 4.8v.4" strokeWidth="1.5" strokeLinecap="round" />
                </svg>
              </button>
            </div>
          </div>
          {estimateOpen && (
            <Modal
              appearance="tool"
              viewportTopInset={inset}
              isOpen
              onClose={() => setEstimateOpen(false)}
              size="lg"
              ariaLabel={estimateLabel}
              className="info-ui"
            >
              <Modal.Header>
                <Modal.Title>{estimateLabel}</Modal.Title>
              </Modal.Header>
              <Modal.Body>
                {estimateDetails()}
              </Modal.Body>
            </Modal>
          )}
          <section className={s.table} id="breakdown" data-slots={bySlot}>
            <div className={s.head}>
              <h2 id="breakdown-title">{t("Effect breakdown", "Разбор эффектов")}</h2>
              {gainModes("%")}
              <div className={s.viewModes} role="group" aria-labelledby="breakdown-title">
                <span>{t("Sort", "Сортировка")}</span>
                <button
                  type="button"
                  aria-pressed={view === "category"}
                  onClick={() => setView("category")}
                >
                  {t("By category", "По категориям")}
                </button>
                <button
                  type="button"
                  aria-pressed={view === "type"}
                  onClick={() => setView("type")}
                >
                  {t("By type", "По типу")}
                </button>
                <button type="button" aria-pressed={bySlot} onClick={() => setView("slot")}>
                  {t("By slot", "По слотам")}
                </button>
              </div>

              <div className={s.searchBox}>
                <CatalogSearch
                  placeholder={t("Find a source…", "Найти источник…")}
                  clearAriaLabel={t("Clear search", "Очистить поиск")}
                  value={search}
                  debounceMs={80}
                  onChange={query}
                />
              </div>
            </div>
            <div className={s.filters}>
              {Object.entries(filters).map(([k, name]) => (
                <FilterChip key={k} value={k} variant="yellow" active={filter === k} onClick={show}>
                  {name}{" "}
                  <span className={s.filterCount}>
                    {result.rows.filter((x) => matches(x, k)).length}
                  </span>
                </FilterChip>
              ))}
            </div>
            {bySlot && (
              <div className={s.impactNote}>
                <p>
                  {t(
                    "Each percentage shows the damage gain from that slot’s active effects. Replaced copies contribute 0%. These percentages do not add up.",
                    "Процент показывает прирост урона от активных эффектов слота. Заменённые копии дают 0%. Проценты разных слотов нельзя складывать.",
                  )}
                </p>
              </div>
            )}
            <div className={s.columns} ref={breakdownColumns}>
              <span>{t("Source", "Источник")}</span>
              <span>{t("Effect", "Эффект")}</span>
              <span className={s.gainTitle}>{gainLabel}</span>
              <span className={s.ownerTitle}>{t("Owner", "Владелец")}</span>
              <span>{t("Status", "Статус")}</span>
            </div>
            {!rows.length && (
              <p className={s.empty}>
                {result.rows.length
                  ? t("No matching effects", "Нет подходящих эффектов")
                  : t(
                      "Pick a weapon or import a build to see effects.",
                      "Выберите оружие или загрузите сборку.",
                    )}
              </p>
            )}
            <PanelState jump={slotJump}>
            {sections.map(({ section, stat, category, title, value }) => {
              if (!category.length) return null;
              const slot = bySlot ? slotByRow.get(category[0]) : undefined;
              const slotTotal = slot?.rows.length ?? category.length;
              const parts =
                slot && (slot.parts.length > 1 || slot.parts[0].key !== slot.key)
                  ? slot.parts
                      .map((part) => ({
                        ...part,
                        rows: part.rows.filter((row) => category.includes(row)),
                        family: null,
                        total: null,
                      }))
                      .filter((part) => part.rows.length)
                  : null;
              const grouped =
                view === "type"
                  ? typeGroups(category)
                  : stat === "final" || stat === "elemental" || stat === "taken"
                    ? groupEffects(category, result.groups)
                    : null;
              const columns = parts ?? grouped ?? [
                { key: section, rows: category, family: null, total: null },
              ];
              // Several Multype columns can belong to one collapsible family.
              const subgroups = new Map<string, (typeof columns)[number][]>();
              for (const column of columns) {
                const key = column.family ?? column.key;
                const group = subgroups.get(key);
                if (group) group.push(column);
                else subgroups.set(key, [column]);
              }
              const fullView = filter === "all" && !search.trim();
              const equation = fullView && stat && categoryEquation(stat, category);
              return (
                <div key={section} className={s.effectSection} data-combined={!!parts}>
                  <EffectGroup
                    name={section}
                    onToggle={button => {
                      // Keep the clicked heading visible when a long pinned group collapses.
                      const block = button.closest<HTMLElement>("." + s.effectSection);
                      const pinnedTop = inset + (breakdownColumns.current?.offsetHeight ?? 0);
                      if (block && block.getBoundingClientRect().top < pinnedTop) {
                        block.scrollIntoView({ block: "start", behavior: "instant" });
                      }
                    }}
                    heading={<>
                      {bySlot ? title : <span>{title}</span>}{" "}
                      <small>
                        {category.length}
                        {category.length < slotTotal && " / " + slotTotal}
                      </small>
                      {equation && <span className={s.groupProduct}>{equation}</span>}
                      {(fullView || view === "type" || (bySlot && category.length === slotTotal)) && value && (
                        <b>{value}</b>
                      )}
                    </>}
                  >
                      {Array.from(subgroups, ([key, columns]) => {
                        const { family } = columns[0];
                        const part =
                          family && (stat === "final" || stat === "elemental" || stat === "taken")
                            ? result.breakdown[stat].find((p) => p.family === family)
                            : null;
                        const sourcePart = parts?.find((p) => p.key === key);
                        const members = columns.flatMap((column) => column.rows);
                        const contribution =
                          sourcePart && category.length === slotTotal
                            ? effectImpact(result, sourcePart.rows, db)
                            : undefined;
                        const name = sourcePart
                          ? slotTitle(sourcePart)
                          : family
                            ? familyLabels[family]
                            : view === "type"
                              ? members[0].damageColumn === "NoModule::FinalDamageExtraUpMult"
                                ? familyLabels.normal
                                : stats[members[0].rule.stat]
                              : null;
                        const groupId = section + "/" + key;
                        const body = columns.map(({ key: columnKey, total, rows }) => (
                          <Fragment key={columnKey}>
                            {part && part.groups.length > 1 && total && total.lines.length > 1 && fullView && (
                              <div className={s.partialSum}>
                                {total.lines.every((line) => line.source === rows[0].source) &&
                                  label(cat, rows[0].source, locale) + " · "}
                                {groupFormula(total)} →{" "}
                                {mult(total.factor)}
                              </div>
                            )}
                            {rows.map((x: DisplayRow) => {
                              const { rule: r, state } = x;
                              const art = effectArt(x);
                              const gain = gains.get(x);
                              const conditions = requirement(x, true);
                              const files = sourceFiles(x);
                              const switchable =
                                (["active", "pending", "off", "replaced"].includes(state) ||
                                  (r.defaultOff &&
                                    (state === "position" || state === "hitType"))) &&
                                r.stat !== "hitIgnore";
                              const host =
                                x.hostWeaponIndex ??
                                x.owner.weapons.indexOf(x.source.split("/")[1]);
                              const switchTo =
                                state === "position" &&
                                r.position === "main" &&
                                currentPlayer?.id === x.owner.id &&
                                host >= 0
                                  ? cat.weapons.find((w) => w.id === x.owner.weapons[host])
                                  : undefined;
                              const explanation = (locale === "ru" ? r.ru : r.en) || r.en;
                              return (
                                <div key={x.id} className={s.line} data-state={state}>
                                  <EffectDetails
                                    jumping={!!slotJump}
                                    inset={inset}
                                    hint={hint(x, conditions, files)}
                                  >
                                    <summary id={slotJump?.rowId === x.id ? "breakdown-target" : undefined}>
                                      <span
                                        className={s.source}
                                        data-trait={x.source.startsWith("trait/") || undefined}
                                        data-encounter={art.monochrome || undefined}
                                      >
                                        <Thumb src={art.icon} />
                                        <span>
                                          {sourceName(x)}
                                          <small className={s.sourceMeta}>
                                            {equippedOn(x) && (
                                              <span className={s.onWeapon}>{equippedOn(x)}</span>
                                            )}
                                            {files.length ? (
                                              <>
                                                <code>{buffFileLabel(files[0])}</code>
                                                {files.length > 1 && (
                                                  <span className={s.moreFiles}>
                                                    +{files.length - 1}
                                                  </span>
                                                )}
                                                <span className={s.fileCount}>
                                                  <svg
                                                    width="12"
                                                    height="14"
                                                    viewBox="0 0 16 18"
                                                    fill="none"
                                                    stroke="currentColor"
                                                    strokeLinejoin="round"
                                                    strokeWidth="1.4"
                                                  >
                                                    <title>
                                                      {MULTYPE_COPY[locale].aiSourceFiles}
                                                    </title>
                                                    <path d="M2 1h7l5 5v11H2zM9 1v5h5M5 10h6M5 13h4" />
                                                  </svg>
                                                  {files.length}
                                                </span>
                                              </>
                                            ) : (
                                              <span>{origin(x)}</span>
                                            )}
                                          </small>
                                        </span>
                                      </span>
                                      <b>
                                        <span>{bonus(x)}</span>{" "}
                                        {r.stat !== "unknown" && stats[r.stat]}
                                        {!untypedStats.includes(r.stat) && (
                                          <small>{elementScope(r.elements)}</small>
                                        )}
                                      </b>
                                      <span
                                        className={s.gain}
                                        data-neutral={
                                          !gain || gain.factor === 1
                                        }
                                      >
                                        <small>{gainLabel}</small>
                                        {gain ? impactText(gain.factor) : "—"}
                                      </span>
                                      <span className={s.effect + " " + s.ownerNames}>
                                        {ownerNames(x)}
                                      </span>
                                      <span className={s.state}>
                                        {switchTo && currentPlayer ? (
                                          <button
                                            type="button"
                                            className={s.switchWeapon}
                                            title={localized(switchTo.weapon, locale)}
                                            onClick={(event) => {
                                              event.preventDefault();
                                              holdWeapon(currentPlayer, host);
                                            }}
                                          >
                                            <Thumb src={switchTo.icon} />
                                            {states.position}
                                          </button>
                                        ) : (
                                          states[state]
                                        )}
                                        {conditions && (
                                          <small className={s.requirement}>{conditions}</small>
                                        )}
                                      </span>
                                    </summary>
                                    <div className={s.detail}>
                                      <div className={s.description}>
                                        {description(x) && (
                                          <GameRichText
                                            text={description(x)}
                                            rank={
                                              x.source.startsWith("matrix/") ? x.level : undefined
                                            }
                                          />
                                        )}
                                        {capComparison(x)}
                                        {explanation && !description(x).includes(explanation) && (
                                          <p>{explanation}</p>
                                        )}
                                        {r.perOwner && (
                                          <p className={s.conditions}>{perOwnerText}</p>
                                        )}
                                        {r.hpScale && (
                                          <label className={s.baseInput}>
                                            <span>
                                              {t("Max HP", "Макс. HP")} · {person(x.owner.id)}
                                            </span>
                                            <input
                                              type="text"
                                              inputMode="numeric"
                                              value={x.owner.maxHp ?? ""}
                                              placeholder={t("At cap", "Максимум")}
                                              onChange={(e) => {
                                                const raw = e.target.value.replace(/\s/g, "");
                                                if (!/^\d{0,9}$/.test(raw)) return;
                                                const p = players.find((p) => p.id === x.owner.id);
                                                if (p)
                                                  edit(p, (draft) => {
                                                    draft.maxHp = raw ? Number(raw) : undefined;
                                                  });
                                              }}
                                            />
                                            <span>
                                              ÷ {r.hpScale.perPercent.toLocaleString(locale)} →{" "}
                                              <b>{bonus(x)}</b>
                                            </span>
                                          </label>
                                        )}
                                        {r.flatCap && (
                                          <p className={s.conditions}>
                                            {r.flatSource === "enemy"
                                              ? t("Enemy ATK", "ATK противника")
                                              : person(x.owner.id)}{" "}
                                            · {((r.flatCap * 100) / r.pct).toLocaleString(locale)}{" "}
                                            ATK × {pct(r.pct)} → +{r.flatCap.toLocaleString(locale)}{" "}
                                            ({t("At cap", "Максимум")})
                                          </p>
                                        )}
                                        {r.stat === "hitIgnore" && (
                                          <p>
                                            {pct(r.pct)} →{" "}
                                            {pct(Math.min(db.caps.personalIgnorePerElement, r.pct))}{" "}
                                            · {stats.hitIgnore}
                                          </p>
                                        )}
                                        {r.reaction && !r.reaction.wound && (
                                          <p>
                                            {players.length > 1 && (
                                              <>
                                                {pct(r.pct - r.reaction.teamBonus)} +{" "}
                                                {pct(r.reaction.teamBonus)} = {pct(r.pct)} ·{" "}
                                              </>
                                            )}
                                            {t(
                                              "Weapons of the same pair refresh one effect, regardless of order.",
                                              "Оружия одной пары обновляют один эффект независимо от порядка стихий.",
                                            )}
                                          </p>
                                        )}
                                        {(r.stat === "unknown" || r.conflict) && !r.reviewNote && (
                                          <p>
                                            {t(
                                              "Excluded from the calculation. The effect or its stacking rule is not verified.",
                                              "Эффект или правило сложения не проверены. В итог не входит.",
                                            )}
                                          </p>
                                        )}
                                        {r.crystals && x.count > 0 && (
                                          <p>
                                            {pct(r.pct)} × ⌈({x.count} + {r.crystals.offset}) /{" "}
                                            {r.crystals.divisor}⌉ = {pct(x.amount)}
                                          </p>
                                        )}
                                        {x.copies?.map((c) => (
                                          <p key={c.id}>
                                            {person(c.owner.id)} · R{c.level} · {states[c.state]}
                                          </p>
                                        ))}
                                        {!r.simultaneous && !r.crystals && x.limit > 1 && (
                                          <p>
                                            {pct(r.pct)} × {x.count} = {pct(x.amount)}
                                          </p>
                                        )}
                                        {reviewNote(r) && (
                                          <div className={s.tipNote}>{reviewNote(r)}</div>
                                        )}
                                      </div>
                                      {fileList(files, r.links, true)}
                                      {stackingDetails(x)}
                                    </div>
                                  </EffectDetails>
                                  {switchable && (
                                    <div className={s.toggle}>
                                      {x.limit > 1 || r.simultaneous ? (
                                        <select
                                          aria-label={
                                            sourceName(x) +
                                            " · " +
                                            ownersOf(x) +
                                            " · " +
                                            stats[r.stat] +
                                            (r.crystals ? " · " + t("Crystals", "Кристаллы") : "")
                                          }
                                          value={x.count}
                                          onChange={(e) => selectLine(x, +e.target.value)}
                                        >
                                          {Array.from({ length: x.limit + 1 }, (_, n) => (
                                            <option
                                              key={n}
                                              value={n}
                                              data-amount={
                                                r.flatCap
                                                  ? (n * r.flatCap).toLocaleString(locale)
                                                  : r.pct &&
                                                      r.stat !== "unknown" &&
                                                      !r.composition?.perWeapon
                                                    ? pct(
                                                        n === 0
                                                          ? 0
                                                          : (r.stackTotals?.[n - 1] ??
                                                              r.pct *
                                                                (r.crystals
                                                                  ? Math.ceil(
                                                                      (n + r.crystals.offset) /
                                                                        r.crystals.divisor,
                                                                    )
                                                                  : n)),
                                                      )
                                                    : undefined
                                              }
                                            >
                                              {n}
                                              {r.crystals ? "" : "×"}
                                            </option>
                                          ))}
                                        </select>
                                      ) : (
                                        <input
                                          type="checkbox"
                                          aria-label={
                                            sourceName(x) +
                                            " · " +
                                            effectScope(x) +
                                            " · " +
                                            person(x.owner.id)
                                          }
                                          checked={x.count > 0 && !(r.optionalPerRank && state === "replaced")}
                                          disabled={r.optionalPerRank && state === "replaced" && active.some(other =>
                                            other.rule.group === r.group && other.level === x.level)}
                                          onChange={(e) => selectLine(x, +e.target.checked)}
                                        />
                                      )}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </Fragment>
                        ));
                        if (!name) return <Fragment key={key}>{body}</Fragment>;
                        return (
                          <EffectGroup key={key} name={groupId} heading={<>
                            <span>
                              {name}
                              <small className={s.filterCount}>{members.length}</small>
                            </span>
                            {contribution && (
                              <span><b>{impactText(contribution.factor)}</b></span>
                            )}
                            {view === "type" && <span>{typeGain(members)}</span>}
                            {fullView && part && part.groups.length > 0 && (
                              <span>
                                {part.groups.length > 1
                                  ? product(part.groups.map((g) => g.factor))
                                  : groupFormula(part.groups[0])}
                                <span aria-hidden="true"> → </span>
                                <b>×{+part.factor.toFixed(5)}</b>
                              </span>
                            )}
                          </>}>
                            {body}
                          </EffectGroup>
                        );
                      })}
                  </EffectGroup>
                </div>
              );
            })}
            </PanelState>
          </section>
        </div>
        <PanelState>
        <aside className={s.result} id="result">
          <div className={s.head}>
            <h2>{t("Result", "Результат")}</h2>
            <select
              aria-label={t("Calculate for", "Рассчитать для")}
              value={target}
              onChange={(e) => selectPlayer(e.target.value)}
            >
              {players.map((x) => (
                <option key={x.id} value={x.id}>
                  {person(x.id)}
                </option>
              ))}
            </select>
          </div>
          {missingStats}
          {activeSource && currentPlayer && (
            <div className={s.heldRow} role="group" aria-label={heldLabel}>
              <span>{heldLabel}</span>
              {currentPlayer.weapons.map(({ id }, index) => {
                const entry = cat.weapons.find((w) => w.id === id);
                if (!entry) return null;
                const name = localized(entry.weapon, locale);
                return (
                  <button
                    key={index}
                    type="button"
                    aria-pressed={activeSource.owner.activeSlot === index}
                    aria-label={name}
                    data-tip={name}
                    onClick={() => holdWeapon(currentPlayer, index)}
                  >
                    <Thumb src={entry.icon} />
                  </button>
                );
              })}
            </div>
          )}
          {hasHitBonuses && (
            <div
              className={s.viewModes + " " + s.hitModes}
              role="group"
              aria-label={t("Hit type", "Тип удара")}
            >
              {(["general", "skill", "discharge"] as const).map((kind) => (
                <button
                  key={kind}
                  type="button"
                  aria-pressed={hitType === kind}
                  onClick={() => setHit(kind)}
                >
                  {hitLabels[kind]}
                </button>
              ))}
            </div>
          )}
          <div className={s.enemyFields}>
            {resistances.map(field => {
              const { id, title, icon, value, preset, options } = field;
              return (
                <div key={id} className={s.enemy}>
                  <label htmlFor={id}>{icon}{title} · %</label>
                  <div>
                    {resistanceInput(field)}
                    {options.map((d) => (
                      <button
                        key={d.id}
                        aria-pressed={preset === d.id}
                        onClick={() => selectEncounter(d.id)}
                      >
                        {d.name} · {pct(d.res)}
                      </button>
                    ))}
                  </div>
                  {value === null && <small className={s.invalid}>{t("Enter a number", "Введите число")}</small>}
                  {id === "res-percent" && capNote && <small id="res-cap">{capNote}</small>}
                </div>
              );
            })}
          </div>
          {chooseWound && (
            <label className={s.enemyCondition}>
              <input
                type="checkbox"
                checked={!!squad.grievous}
                onChange={(e) => change({ grievous: e.target.checked })}
              />
              {grievousLabel}
            </label>
          )}
          <div className={s.readout}>
            <div className={s.damageTotal}>
              <div>
                <select
                  aria-label={t("Element", "Стихия")}
                  value={element}
                  onChange={(e) => selectPlayer(target, e.target.value)}
                  style={{ backgroundImage: cat.elementIcons[element]?.icon && `url("${cat.elementIcons[element].icon}")` }}
                >
                  {Object.entries(cat.elementIcons).map(([key, icon]) => (
                    <option key={key} value={key} style={{ backgroundImage: icon.icon && `url("${icon.icon}")` }}>
                      {elNames[key] ?? key}
                    </option>
                  ))}
                </select>
                <small>{t("Buffs and RES reductions", "Бафы и срезы сопротивлений")}</small>
              </div>
              <strong aria-live="polite" aria-atomic="true">
                {validTarget ? <><span>×</span>{result.multiplier.toFixed(3)}</> : "—"}
              </strong>
            </div>
            {validTarget && (
              <div className={s.partyFactors}>
                {partyFactor("solo")}
                {partyFactor("allies")}
              </div>
            )}
          </div>
          <div className={s.factorTools}>
            <span>
              {t("Effects counted", "Учтено эффектов")} · {onCount}
            </span>
            <FactorToggle sectionKeys={sectionKeys} factorKeys={factorKeys} inset={inset} />
          </div>
          <div id="damage-factors" className={s.factors}>
            {damageStats.map((stat) => {
              const parts = result.breakdown[stat];
              const equation = damageEquation(stat);
              return disclosure(
                stat,
                <>
                  <span>{stats[stat]}</span>
                  <b>{mult(result.damage[stat])}</b>
                </>,
                <>
                  {parts.map(({ family, groups, factor }) => {
                    const key = stat + "-" + family;
                    const value = (
                      <>
                        <span>{familyLabels[family]}</span>
                        <b>{delta((factor - 1) * 100)}</b>
                      </>
                    );
                    if (!groups.length) return <div key={key} className={s.factorPart}>{value}</div>;
                    return disclosure(
                      key,
                      value,
                      <>
                        {groups.map((g) => (
                          <div key={g.key} className={s.sources}>
                            {g.lines.map(line => sourceLine(line, delta(line.amount)))}
                            {g.key === "elemental/build" ? (
                              <code>{groupFormula(g)} → {mult(g.factor)}</code>
                            ) : g.lines.length > 1 && (
                              <code>{sumPercentages(g.lines)} = {pct(g.sum)}</code>
                            )}
                          </div>
                        ))}
                        {groups.length > 1 && (
                          <div className={s.equation}>
                            {product(groups.map(g => g.factor))} ≈ {+factor.toFixed(3)}
                          </div>
                        )}
                      </>,
                      true,
                    );
                  })}
                  {equation && <div className={s.equation}>{equation}</div>}
                </>,
              );
            })}
            {disclosure(
              "reference",
              <>
                <span>{fighterLabel}</span>
                <b>{critResistance === null ? "—" : mult(projection.attackFactor * projection.critFactor)}</b>
              </>,
              fighterBreakdown(),
            )}
            {disclosure(
              "res",
              <>
                <span>{t("Damage gain from RES", "Прирост урона от снижения RES")}</span>
                <b>{resistance === null ? "—" : mult(result.impact.factor)}</b>
              </>,
              <div className={s.reference}>
                {(["ignore", "shred"] as const).map((key) => {
                  const cap = key === "ignore" ? db.caps.personalIgnorePerElement : db.caps.enemyResistanceReduction;
                  const over = key === "ignore" ? result.excessIgnore : result.excessShred;
                  const lines = active.filter(row => row.rule.stat === key);
                  if (key === "shred") {
                    const order = new Map([...result.shredShares.keys()].map((id, index) => [id, index]));
                    lines.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
                  }
                  const heading = <><span>{stats[key]}</span><b>{pct(result[key] + over)} / {pct(cap)}</b></>;
                  return lines.length ? disclosure(key, heading,
                    <div className={s.sources}>
                      {lines.map(row => {
                        const applied = result.shredShares.get(row.id);
                        return sourceLine(row, applied !== undefined && applied < row.amount
                          ? delta(row.amount) + " → " + delta(applied) : delta(row.amount));
                      })}
                      <div className={s.sum}><span>{t("Total", "Итого")}</span><b>{pct(result[key])}</b></div>
                      {over > 0 && <code>{t("Over cap", "Сверх лимита")} {delta(over)}</code>}
                    </div>, true,
                  ) : <div key={key} className={s.factorPart}>{heading}</div>;
                })}
                {resistance !== null && (
                  <div className={s.sources + " " + s.resSteps}>
                    {([
                      [t("Ignore alone", "Только игнор"), resistance, afterIgnore.effective, afterIgnore.factor],
                      [t("Shred after ignore", "Срез после игнора"), afterIgnore.effective, result.impact.effective, result.impact.factor / afterIgnore.factor],
                      [t("Combined", "Вместе"), resistance, result.impact.effective, result.impact.factor],
                    ] as const).map(([label, start, end, factor], index) => (
                      <div key={label} className={index === 2 ? s.sum : undefined}>
                        <span>{label}<small>{pct(start)} → {pct(end)}</small></span>
                        <b>{mult(factor)}<small>{delta((factor - 1) * 100)}</small></b>
                      </div>
                    ))}
                    <code>
                      (100 − {fmt(result.impact.effective)}) / (100 − {fmt(resistance)}) ≈{" "}
                      {mult(result.impact.factor)}
                    </code>
                  </div>
                )}
              </div>,
            )}
          </div>
          <button type="button" ref={tableButton} className={s.openTable} aria-haspopup="dialog" onClick={() => setTableOpen(true)}>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
              <rect x="3" y="4" width="18" height="16" rx="2" />
              <path d="M3 9h18M9 9v11m6-11v11" />
            </svg>
            {tableTitle}
          </button>
          {statSummary()}
        </aside>
        </PanelState>
      </div>
      {tableOpen && (
        <MultiplierTable
          title={tableTitle}
          target={person(target)}
          element={element}
          elementName={elNames[element]}
          rows={result.rows}
          inset={inset}
          onClose={closeTable}
          filters={filters}
          formatSum={(stat, value) => {
            if (stat === "flatAtk" || stat === "postAtk") return value.toLocaleString(locale, {signDisplay: "exceptZero"});
            if (value && ["enemyAtk", "shred", "critShred"].includes(stat)) return delta(-value);
            return delta(value);
          }}
          cell={row => {
            const [kind, id] = row.source.split("/");
            const weapon = kind === "matrix" ? matrixOwner(cat, id) : cat.weapons.find(w => w.id === id);
            return {
              name: sourceName(row, kind === "matrix" && weapon ? localized(weapon.name, locale) : undefined),
              icon: effectArt(row).icon,
              weaponId: weapon?.id,
              weaponName: weapon && localized(weapon.weapon, locale),
              description: description(row),
              owner: ownersOf(row),
              amount: bonus(row),
              state: states[row.state],
              effect: stats[row.rule.stat],
              search: [
                equippedOn(row), effectScope(row), row.rule.key,
                weapon?.name.en, weapon?.name.ru, weapon?.weapon.en, weapon?.weapon.ru,
                weapon && localized(weapon.name, locale), weapon && localized(weapon.weapon, locale),
              ],
            };
          }}
          details={row => (
            <div className={s.tipBody}>
              <div className={s.ownerNames}>{ownerNames(row)}</div>
              {equippedOn(row) && <div>{t("Weapon", "Оружие")} · {equippedOn(row)}</div>}
              {capComparison(row)}
              {slotComparison(row)}
              {effectNotes(row, requirement(row, true))}
            </div>
          )}
        />
      )}
      <CompTooltip suppressed={false} />
    </main>
  );
}
