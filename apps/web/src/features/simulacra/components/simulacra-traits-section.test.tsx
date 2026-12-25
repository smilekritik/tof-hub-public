import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { SimulacraDatasetItemRaw } from "@tof-hub/contracts";
import type { Locale } from "@tof-hub/i18n";
import { SimulacraTraitsSection } from "./simulacra-traits-section";
import { getSimulacraStrings } from "../copy";
import { createSimulacraKeywordMatcher } from "../utils/keyword-links";

const partner: SimulacraDatasetItemRaw = {
  id: "nemesis-voidpiercer", weapon_id: "BlackStar_SuperPower", server_mode: "gacha",
  name_en: "Nemesis Voidpiercer", weapon_name_en: "Star of Oblivion",
};
const condition = "Increases Final DMG by 18%. Grants 50% Altered Damage Boost when Voidpiercer and Nemesis - Dawnshade are both equipped.";

function trait(description: string, locale: Locale = "en", roster = [partner], affinity = 4000) {
  const character = {
    id: "nemesisbs", weapon_id: "NemesisBS_SuperPower", server_mode: "gacha",
    name_en: "Nemesis - Dawnshade", traits: [{ affinity, name: "Realm of Rebirth", description }],
  };
  return render(<SimulacraTraitsSection character={character} modeRoster={roster}
    locale={locale} strings={getSimulacraStrings(locale)} keywordMatcher={createSimulacraKeywordMatcher(character)} />);
}

afterEach(cleanup);

describe("equipped simulacrum references in awakening traits", () => {
  it("links the partner's profile, keeps the Dawnshade anchor and allows Enter on the link", () => {
    trait(condition);
    const link = screen.getByText("Voidpiercer", { selector: "a" });
    expect(link.getAttribute("href")).toBe("/info/simulacra/?char=nemesis-voidpiercer&server=gacha&lang=en");
    expect(link.hasAttribute("data-keyword-anchor")).toBe(false);
    expect(screen.getByText("Nemesis - Dawnshade", { selector: "a" }).getAttribute("href")).toBe("#sim-char-hero");
    expect(screen.getByText("18%", { selector: ".sim-num-hl" })).toBeTruthy();
    expect(fireEvent.keyDown(link, { key: "Enter" })).toBe(true);
  });

  it.each<[Locale, string, string]>([
    ["ru", "если одновременно экипированы Voidpiercer и Nemesis - Dawnshade.", "Voidpiercer"],
    ["fr", "lorsque Brise-néant et Nemesis", "Brise-néant"],
    ["de", "wenn Leerenstoß und Nemesis", "Leerenstoß"],
    ["es", "cuando Perforavacío y Némesis", "Perforavacío"],
    ["zh-CN", "若同时装备裂空和奈美西斯·曜影", "裂空"],
    ["ja", "ヴォイドとネメシス・ルミナスシャドウ同時装備時", "ヴォイド"],
    ["ko", "보이드와 네메시스·여명의 그림자를 동시에 장착하면", "보이드"],
  ])("preserves the %s wording and locale in the native link", (locale, text, term) => {
    trait(text, locale);
    const link = screen.getByText(term, { selector: "a" });
    expect(link.parentElement?.textContent).toBe(text);
    expect(link.getAttribute("href")).toContain("lang=" + locale);
  });

  it.each([
    { roster: [], affinity: 4000 },
    { roster: [{ ...partner, server_mode: "mmo" }], affinity: 4000 },
    { roster: [partner, { ...partner, id: "alternate" }], affinity: 4000 },
    { roster: [partner], affinity: 1200 },
  ])("does not guess a missing, different-mode or ambiguous target or rewrite another trait", ({ roster, affinity }) => {
    trait(condition, "en", roster, affinity);
    expect(screen.queryByText("Voidpiercer", { selector: "a" })).toBeNull();
  });

  it("leaves a bare Nemesis and partial words alone; colored markup wraps just one link", () => {
    const { container } = trait("Nemesis Voidpiercers xVoidpiercer <blue>Voidpiercer</>");
    expect(container.querySelectorAll("a")).toHaveLength(1);
    expect(container.querySelector("[data-game-color=blue] > a")?.textContent).toBe("Voidpiercer");
  });
});