import { afterEach, expect, it } from "vitest";
import { cleanup, render, fireEvent } from "@testing-library/react";
import { getSimulacraStrings } from "../copy";
import { SimulacraAdvancementsSection } from "./simulacra-advancements-section";

afterEach(cleanup);
function show(id: string, locale: "en" | "ru" = "en", server_mode: "gacha" | "mmo" = "gacha") {
  const character = { id, server_mode, advancements: [{ star: 6, description: "A6" }] };
  return render(
    <SimulacraAdvancementsSection
      character={character}
      locale={locale}
      strings={getSimulacraStrings(locale)}
    />,
  ).container;
}
it("renders six distinct global Synesthesia levels after A6 with collapsible client text", () => {
  const panel = show("lin");
  expect(panel.querySelectorAll('[id^="synesthesia-"]')).toHaveLength(6);
  expect(panel.querySelector("#advancement-6")?.nextElementSibling?.id).toBe("synesthesia-1");
  const last = panel.querySelector("#synesthesia-6")!;
  expect(last.textContent).toContain("23%");
  expect(last.textContent).toContain("all teammates");
  fireEvent.click(last.querySelector("summary")!);
  expect(last.hasAttribute("open")).toBe(false);
});
it("uses Russian global client descriptions for Fiona", () => {
  const panel = show("fiona", "ru");
  expect(panel.querySelector("#synesthesia-4")?.textContent).toContain("5%");
  expect(panel.querySelector("#synesthesia-6")?.textContent).toContain(
    "лимит стихийных кристаллов",
  );
});
it.each(["asuka", "rei-ayanami", "gefion", "salidy"])(
  "does not add placeholder levels to %s",
  (id) => {
    expect(show(id).querySelector("#synesthesia-1")).toBeNull();
  },
);
it("keeps Gacha milestones out of MMO", () =>
  expect(show("lin", "en", "mmo").querySelector("#synesthesia-1")).toBeNull());

it("reveals a hidden MMO advancement when the incoming link targets it", () => {
  const character = {
    id: "example-mmo",
    server_mode: "mmo",
    advancements: Array.from({length: 7}, (_, index) => ({
      star: index + 1, description: index === 6 ? "Combat Strength" : "Skill",
    })),
  };
  const previous = window.location.href;
  try {
    window.history.replaceState(null, "", "#advancement-7");
    const {container} = render(
      <SimulacraAdvancementsSection character={character} locale="en" strings={getSimulacraStrings("en")} />,
    );
    expect(container.querySelector("#advancement-7")).toBeTruthy();
  } finally {
    window.history.replaceState(null, "", previous);
  }
});
