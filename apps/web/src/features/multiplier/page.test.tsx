import { readFileSync } from "node:fs";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, waitFor, within } from "@testing-library/react";
import { ToastProvider } from "@tof-hub/ui";
import { MultiplierPage } from "./page";
import { latestBrowserBuild, rememberRankingBuild, RANKING_BUILD_KEY } from "../build/ranking-build";
import { DRAFT_KEY } from "../build/draft-key";
import { player } from "./model";
import { saveBoard } from "./saved-squad";
import { PRESET_FROST_4P, PRESET_PHYSICAL_8P } from "../comp/presets";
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
  vi.unstubAllGlobals();
  localStorage.clear();
});

it("imports the latest Ranking upload and a linked ally without replacing the personal draft", async () => {
  const example = catalog["build-page"].demoDraft;
  const data = structuredClone(example.captureSource.capture);
  data.profile.name = "Ranked DD";
  const source = { digest: "a".repeat(64), signature: "never-stored" };
  const previous = JSON.stringify({ ...example, demo: false, updatedAt: "2020-01-01" });
  localStorage.setItem(DRAFT_KEY, previous);
  expect(rememberRankingBuild({ data, source })).toBe(true);
  const own = localStorage.getItem(RANKING_BUILD_KEY)!;
  expect(own).not.toContain(source.signature);
  expect(JSON.parse(own).data.inventory).toBeUndefined();
  const address = "/api/v1/build/profiles/1300506653/healer-volt";
  const request = vi.fn(async (url: string) => {
    if (url === address) return Response.json({
      role: "healer", element: "Volt", savedAt: "2026-12-20", source, art: null,
      capture: { ...data, profile: { ...data.profile, name: "Linked ally" } },
    });
    if (!url.startsWith("/game-data/")) throw new Error(url);
    return new Response(readFileSync(new URL("../../../public" + url, import.meta.url), "utf8"));
  });
  vi.stubGlobal("fetch", request);
  const board = render(<ToastProvider><MultiplierPage /></ToastProvider>);
  const team = () => JSON.parse(localStorage.getItem("tof-multiplier-v1") || "{}").squad;
  const member = (name: string) => team()?.players.find((p: {name: string}) => p.name === name);
  fireEvent.click(board.getByRole("button", { name: "Импортировать меня из Ranking" }));
  await waitFor(() => expect(member("Ranked DD")?.id).toBeTruthy(), { timeout: 6000 });
  const target = team().target;
  expect(member("Ranked DD").importOrigin).toBe("ranking");
  expect(member("Ranked DD").weapons.map((w: {matrices: unknown[]}) => w.matrices))
    .toEqual(example.weapons.map((w: {matrices: unknown[]}) => w.matrices));
  expect(request.mock.calls.every(([url]) => url.startsWith("/game-data/"))).toBe(true);
  const ally = board.getAllByLabelText(/^Импорт · /).find(button => !button.getAttribute("aria-label")!.includes("Ranked DD"))!;
  fireEvent.click(ally);
  const dialog = within(board.getByRole("dialog"));
  fireEvent.change(dialog.getByRole("textbox"), { target: { value: "https://tof.smilekritik.beer/tools/build/1300506653/healer-volt/" } });
  fireEvent.click(dialog.getByText("Импорт"));
  await waitFor(() => expect(member("Linked ally")?.build.element).toBe("Volt"), { timeout: 6000 });
  expect(member("Ranked DD").id).toBe(target);
  expect(team().target).toBe(target);
  expect(localStorage.getItem(DRAFT_KEY)).toBe(previous);
  expect(localStorage.getItem(RANKING_BUILD_KEY)).toBe(own);
  localStorage.setItem(DRAFT_KEY, JSON.stringify({ ...example, demo: false, updatedAt: "2099-01-01" }));
  expect(latestBrowserBuild()?.draft).toBeTruthy();
  fireEvent(window, new StorageEvent("storage", { key: DRAFT_KEY }));
  fireEvent.click(board.getByRole("button", { name: "Импортировать меня из Build" }));
  await waitFor(() => expect(member(example.profile.name)?.importOrigin).toBe("build"), {timeout: 6000});
  expect(member("Linked ally").importOrigin).toBe("profile");
  expect(team().target).toBe(target);
}, 30000);

