import { readFileSync } from "node:fs";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, waitFor, within } from "@testing-library/react";
import { ToastProvider } from "@tof-hub/ui";
import { MultiplierPage } from "./page";
import { player } from "./model";
import { saveBoard } from "./saved-squad";
import { PRESET_FROST_4P } from "../comp/presets";
import { serializeSquadState } from "../comp/codecs";

vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ locale: "ru" }) }));
// JSDOM can toggle native details but does not implement Web Animations.
vi.mock("../info-sections/common/use-animated-details", () => ({ useAnimatedDetails: () => {} }));
beforeAll(() => {
  if ("animate" in HTMLElement.prototype) return;
  Object.defineProperty(HTMLElement.prototype, "animate", {
    configurable: true,
    value: () => ({ cancel() {}, onfinish: null }),
  });
  return () => { Reflect.deleteProperty(HTMLElement.prototype, "animate"); };
});
vi.mock("@/components/site-shell/use-site-header-inset", () => ({ useSiteHeaderInset: () => 0 }));
vi.mock("@/lib/game-data-client", () => ({
  useGameData: (name: string) => ({ data: catalog[name] }),
}));

const catalog = Object.fromEntries(
  ["build-page", "multiplier"].map((name) => [
    name,
    JSON.parse(
      readFileSync(new URL("../../../public/game-data/" + name + ".json", import.meta.url), "utf8"),
    ),
  ]),
);
afterEach(() => {
  cleanup();
  localStorage.clear();
});

it("restores the team, effects and target settings after reopening, without persisting disclosure state", () => {
  const open = () => render(<ToastProvider><MultiplierPage /></ToastProvider>);
  const board = open();
  const panel = within(board.container.querySelector<HTMLElement>("#result")!);
  fireEvent.change(panel.getByLabelText("Сопротивление цели %"), {target: {value: "71.5"}});
  fireEvent.click(within(board.container.querySelector("header")!).getByText("По оружию"));
  fireEvent.click(panel.getByRole("button", {name: "Раскрыть разделы"}));
  const checkbox = board.container.querySelector<HTMLInputElement>('#breakdown input[type="checkbox"]:checked')!;
  const effect = checkbox.getAttribute("aria-label")!;
  fireEvent.click(checkbox);
  board.unmount();
  const restored = open();
  expect((restored.getByLabelText("Сопротивление цели %") as HTMLInputElement).value).toBe("71.5");
  expect(restored.getAllByRole("button", { name: "По оружию", pressed: true })).toHaveLength(2);
  expect((restored.getAllByLabelText(effect)[0] as HTMLInputElement).checked).toBe(false);
  expect(restored.getByLabelText("Раскрыть разделы")).toBeTruthy();
});

it("shows every inactive source, including replaced copies, across breakdown views", () => {
  const { container } = render(<ToastProvider><MultiplierPage /></ToastProvider>);
  const breakdown = container.querySelector<HTMLElement>("#breakdown")!;
  const chip = (name: string) => within(breakdown).getByRole("button", { name: new RegExp("^" + name + "\\s*\\d+$") });
  const count = (name: string) => Number(chip(name).textContent?.match(/\d+$/)?.[0]);
  const inactive = count("Все") - count("Активен");
  expect(count("Неактивные")).toBe(inactive);
  fireEvent.click(chip("Неактивные"));
  const check = () => {
    const states = Array.from(breakdown.querySelectorAll<HTMLElement>("[data-state]"), el => el.dataset.state);
    expect(states).toHaveLength(inactive);
    expect(states).not.toContain("active");
    expect(states).toContain("replaced");
  };
  check();
  fireEvent.click(within(within(breakdown).getByRole("group", {name: "Разбор эффектов"})).getByText("По слотам"));
  check();
});

