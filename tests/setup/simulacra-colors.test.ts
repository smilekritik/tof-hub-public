import { expect, it } from "vitest";
import { parseRichTextSegments, interpolateSegments, segmentsToHtml, segmentsToPlainText } from "../../scripts/game-processors/processors/build-matrices";
import { coloredDescription, resolveAdvancement } from "../../scripts/game-processors/processors/build-simulacra";
import { formatMatrixEffectHtml, formatRichText } from "../../apps/web/src/features/simulacra/utils/format-rich-text";
import { getSkillDescriptionForLevel } from "../../apps/web/src/features/simulacra/utils/skill-scaling";

it("keeps the selected matrix tier independent of a colored warning", () => {
  const segments = interpolateSegments(parseRichTextSegments("<shuzhi>{0}%</>/{1}% <Red>Limit & cap</><green>OK</>"), [12, 25]);
  expect(segmentsToPlainText(segments)).toBe("12%/25% Limit & capOK");
  const root = document.createElement("div");
  root.innerHTML = formatMatrixEffectHtml(segmentsToHtml(segments), 1);
  expect(root.querySelector(".sim-matrix-num--lit")?.textContent).toBe("25%");
  expect(root.querySelector(".sim-matrix-num--lit")?.closest("[title]")).toBeNull();
  expect(root.querySelector('[data-game-color="red"]')?.textContent).toBe("Limit & cap");
  expect(root.querySelector('[data-game-color="green"]')?.textContent).toBe("OK");
  expect(formatMatrixEffectHtml("&lt;img src=x&gt;", 0)).not.toContain("<img");
});

it("keeps colored skill conditions while scaling the plain formula", () => {
  const raw = coloredDescription("<red>Charged</> <shuzhi>{0}%</>");
  const skill = {desc_en: "Charged {0}%", rich_en: raw, rich_display_en: "<red>Charged</> 22%"};
  for (const level of [1, 200]) {
    expect(formatRichText(getSkillDescriptionForLevel(skill, level))).toContain('data-game-color="red">Charged');
  }
  expect(formatRichText("<blue>Test</> <img src=x>")).not.toContain("<img");
});

it("separates plain and colored advancement descriptions from the original localization", () => {
  const result = resolveAdvancement({
    wKey: "Example", fam: "Example", star: 3,
    weaponUpgradeStarRows: {Example_ssr_star_3: {RemouldDetail: {Key: "test"}}},
    locResolver: {resolve: (_: unknown, options: {clean: boolean}) => ({text: options.clean === false ? "<red>Same area</>" : "Same area"})},
  });
  expect(result).toMatchObject({desc_en: "Same area", rich_en: "<red>Same area</>"});
});