it("only imports personal Build drafts and supplies food when the draft has just a shot", async () => {
  const example = catalog["build-page"].demoDraft;
  const board = render(<ToastProvider><MultiplierPage /></ToastProvider>);
  const button = board.getByRole("button", { name: "Импортировать меня из Build" });
  fireEvent.click(button);
  expect(board.getByText(/На этом сайте нет личной сборки/)).toBeTruthy();
  expect(localStorage.getItem(DRAFT_KEY)).toBeNull();
  localStorage.setItem(DRAFT_KEY, JSON.stringify(example));
  fireEvent.click(button);
  expect(board.getAllByText(/На этом сайте нет личной сборки/)).toHaveLength(2);
  const primary = board.container.querySelector<HTMLElement>('[data-player][data-target=true]')!;
  fireEvent.click(within(primary).getByLabelText(/^Импорт · /));
  fireEvent.click(within(board.getByRole("dialog")).getByRole("button", {name: /Демо-профиль/}));
  await waitFor(() => {
    const { squad } = JSON.parse(localStorage.getItem("tof-multiplier-v1")!);
    expect(squad.players[0]).toMatchObject({importOrigin: "demo", weapons: example.weapons});
  }, {timeout: 6000});
  const personal = { ...example, demo: false, captureSource: undefined, profile: { ...example.profile, name: "Saved DD" } };
  localStorage.setItem(DRAFT_KEY, JSON.stringify(personal));
  fireEvent.click(button);
  await waitFor(() => {
    const { squad } = JSON.parse(localStorage.getItem("tof-multiplier-v1")!);
    const dd = squad.players.find((p: {id: string}) => p.id === squad.target);
    expect(dd.name).toBe("Saved DD");
    expect(dd.content.consumables.food).toBeTruthy();
    expect(Object.values(dd.content.consumables)).toContain(example.consumables[1]);
  }, { timeout: 10000 });
}, 30000);

it("restores full OoW drops and both resistance fields after switching from a raid", () => {
  const { container } = render(<ToastProvider><MultiplierPage /></ToastProvider>);
  const bar = container.querySelector<HTMLElement>('#team fieldset[aria-label="Бафы контента"]')!;
  const res = container.querySelector<HTMLInputElement>("#res-percent")!;
  const crit = container.querySelector<HTMLInputElement>("#crit-res-percent")!;
  const mode = (name: string) => fireEvent.click(within(bar).getByRole("button", { name }));
  const buffs = () => bar.querySelectorAll('[data-kind="buff"] button[data-comp-tip]').length;
  const serum = () => within(bar).getByRole("button", { name: /^Адреналиновая сыворотка/ });
  expect(serum().getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(serum());
  expect(serum().getAttribute("aria-pressed")).toBe("false");
  mode("Рейд");
  expect(serum().getAttribute("aria-pressed")).toBe("true");
  expect([res.value, crit.value, buffs()]).toEqual(["80", "80", 1]);
  fireEvent.change(res, { target: { value: "30" } });
  fireEvent.change(crit, { target: { value: "45" } });
  mode("Другое");
  expect(serum().getAttribute("aria-label")).toContain("+1000");
  expect([res.value, crit.value]).toEqual(["50", "0"]);
  mode("OoW");
  expect([res.value, crit.value, buffs()]).toEqual(["85.01", "80", 6]);
  fireEvent.change(bar.querySelector("#content-res-percent")!, { target: { value: "72,5" } });
  fireEvent.change(bar.querySelector("#content-crit-res-percent")!, { target: { value: "37" } });
  expect([res.value, crit.value, buffs()]).toEqual(["72,5", "37", 6]);
  expect(within(bar).getByRole("button", { name: "OoW", pressed: true })).toBeTruthy();
  mode("Рейд");
  expect([res.value, crit.value, buffs()]).toEqual(["80", "80", 1]);
}, 30000);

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
  const rank = container.querySelector<HTMLButtonElement>('[data-target=true] button[aria-label="Чакра морей · A6"]')!;
  rank.focus();
  fireEvent.click(rank);
  const stars = within(document.querySelector<HTMLElement>('[role="dialog"]')!);
  fireEvent.click(stars.getByText("★3"));
  expect(rank.textContent).toBe("A3");
  fireEvent.keyDown(document, { key: "Escape" });
  expect(document.activeElement).toBe(rank);
  trigger.focus();
  fireEvent.click(trigger);
  const reopened = document.querySelector<HTMLInputElement>('[role="dialog"] input[name="catalog-search"]')!;
  expect(reopened.value).toBe("");
  reopened.focus();
  fireEvent.keyDown(reopened, { key: "Escape" });
  expect(document.activeElement === trigger).toBe(true);
});