it("opens all team multipliers independently of the breakdown filter and marks inactive copies", async () => {
  const board = render(<ToastProvider><MultiplierPage /></ToastProvider>);
  const list = within(board.container.querySelector<HTMLElement>("#breakdown")!);
  const all = Number(list.getByRole("button", { name: /^Все\s*\d+$/ }).textContent?.match(/\d+$/)?.[0]);
  const inactive = list.getByRole("button", { name: /^Неактивные\s*\d+$/ });
  const count = Number(inactive.textContent?.match(/\d+$/)?.[0]);
  fireEvent.click(inactive);
  const result = within(board.container.querySelector<HTMLElement>("#result")!);
  const name = "Таблица множителей";
  fireEvent.click(result.getByRole("button", { name }));
  const dialog = within(await board.findByRole("dialog", { name }, { timeout: 10000 }));
  const table = () => dialog.getByRole("region", { name });
  const cards = () => table().querySelectorAll("button");
  expect(cards()).toHaveLength(all);
  expect(table().querySelectorAll("[data-inactive]")).toHaveLength(count);
  const totals = () => Array.from(table().querySelectorAll("[data-empty] strong"), el => el.textContent);
  expect(totals().some(value => value?.includes("+"))).toBe(true);
  fireEvent.click(dialog.getByRole("button", { name: /^Неактивные/ }));
  expect(cards()).toHaveLength(count);
  expect(table().textContent).toContain("Заменён");
  expect(totals().length).toBeGreaterThan(0);
  expect(totals().every(value => value === "Σ 0%" || value === "Σ 0")).toBe(true);
  const first = cards()[0];
  fireEvent.click(first);
  const detail = board.getAllByRole("dialog").find(el => el.getAttribute("aria-label") !== name)!;
  expect(detail.textContent).toContain(first.querySelector("strong")!.textContent);
  fireEvent.keyDown(window, { key: "Escape" });
  expect(detail.isConnected).toBe(false);
  expect(cards()).toHaveLength(count);
});

it("keeps focus between debounced searches in the weapon picker", () => {
  const { container } = render(<ToastProvider><MultiplierPage /></ToastProvider>);
  const trigger = container.querySelector<HTMLButtonElement>(
    '[data-target=true] button[aria-label^="Оружие 2"]',
  )!;
  trigger.focus();
  fireEvent.click(trigger);
  const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!;
  const search = dialog.querySelector<HTMLInputElement>('input[name="catalog-search"]')!;
  search.focus();
  vi.useFakeTimers();
  try {
    for (const value of ["s", "shiro"]) {
      const before = dialog.querySelectorAll(".tool-picker-card").length;
      fireEvent.change(search, { target: { value } });
      act(() => { vi.advanceTimersByTime(100); });
      expect(dialog.querySelectorAll(".tool-picker-card").length).toBeLessThan(before);
      expect(document.activeElement).toBe(search);
    }
  } finally {
    vi.useRealTimers();
  }
  fireEvent.click(dialog.querySelector(".tool-picker-card")!);
  expect(dialog.isConnected).toBe(false);
  const rank = container.querySelector<HTMLSelectElement>('[data-target=true] select[aria-label="Чакра морей"]');
  expect(rank?.value).toBe("6");
  trigger.focus();
  fireEvent.click(trigger);
  const reopened = document.querySelector<HTMLInputElement>('[role="dialog"] input[name="catalog-search"]')!;
  expect(reopened.value).toBe("");
  reopened.focus();
  fireEvent.keyDown(reopened, { key: "Escape" });
  expect(document.activeElement === trigger).toBe(true);
});

it("jumps to the selected slot and keeps a manual bonus gated by the held weapon", async () => {
  const { container } = render(
    <ToastProvider>
      <MultiplierPage />
    </ToastProvider>,
  );
  const breakdown = container.querySelector<HTMLElement>("#breakdown")!;
  const search = breakdown.querySelector("input[placeholder]")!;
  fireEvent.change(search, { target: { value: "No matches here" } });
  await waitFor(() => expect(breakdown.querySelectorAll("summary")).toHaveLength(0));
  const impact = container.querySelector<HTMLButtonElement>(
    '[data-target=true] button[aria-label*="% · "][aria-label*="Оружие · 2"]',
  )!;
  fireEvent.click(impact);
  const header = document.activeElement as HTMLButtonElement;
  expect(header.closest("h3")?.textContent).toContain("Оружие 2");
  expect(header.getAttribute("aria-expanded")).toBe("true");
  fireEvent.click(header);
  fireEvent.click(impact);
  expect(header.getAttribute("aria-expanded")).toBe("true");
  const section = document.getElementById(header.getAttribute("aria-controls")!)!;
  const attack = catalog["build-page"].roleResonances.items.find(
    (item: { id: string }) => item.id === "dps",
  );
  expect(section.querySelector("summary img[alt]:not([alt=''])")?.getAttribute("src")).toBe(
    attack.icon,
  );
  const line = section.querySelector<HTMLElement>('[data-state="position"]')!;
  const toggle = line.querySelector<HTMLInputElement>("input[type=checkbox]")!;
  expect(toggle.checked).toBe(false);
  fireEvent.click(toggle);
  expect(line.dataset.state).toBe("position");
  fireEvent.click(within(line).getByRole("button", { name: "Смените оружие" }));
  expect(line.dataset.state).toBe("active");
  fireEvent.click(toggle);
  expect(line.dataset.state).toBe("off");
}, 30000);

it("finds the ally trait by its team file and keeps owner and search across views", async () => {
  const { container } = render(
    <ToastProvider>
      <MultiplierPage />
    </ToastProvider>,
  );
  const target = container.querySelector<HTMLInputElement>("[data-target=true] input")!;
  fireEvent.change(target, { target: { value: "Frost DD" } });
  const table = container.querySelector<HTMLElement>("#breakdown")!;
  const rowsBySource = () =>
    Array.from(table.querySelectorAll("summary"), (x) => x.firstElementChild?.textContent).sort();
  const original = rowsBySource();
  const total = container.querySelector("#result")!.textContent;
  fireEvent.click(within(table).getByRole("button", { name: "По типу" }));
  const traits = table.querySelector("#rows-type-ModuleExtraType_Pet")!;
  expect(table.querySelector("h3")?.textContent).toContain("Трейты");
  // The four final damage bonuses add to 40%, then multiply by 1.22.
  expect(table.querySelector("h3 b")?.textContent).toBe("+70.8%");
  expect(traits.firstElementChild?.firstElementChild?.textContent).toContain("+40%");
  expect(traits.textContent).toMatch(/Финальный урон.*Стихийный урон/s);
  expect(traits.textContent).not.toContain("Активные эффекты");
  const finalTraits = traits.querySelector("button[aria-controls]")!;
  const traitRows = document.getElementById(finalTraits.getAttribute("aria-controls")!)!;
  fireEvent.click(finalTraits);
  expect(finalTraits.getAttribute("aria-expanded")).toBe("false");
  expect(traitRows.hasAttribute("inert")).toBe(true);
  expect(traits.querySelectorAll('[inert] summary')).toHaveLength(4);
  expect(table.querySelector("h3 b")?.textContent).toBe("+70.8%");
  fireEvent.click(finalTraits);
  expect(rowsBySource()).toEqual(original);
  expect(container.querySelector("#result")!.textContent).toBe(total);
  fireEvent.click(within(table).getByRole("button", { name: "По категориям" }));
  const file = "Buff_Blevi_Level2_ExTeammateDmgUp.json";
  fireEvent.change(table.querySelector("input[placeholder]")!, { target: { value: file } });
  await waitFor(() => expect(table.querySelectorAll("details").length).toBe(1));
  const rows = table.querySelectorAll("details");
  const summary = rows[0].querySelector("summary")!;
  expect(summary.textContent).not.toContain("Frost DD");
  expect(summary.textContent).toContain("Player 4");
  const brevey = catalog["build-page"].weapons.find((w: { id: string }) => w.id === "brevey");
  expect(summary.querySelector("img")?.getAttribute("src")).toBe(brevey.traitIcon);
  fireEvent.click(summary);
  expect(within(rows[0]).queryByRole("button", { name: "Multype" })).toBeNull();
  expect(within(rows[0]).getByText(/ModuleExtraType_Pet/).closest("[hidden]")).toBeNull();
  expect(within(rows[0]).getByText(file.slice(0, -5), { selector: "button span" })).toBeTruthy();
  expect(rows[0].textContent).not.toContain("Buff_Blevi_Level2_ExDmgUp.json");
  const counts = () =>
    Array.from(table.querySelectorAll("button[aria-pressed]"), b => b.textContent)
      .filter(text => /\d+$/.test(text ?? ""));
  const before = counts();
  expect(before.length).toBeGreaterThan(1);
  fireEvent.click(within(table).getByRole("button", { name: "По типу" }));
  expect(counts()).toEqual(before);
  expect(
    table.querySelector("#rows-type-ModuleExtraType_Pet")?.querySelectorAll("details"),
  ).toHaveLength(1);
  expect(table.querySelector("h3 b")?.textContent).toBe("+4.5%");
  const views = within(table).getByRole("group", {name: "Разбор эффектов"});
  fireEvent.click(within(views).getByRole("button", { name: "По слотам" }));
  expect(counts()).toEqual(before);
  expect(table.querySelectorAll("details")).toHaveLength(1);
  expect(table.querySelector("h3")?.textContent).toContain("Player 4");
  expect(table.querySelector("h3")?.textContent).toContain("Трейт");
  const search = table.querySelector("input[placeholder]")!;
  fireEvent.change(search, { target: { value: "Chrono" } });
  await waitFor(() => expect(table.querySelector("h3")?.textContent).toContain("Хроно Сердце"));
  const slot = table.querySelector("h3 button")!.getAttribute("aria-controls")!;
  expect(document.getElementById(slot)?.querySelectorAll("details")).toHaveLength(5);
  expect(document.getElementById(slot)?.textContent).not.toContain("Buff_ThunderIce_Damage_Lv0_Main");
  fireEvent.change(search, { target: { value: "" } });
  await waitFor(() => expect(Array.from(table.querySelectorAll("h3")).at(-1)?.id).toBe("effects-reactions"));
  expect(table.querySelector("#rows-reactions summary")?.textContent).toContain("Buff_ThunderIce_Damage_Lv0_Main");
  fireEvent.click(within(table).getByRole("button", { name: "По категориям" }));
  fireEvent.click(within(table).getByRole("button", { name: /Не выполнено/ }));
  await waitFor(() => expect(table.querySelectorAll("details")).toHaveLength(3));
  expect(rowsBySource().join(" ")).toContain("Buff_CubeFire_SSR_Level0_Treat_Friend");
  expect(rowsBySource().join(" ")).toContain("Buff_Lana_SSR_Level6_Always");
  expect(rowsBySource().join(" ")).toContain("Buff_Gefion_Thu_Resonance");
  expect(table.querySelectorAll("h3 b")).toHaveLength(0);
}, 30000);