it("shows Bygone's actual gain with Inhabit and removes overflow on weapon swap", () => {
  const me = player("me", "DD");
  Object.assign(me.weapons[0], { id: "berry", stars: 6 });
  Object.assign(me.weapons[1], { id: "shiro", stars: 6 });
  me.markWeaponId = "auto";
  me.bygoneStars = { berry: 3 };
  saveBoard({
    squad: { players: [me], target: me.id, element: "Physical", settings: {}, enemy: "", custom: "50", critEnemy: "", customCrit: "0" },
    view: "category", impactMode: "slot", hit: "general",
  });
  const {container} = render(<ToastProvider><MultiplierPage /></ToastProvider>);
  const tile = () => container.querySelector<HTMLElement>('#team [data-kind="bygone"]')!;
  expect(tile().textContent).toContain("+14%");
  expect(container.querySelector("#team [data-player]")!.textContent).not.toContain("A6+3");
  const tip = JSON.parse(tile().querySelector("button")!.getAttribute("data-comp-tip")!);
  expect(tip.contributions[0].effect).toContain("+15%");
  expect(tip.gain.value).toBe("+14%");
  const held = within(container).getByRole("group", {name: "В руках"});
  fireEvent.click(within(held).getAllByRole("button")[1]);
  expect(tile().textContent).toMatch(/^0%/);
}, 30000);

it("pins the personal mark to a chosen weapon and shows its current gain separately", () => {
  const { container } = render(<ToastProvider><MultiplierPage /></ToastProvider>);
  const main = within(container.querySelector<HTMLElement>('#team [data-target="true"]')!);
  const weapon = main.getByRole("button", { name: /^Оружие 3 · / });
  const title = weapon.getAttribute("aria-label")!.split(" · ")[1];
  fireEvent.click(main.getByRole("button", { name: /^Касание Тьмы · / }));
  const modal = within(within(document.body).getByRole("dialog", { name: "Касание Тьмы" }));
  fireEvent.click(modal.getByText(title, { exact: true }));
  const pin = main.getByRole("button", { name: title + " · Касание Тьмы" });
  expect(pin.parentElement).toBe(weapon.parentElement);
  const tip = JSON.parse(pin.getAttribute("data-comp-tip")!);
  expect(tip.contributions[0].value).toBe(tip.gain.value);
  expect(tip.gain.value).toBe("0%");
}, 30000);