it("jumps from linked equipment to the same breakdown and updates it after toggling a bonus", () => {
  const { container } = render(
    <ToastProvider>
      <MultiplierPage />
    </ToastProvider>,
  );
  const modes = within(container.querySelector("header")!);
  const breakdown = within(container.querySelector<HTMLElement>("#breakdown")!);
  const controls = within(breakdown.getByRole("group", { name: "Показать прирост урона (%)" }));
  expect(controls.getByText("%")).toBeTruthy();
  fireEvent.click(controls.getByRole("button", { name: "По условию" }));
  expect(modes.getByRole("button", { name: "По условию", pressed: true })).toBeTruthy();
  expect(breakdown.getByRole("button", { name: "По категориям", pressed: true })).toBeTruthy();
  const pick = (name: string) => fireEvent.click(modes.getByRole("button", { name }));
  const weapon = () =>
    container.querySelector<HTMLButtonElement>('button[aria-label*="% · "][aria-label*="Бреви"]')!;
  pick("По оружию");
  const total = weapon().textContent;
  const trait = container.querySelector<HTMLButtonElement>(
    'button[data-linked][aria-label*="Трейт"][aria-label*="Бреви"]',
  )!;
  fireEvent.click(trait);
  const heading = document.activeElement as HTMLButtonElement;
  expect(heading.textContent).toContain(total);
  const body = document.getElementById(heading.getAttribute("aria-controls")!)!;
  expect(body.querySelectorAll("summary")).toHaveLength(3);
  fireEvent.click(body.querySelectorAll("input[type=checkbox]")[2]);
  expect(weapon().textContent).not.toBe(total);
  expect(heading.textContent).toContain(weapon().textContent);
  expect(controls.getByRole("button", { name: "По оружию", pressed: true })).toBeTruthy();
  fireEvent.click(controls.getByRole("button", { name: "По слотам" }));
  expect(modes.getByRole("button", { name: "По слотам", pressed: true })).toBeTruthy();
  expect(container.querySelector("button[data-linked]")).toBeNull();
});

it("uses the imported combat profile for the selected element and falls back when missing", () => {
  const me = player("me", "DD");
  me.build = { element: "Frost", partialCrit: true, profiles: { Frost: [{
    flatAttack: 40000, universalAttack: null, attackPercent: .5, postPercentAttack: 300,
    critChance: .75, critDamageBonus: .73, ownDamage: .20, buildDamage: .25,
  }] } };
  saveBoard({
    squad: { players: [me], target: me.id, element: "Frost", settings: {}, enemy: "", custom: "0", critEnemy: "", customCrit: "30" },
    view: "category", impactMode: "slot", hit: "general",
  });
  const {container} = render(<ToastProvider><MultiplierPage /></ToastProvider>);
  const result = within(container.querySelector<HTMLElement>("#result")!);
  const summary = result.getByRole("region", {name: /Статы игрока/});
  expect(summary.textContent).toContain("Билд + Рейтинг");
  expect(summary.textContent).toMatch(/60\s300/);
  expect(summary.textContent).toContain("Шанс крита по цели45%");
  expect(summary.textContent).toContain("Критический урон73%");
  const hits = result.getByRole("region", {name: /Средний удар по цели/});
  expect(hits.textContent).toMatch(/Урон из Build · [^%]+20%/);
  expect(hits.textContent).toContain("С наследованием25%");
  const playerToggle = within(summary).getByRole("button", {name: /Статы игрока/});
  const summaryToggle = result.getByRole("button", {name: "Сводка характеристик"});
  fireEvent.click(playerToggle);
  fireEvent.click(summaryToggle);
  expect(summaryToggle.getAttribute("aria-expanded")).toBe("false");
  fireEvent.click(summaryToggle);
  expect(playerToggle.getAttribute("aria-expanded")).toBe("false");
  expect(within(hits).getByRole("button", {name: /Средний удар/}).getAttribute("aria-expanded")).toBe("true");
  expect(hits.textContent).not.toContain("Срезы RES и критрезиста союзниками");
  const factors = hits.querySelector("details")!;
  expect(factors.querySelector("summary b")?.textContent).toBe("×1.661");
  expect(factors.textContent).toContain("Крит · 1 + 45% × 73%×1.329");
  expect(factors.textContent).toContain("Урон из Build×1.250");
  expect(hits.textContent).toMatch(/Соло · ×1100\s136/);
  expect(hits.textContent).toContain("Вклад команды×1.000");
  fireEvent.change(result.getByLabelText("Сопротивление цели %"), {target: {value: "50"}});
  expect(hits.textContent).toMatch(/С командой до RES100\s136/);
  expect(hits.textContent).toMatch(/С командой после RES50\s068/);
  expect(hits.textContent).toContain("Урон по цели / итоговая ATK×0.830");
  expect(hits.textContent).toContain("Вклад команды×1.000");
  fireEvent.change(result.getByLabelText("Стихия"), { target: {value: "Flame"} });
  expect(hits.textContent).toContain("Пропущено");
  fireEvent.change(result.getByLabelText("Сопротивление цели %"), {target: {value: "100"}});
  expect(Array.from(hits.querySelectorAll("dd"), item => item.textContent).slice(-3)).toEqual(["—", "—", "—"]);
  expect(summary.textContent).not.toContain("Билд");
  expect(summary.textContent).toContain("Рейтинг");
  expect(summary.textContent).not.toMatch(/60\s300/);
});