it("keeps the selected sort when jumping from a shared bonus to its effect", () => {
  const { container } = render(<ToastProvider><MultiplierPage /></ToastProvider>);
  const table = within(container.querySelector<HTMLElement>("#breakdown")!);
  const views = within(table.getByRole("group", { name: "Разбор эффектов" }));
  const bonus = within(container.querySelector<HTMLElement>("[data-target=true]")!)
    .getByText("Стихийный резонанс").closest("button")!;
  const tip = JSON.parse(bonus.getAttribute("data-comp-tip")!);
  expect(tip.contributions[0].value).toBe(tip.gain.value);
  expect(tip.contributions[0].elements[0].icon).toBeTruthy();
  for (const name of ["По категориям", "По типу", "По слотам"]) {
    const sort = views.getByRole("button", { name });
    fireEvent.click(sort);
    fireEvent.click(bonus);
    expect(sort.getAttribute("aria-pressed")).toBe("true");
    const line = document.activeElement!;
    expect(line.matches("#breakdown summary")).toBe(true);
    const heading = line.closest('[id^="rows-"]')!.previousElementSibling!;
    fireEvent.click(heading.querySelector("button") ?? heading);
    fireEvent.click(bonus);
    expect(document.activeElement).toBe(line);
    expect(line.closest("[inert]")).toBeNull();
  }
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
  const presets = within(container.querySelector("#res-percent")!.parentElement!);
  expect(toggle.checked).toBe(true);
  expect(line.textContent).toContain("2+ цели");
  fireEvent.click(presets.getByRole("button", { name: /Рейд/ }));
  expect(toggle.checked).toBe(false);
  fireEvent.click(toggle);
  expect(line.dataset.state).toBe("position");
  fireEvent.click(within(line).getByRole("button", { name: "Смените оружие" }));
  expect(line.dataset.state).toBe("active");
  const held = container.querySelectorAll('button[aria-current="true"]');
  expect(held).toHaveLength(1);
  expect(held[0].getAttribute("aria-label")).toContain("Оружие 2");
  fireEvent.click(toggle);
  expect(line.dataset.state).toBe("off");
  fireEvent.click(presets.getByRole("button", { name: /OoW/ }));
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
  // The two Frost drops multiply both support ranks. The marked weapon is off hand.
  expect(table.querySelector("#effects-type-ModuleExtraType_Wormhole b")?.textContent).toBe("+72.5%");
  const traitHeading = table.querySelector("#effects-type-ModuleExtraType_Pet")!;
  expect(traitHeading.textContent).toContain("Трейты");
  // The four final damage bonuses add to 40%, then multiply by 1.22.
  expect(traitHeading.querySelector("b")?.textContent).toBe("+70.8%");
  expect(traits.firstElementChild?.firstElementChild?.textContent).toContain("+40%");
  expect(traits.textContent).toMatch(/Финальный урон.*Стихийный урон/s);
  expect(traits.textContent).not.toContain("Активные эффекты");
  const finalTraits = traits.querySelector("button[aria-controls]")!;
  const traitRows = document.getElementById(finalTraits.getAttribute("aria-controls")!)!;
  fireEvent.click(finalTraits);
  expect(finalTraits.getAttribute("aria-expanded")).toBe("false");
  expect(traitRows.hasAttribute("inert")).toBe(true);
  expect(traits.querySelectorAll('[inert] summary')).toHaveLength(4);
  expect(traitHeading.querySelector("b")?.textContent).toBe("+70.8%");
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
  expect(document.getElementById(slot)?.textContent).not.toContain("Касание Тьмы");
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
  expect(result.getByText("В расчёте 99,99%")).toBeTruthy();
  expect(hits.textContent).not.toMatch(/NaN|Infinity/);
  fireEvent.change(result.getByLabelText("Сопротивление цели %"), {target: {value: ""}});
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
  const critSummary = () => container.querySelector<HTMLInputElement>("#content-crit-res-percent")?.value;
  expect(crit.value).toBe("80");
  expect(critSummary()).toBe("80");
  const chance = container.querySelector("#factor-critRate")!;
  const enemy = container.querySelector("#factor-critResistance")!;
  const critDrop = catalog.multiplier.content.drops.find(({ rule }: { rule: { stat: string } }) => rule.stat === "critRate").rule;
  expect(chance.textContent).toContain(critDrop.skillName.ru + "+60%");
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
  const oowToggle = () => container.querySelector<HTMLInputElement>(`#breakdown input[type=checkbox][aria-label^="${critDrop.skillName.ru} ·"]`);
  const buffs = within(container.querySelector<HTMLElement>('#team fieldset[aria-label="Бафы контента"]')!);
  const critBuff = buffs.getByRole("button", { name: /\+60%/ });
  expect(critBuff.getAttribute("title")).toBeNull();
  const critSource = Array.from(container.querySelectorAll("#breakdown summary"))
    .find(row => row.textContent?.includes(critDrop.skillName.ru))?.querySelector("img");
  expect(critSource?.getAttribute("src")).toBe(critDrop.skillIcon);
  expect(critSource?.getAttribute("src")).toBe(critBuff.querySelector("img")?.getAttribute("src"));
  const tip = JSON.parse(critBuff.getAttribute("data-comp-tip")!);
  expect(tip.category).toBe("OoW");
  expect(tip.contributions[0].effect).toContain("+60%");
  expect(tip.contributions[0].value).toBe(tip.gain.value);
  const critGain = () => within(critBuff.parentElement!).getByRole("button", { name: /Прирост урона/ });
  expect(critGain().textContent).toMatch(/^\+/);
  expect(JSON.parse(critBuff.getAttribute("data-comp-tip")!).gain.value).toBe(critGain().textContent);
  const initial = container.querySelector("#result [aria-live]")!.textContent;
  expect(oowToggle()?.checked).toBe(true);
  fireEvent.click(oowToggle()!);
  expect(oowToggle()?.checked).toBe(false);
  expect(critGain().textContent).toBe("0%");
  expect(crit.value).toBe("80");
  expect(critSummary()).toBe("80");
  expect(chance.textContent).not.toContain(critDrop.skillName.ru);
  expect(enemy.textContent).toContain("Итого55%");
  expect(chance.textContent).toContain("Итого40%");
  expect(playerStats.textContent).toContain("Шанс крита по цели40%");
  expect(enemyStats.textContent).toContain("55%");
  expect(Number(container.querySelector("#result [aria-live]")!.textContent!.slice(1)))
    .toBeLessThan(Number(initial!.slice(1)));
  fireEvent.click(within(crit.parentElement!).getByRole("button", { name: /OoW/ }));
  expect(oowToggle()?.checked).toBe(true);
  expect(crit.value).toBe("80");
  expect(container.querySelector("#result [aria-live]")!.textContent).toBe(initial);
  fireEvent.click(within(crit.parentElement!).getByRole("button", { name: /Рейд/ }));
  expect(oowToggle()).toBeNull();
  expect(crit.value).toBe("80");
  expect((input as HTMLInputElement).value).toBe("80");
  expect(buffs.getByRole("button", { name: "Рейд", pressed: true })).toBeTruthy();
  fireEvent.click(buffs.getByRole("button", { name: "Другое" }));
  expect(crit.value).toBe("0");
  expect(critSummary()).toBe("0");
  expect(container.querySelector<HTMLInputElement>("#content-res-percent")?.value).toBe("50");
  expect((input as HTMLInputElement).value).toBe("50");
  fireEvent.click(buffs.getByRole("button", { name: "Добавить баф" }));
  const pool = within(document.body).getByRole("dialog", { name: "Бафы контента" });
  expect(within(pool).getByText("FCE · Бонус гильдии")).toBeTruthy();
  expect(within(pool).queryByText("FCE · Этаж 1")).toBeNull();
  fireEvent.click(within(pool).getByText("Активация Weak Point"));
  expect(buffs.queryByRole("button", { name: /Бонус гильдии/ })).toBeNull();
  fireEvent.click(buffs.getByRole("button", { name: /Активация Weak Point/ }));
  fireEvent.click(within(document.body).getByText("FCE · Этаж 3"));
  const floor = buffs.getByRole("button", { name: /Этаж 3 · \+200%/ });
  expect(within(floor.parentElement!).getByRole("button", { name: /Прирост урона/ }).textContent).toBe("+200%");
  fireEvent.click(buffs.getByRole("button", { name: /Согильдийцы · 3 · Бонус гильдии · \+15%/ }));
  fireEvent.click(within(document.body).getByText("Согильдийцы · 1"));
  expect(buffs.getByRole("button", { name: /Бонус гильдии · \+5%/ })).toBeTruthy();
  fireEvent.click(floor);
  fireEvent.click(within(document.body).getByRole("button", { name: /Уязвимость · .* · Удалить/ }));
  expect(buffs.queryByRole("button", { name: /Этаж 3 · \+200%/ })).toBeNull();
  expect(buffs.getByRole("button", { name: /Бонус гильдии · \+5%/ })).toBeTruthy();
  fireEvent.click(buffs.getByRole("button", { name: "OoW" }));
  expect(buffs.queryByRole("button", { name: /FCE · Этаж 3/ })).toBeNull();
  expect((input as HTMLInputElement).value).toBe("85.01");
  expect(crit.value).toBe("80");
  expect(container.querySelector("#result [aria-live]")!.textContent).toBe(initial);
  fireEvent.click(within(input.parentElement!).getByRole("button", { name: /Рейд/ }));
  expect(crit.value).toBe("80");
  fireEvent.change(crit, { target: { value: "101" } });
  expect(crit.getAttribute("aria-invalid")).toBe("false");
  expect(critSummary()).toBe("101");
  expect(enemy.textContent).toContain("Итого76%");
  fireEvent.change(crit, { target: { value: "-" } });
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
  expect(atk.textContent).toContain("Наставник и ученик");
  expect(atk.textContent).toContain("Гриб-ледовик+12%");
  expect(atk.textContent).toContain("Усиленный заряд клинка+3.5%");
  expect(atk.textContent).toContain("Итого+313.5%");
  expect(atk.textContent).toContain("+163.5%");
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

it("switches resistances and drops when importing Raid then OoW codes from Comp", () => {
  const { container, getByLabelText, getByText } = render(<ToastProvider><MultiplierPage /></ToastProvider>);
  for (const preset of [PRESET_PHYSICAL_8P, PRESET_FROST_4P]) {
    const raid = preset.mode === 8;
    const field = (id: string) => container.querySelector<HTMLInputElement>("#content-" + id)!;
    fireEvent.change(field("crit-res-percent"), { target: { value: "16" } });
    fireEvent.click(getByLabelText("Импорт из Comp"));
    fireEvent.click(getByText("Ссылка или код Comp…"));
    const code = serializeSquadState({ ...preset, title: preset.name_en });
    fireEvent.change(getByLabelText("Ссылка или код Comp", { selector: "input" }), { target: { value: code } });
    fireEvent.click(getByText("Загрузить команду"));
    expect(container.querySelectorAll("[data-player]")).toHaveLength(preset.mode);
    const buffs = within(container.querySelector<HTMLElement>('#team fieldset[aria-label="Бафы контента"]')!);
    expect(buffs.getByRole("button", { name: raid ? "Рейд" : "OoW", pressed: true })).toBeTruthy();
    expect(buffs.getByRole("button", { name: /Адреналиновая сыворотка/, pressed: true })).toBeTruthy();
    expect(field("res-percent").value).toBe(raid ? "80" : "85.01");
    expect(field("crit-res-percent").value).toBe("80");
    expect(!!buffs.queryByRole("button", { name: /\+60%/ })).toBe(!raid);
    const damage = within(container.querySelector<HTMLElement>("#result")!).getByText(/^Рейтинг · /, { selector: "details dt" });
    expect(damage.nextElementSibling?.textContent).toBe("×1.500");
  }
}, 30000);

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
  const priority = within(target).getByLabelText(/^Порядок игроков · /);
  expect(priority.textContent).toBe("01");
  fireEvent.click(priority);
  const position = within(document.body).getByRole("dialog", { name: "Порядок игроков" });
  fireEvent.click(within(position).getByRole("button", { name: "2" }));
  const first = () => container.querySelector<HTMLElement>("[data-player]")!;
  const selected = getByLabelText("Рассчитать для") as HTMLSelectElement;
  const saved = JSON.parse(localStorage.getItem("tof-multiplier-v1")!).squad;
  expect(saved.players[1].name).toBe("Frost DD");
  expect(saved.players[0].name).toBe(team.players[0].name);
  expect(saved.players[0].id).toBe(saved.target);
  expect(selected.value).toBe(saved.target);
  expect(first().dataset.player).toBe(saved.target);
  const values = new Map<string, string>();
  const dataTransfer = {
    setData: (key: string, value: string) => values.set(key, value),
    getData: (key: string) => values.get(key),
    get types() { return [...values.keys()]; },
  };
  fireEvent.dragStart(target.querySelector('[draggable="true"]')!, { dataTransfer });
  fireEvent.drop(first(), { dataTransfer });
  expect(first()).toBe(target);
  expect(selected.value).toBe(target.dataset.player);
  expect(priority.textContent).toBe("01");
  function setStars(button: HTMLElement, value: number) {
    fireEvent.click(button);
    const popup = within(document.querySelector<HTMLElement>('[role="dialog"]')!);
    fireEvent.click(popup.getByRole("button", { name: "★" + value }));
    fireEvent.keyDown(document, { key: "Escape" });
  }
  const pieces = target.querySelectorAll<HTMLButtonElement>('[role="group"] button[aria-haspopup="dialog"]');
  expect(pieces.length).toBe(3);
  setStars(pieces[0], 1);
  expect([...pieces].map((el) => el.textContent)).toEqual(["1★", "3★", "3★"]);
  const set = target.querySelector<HTMLElement>('[role="group"]')!;
  fireEvent.click(set.querySelector("button[data-comp-tip]")!);
  fireEvent.click(
    within(document.querySelector<HTMLElement>('[role="dialog"]')!).getByText("2 шт."),
  );
  fireEvent.click(document.querySelector(".tool-picker-card")!);
  expect(getByText(/2\/2/)).toBeTruthy();
  fireEvent.click(document.querySelectorAll(".tool-picker-card")[1]);
  const pairs = [...set.querySelectorAll<HTMLButtonElement>('button[aria-haspopup="dialog"]')];
  expect(pairs).toHaveLength(2);
  setStars(pairs[1], 2);
  expect(pairs.map((el) => el.textContent)).toEqual(["3★", "2★"]);
  fireEvent.click(set.querySelectorAll("button[data-comp-tip]")[1]);
  fireEvent.click(
    within(document.querySelector<HTMLElement>('[role="dialog"]')!).getByText("4 шт."),
  );
  fireEvent.click(document.querySelector(".tool-picker-card")!);
  expect(set.querySelectorAll('button[aria-haspopup="dialog"]')).toHaveLength(1);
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