it("keeps the team breakdown above the factors and shows ATK before resistance", () => {
  const { container } = render(
    <ToastProvider>
      <MultiplierPage />
    </ToastProvider>,
  );
  const result = within(container.querySelector<HTMLElement>("#result")!);
  const res = result.getByRole("button", { name: /Прирост урона от снижения RES/ });
  const reference = result.getByRole("button", { name: /ATK и криты/ });
  expect(result.getByText("Срез после игнора").parentElement?.textContent).toContain(
    "73.93% → 69.93%",
  );
  const headers = () => Array.from(container.querySelectorAll("#damage-factors button[aria-expanded]"));
  expect(headers().every(h => h.getAttribute("aria-expanded") === "false")).toBe(true);
  fireEvent.click(result.getByRole("button", { name: "Раскрыть разделы" }));
  expect(res.getAttribute("aria-expanded")).toBe("true");
  for (const stat of ["final", "elemental"]) {
    const block = within(container.querySelector<HTMLElement>("#factor-" + stat)!);
    const empty = block.getByText("Активные эффекты оружия");
    expect(empty.parentElement?.textContent).toContain("0%");
    expect(empty.closest("button")).toBeNull();
  }
  expect(headers().some(h => h.getAttribute("aria-expanded") === "false")).toBe(true);
  fireEvent.click(result.getByRole("button", { name: "Раскрыть всё" }));
  expect(headers().every(h => h.getAttribute("aria-expanded") === "true")).toBe(true);
  fireEvent.click(result.getByRole("button", { name: "Свернуть всё" }));
  expect(result.getByRole("button", { name: "Раскрыть разделы" })).toBeTruthy();
  expect(res.getAttribute("aria-expanded")).toBe("false");
  expect(reference.getAttribute("aria-expanded")).toBe("false");
  fireEvent.click(reference);
  expect(res.getAttribute("aria-expanded")).toBe("false");
  expect(reference.getAttribute("aria-expanded")).toBe("true");
  expect(result.getByText(/ATK · 131.250 →/)).toBeTruthy();
  expect(within(container.querySelector<HTMLElement>("#factor-reference")!).getByText(/Крит · .*% × .*%/)).toBeTruthy();
  const input = result.getByLabelText("Сопротивление цели %");
  const crit = result.getByLabelText("Сопротивление критам %") as HTMLInputElement;
  expect(crit.value).toBe("20");
  const chance = container.querySelector("#factor-critRate")!;
  const enemy = container.querySelector("#factor-critResistance")!;
  expect(chance.textContent).toContain("OoW+60%");
  expect(chance.textContent).toContain("Сопротивление критам−55%");
  expect(chance.textContent).toContain("Итого100%");
  expect(enemy.textContent).toContain("OoW80%");
  expect(enemy.textContent).toContain("Итого55%");
  const playerStats = result.getByRole("region", { name: /Статы игрока/ });
  const enemyStats = result.getByRole("region", { name: /Статы противника/ });
  expect(playerStats.textContent).toContain("Шанс крита по цели100%");
  expect(playerStats.textContent).toContain("Критический урон81%");
  expect(enemyStats.textContent).toContain("69.93%");
  expect(enemyStats.textContent).toContain("55%");
  const oowToggle = () => container.querySelector<HTMLInputElement>('#breakdown input[type=checkbox][aria-label^="OoW ·"]');
  const initial = container.querySelector("#result [aria-live]")!.textContent;
  expect(oowToggle()?.checked).toBe(true);
  fireEvent.click(oowToggle()!);
  expect(oowToggle()?.checked).toBe(false);
  expect(crit.value).toBe("80");
  expect(chance.textContent).not.toContain("OoW");
  expect(enemy.textContent).toContain("Итого55%");
  expect(chance.textContent).toContain("Итого40%");
  expect(playerStats.textContent).toContain("Шанс крита по цели40%");
  expect(enemyStats.textContent).toContain("55%");
  expect(Number(container.querySelector("#result [aria-live]")!.textContent!.slice(1)))
    .toBeLessThan(Number(initial!.slice(1)));
  fireEvent.click(within(crit.parentElement!).getByRole("button", { name: /OoW/ }));
  expect(oowToggle()?.checked).toBe(true);
  expect(crit.value).toBe("20");
  expect(container.querySelector("#result [aria-live]")!.textContent).toBe(initial);
  fireEvent.click(within(crit.parentElement!).getByRole("button", { name: /Рейд/ }));
  expect(oowToggle()).toBeNull();
  expect(crit.value).toBe("80");
  expect((input as HTMLInputElement).value).toBe("85.01");
  fireEvent.change(crit, { target: { value: "101" } });
  expect(crit.getAttribute("aria-invalid")).toBe("true");
  expect(playerStats.textContent).toContain("Шанс крита по цели—");
  expect(enemyStats.textContent).toContain("—");
  fireEvent.change(crit, { target: { value: "0" } });
  expect(enemy.textContent).toContain("Итого0%");
  const solo = result.getByRole("button", {name: /^Соло/});
  fireEvent.click(solo);
  expect(container.querySelectorAll("#factor-solo b")).toHaveLength(6);
  const team = result.getByRole("button", {name: /Вклад команды/});
  expect(team.closest("#damage-factors")).toBeNull();
  expect(reference.compareDocumentPosition(res) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  fireEvent.click(team);
  expect(team.getAttribute("aria-expanded")).toBe("true");
  expect(solo.getAttribute("aria-expanded")).toBe("true");
  expect(container.querySelector("#factor-allies")?.textContent).toContain("÷");
  expect(container.querySelector("#factor-allies")?.textContent).toContain("Без срезов союзников");
  expect(container.querySelector("#factor-allies")?.textContent).toContain("Срезы RES и критрезиста союзниками");
  expect(result.queryByText("Запомнить для сравнения")).toBeNull();
  const atk = container.querySelector("#factor-atk")!;
  expect(atk.querySelector("button")).toBeNull();
  expect(atk.textContent).toContain("Итого+288%");
  expect(atk.textContent).toContain("+138%");
  expect(result.queryByText("Что не учитывается")).toBeNull();
  expect(result.queryByText("Снижение ATK цели")).toBeNull();
});

it("enables a lower Coco rank directly from its effect row", () => {
  const team = structuredClone(PRESET_FROST_4P);
  for (const owner of team.players.slice(0, 2)) {
    owner.weapons[0].matrix = { id: "suit_SSR3", count: 4, stars: 3 };
  }
  team.players[0].weapons[0].matrix!.stars = 1;
  const code = serializeSquadState({ ...team, title: "Frost" });
  const { container, getByLabelText, getByText, queryByLabelText } = render(
    <ToastProvider><MultiplierPage /></ToastProvider>,
  );
  expect(queryByLabelText(/Складывать матрицы/)).toBeNull();
  fireEvent.click(getByLabelText("Импорт из Comp"));
  fireEvent.click(getByText("Ссылка или код Comp…"));
  fireEvent.change(getByLabelText("Ссылка или код Comp", { selector: "input" }), { target: { value: code } });
  fireEvent.click(getByText("Загрузить команду"));
  expect(queryByLabelText(/Складывать матрицы/)).toBeNull();
  const toggle = container.querySelector<HTMLInputElement>('#breakdown input[type=checkbox][aria-label*="4 шт. · 1★"]')!;
  expect(toggle.checked).toBe(false);
  const total = () => container.querySelector("#result [aria-live]")!.textContent;
  const before = total();
  fireEvent.click(toggle);
  expect(total()).not.toBe(before);
  fireEvent.click(toggle);
  expect(total()).toBe(before);
});

it("imports a Comp link, focuses the damage dealer and edits a complete set or a pair at a time", () => {
  const team = structuredClone(PRESET_FROST_4P);
  team.players.find((p) => p.name === "Player 3")!.name = "Frost DD";
  const code = serializeSquadState({ ...team, title: "Frost" });
  const { container, getByLabelText, getByText } = render(
    <ToastProvider>
      <MultiplierPage />
    </ToastProvider>,
  );
  fireEvent.click(getByLabelText("Импорт из Comp"));
  fireEvent.click(getByText("Ссылка или код Comp…"));
  const input = getByLabelText("Ссылка или код Comp", { selector: "input" });
  fireEvent.change(input, { target: { value: "https://example.com/tools/comp/?c=" + code } });
  fireEvent.click(getByText("Загрузить команду"));
  const target = container.querySelector<HTMLElement>("[data-player]")!;
  expect(target.dataset.target).toBe("true");
  expect(target.querySelector("input")?.value).toBe("Frost DD");
  const pieces = target.querySelectorAll<HTMLSelectElement>('[role="group"] select');
  expect(pieces.length).toBe(3);
  fireEvent.change(pieces[0], { target: { value: "1" } });
  expect([...pieces].map((el) => el.value)).toEqual(["1", "3", "3"]);
  const set = target.querySelector<HTMLElement>('[role="group"]')!;
  fireEvent.click(within(set).getByRole("button"));
  fireEvent.click(
    within(document.querySelector<HTMLElement>('[role="dialog"]')!).getByText("2 шт."),
  );
  fireEvent.click(document.querySelector(".tool-picker-card")!);
  expect(getByText(/2\/2/)).toBeTruthy();
  fireEvent.click(document.querySelectorAll(".tool-picker-card")[1]);
  const pairs = within(set).getAllByRole("combobox") as HTMLSelectElement[];
  expect(pairs).toHaveLength(2);
  fireEvent.change(pairs[1], { target: { value: "2" } });
  expect(pairs.map((el) => el.value)).toEqual(["3", "2"]);
  fireEvent.click(within(set).getAllByRole("button")[1]);
  fireEvent.click(
    within(document.querySelector<HTMLElement>('[role="dialog"]')!).getByText("4 шт."),
  );
  fireEvent.click(document.querySelector(".tool-picker-card")!);
  expect(within(set).getAllByRole("combobox")).toHaveLength(1);
  const button = container.querySelector("#effects-final button")!;
  fireEvent.click(button);
  expect(button.getAttribute("aria-expanded")).toBe("false");
  fireEvent.click(button);
  expect(button.getAttribute("aria-expanded")).toBe("true");
}, 30000);

it("finds off-roster support from DPS, filters by element and compares matrix stars", async () => {
  const { getByRole } = render(
    <ToastProvider>
      <MultiplierPage />
    </ToastProvider>,
  );
  fireEvent.click(getByRole("button", { name: "Баффы команды" }));
  const dialog = getByRole("dialog", { name: "Баффы команды" });
  const click = (name: string) => fireEvent.click(within(dialog).getByRole("button", { name }));
  const search = dialog.querySelector("input[placeholder]")!;
  const rows = () =>
    Array.from(dialog.querySelectorAll("tbody button[aria-expanded]"), (el) => el.textContent);
  expect(dialog.textContent).not.toContain("Снижение ATK цели");
  expect(dialog.textContent).toContain("Снижение RES цели");
  expect(rows().join()).toContain("Фиона 4pc");
  click("Снижение урона");
  expect(dialog.textContent).toContain("Снижение ATK цели");
  expect(dialog.textContent).not.toContain("Снижение RES цели");
  expect(rows().join()).not.toContain("Фиона 4pc");
  expect(rows().join()).toContain("4pc");
  click("Лёд");
  fireEvent.click(within(dialog).getByRole("switch"));
  expect(dialog.textContent).toContain("−24%");
  expect(dialog.textContent).toContain("−25%");
  expect(dialog.textContent).not.toContain("Снижение ATK цели");
  click("Все стихии");
  fireEvent.change(search, { target: { value: "Gray Fox" } });
  await waitFor(() => expect(rows()).toHaveLength(2));
  expect(dialog.textContent).toContain("−12%");
  expect(dialog.textContent).toContain("−20%");
  fireEvent.change(search, { target: { value: "Anka" } });
  await waitFor(() => expect(rows()).toHaveLength(1));
  expect(rows()[0]).toContain("A5");
  expect(dialog.textContent).toContain("−25%");
  click("Все");
  await waitFor(() => expect(rows().join()).toContain("Фиона 4pc"));
  expect(dialog.textContent).not.toContain("Снижение ATK цели");
  const latest = rows()[0];
  expect(latest).toContain(catalog["build-page"].weapons[0].name.ru);
  const sort = dialog.querySelector("thead button")!;
  fireEvent.click(sort);
  expect(rows()[0]).not.toBe(latest);
  expect(rows()[0]).not.toContain("Реакции");
  fireEvent.click(sort);
  expect(rows()[0]).toBe(latest);
  click("ДД");
  fireEvent.change(search, { target: { value: "Lin" } });
  await waitFor(() => expect(rows()).toHaveLength(2));
  expect(rows().join()).toContain("Синтез S6");
  expect(rows().join()).toContain("Трейт");
  click("Лёд");
  const general = within(dialog).getByRole("switch");
  fireEvent.click(general);
  expect(rows()).toHaveLength(1);
  expect(rows()[0]).toContain("Синтез S6");
  fireEvent.click(general);
  expect(rows()).toHaveLength(2);
  click("ДД");
  click("Матрицы");
  fireEvent.change(search, { target: { value: "Painter" } });
  await waitFor(() => expect(rows()).toHaveLength(1));
  expect(dialog.textContent?.replace(/\s/g, "")).toContain("+16000");
  click("0★");
  expect(dialog.textContent?.replace(/\s/g, "")).toContain("+4000");
  fireEvent.click(dialog.querySelector("tbody button")!);
  expect(dialog.textContent).toContain("Buff_Matrix");
  fireEvent.change(search, { target: { value: "Gray Fox" } });
  await waitFor(() => expect(rows()[0]).toContain("Серая Лиса 4pc"));
  expect(rows()).toHaveLength(1);
  const row = dialog.querySelector("tbody tr")!;
  expect(row.textContent).toContain("+12%");
  expect(row.textContent).toContain("+20%");
  fireEvent.change(search, { target: { value: "Pepper" } });
  await waitFor(() => expect(rows()).toHaveLength(0));
}, 30000);
