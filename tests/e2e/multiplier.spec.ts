import { expect, test } from "@playwright/test";

test("clicking Siege Edge's contribution animates the jump to its slot", async ({ page }) => {
  test.setTimeout(120_000);
  for (const reducedMotion of ["reduce", "no-preference"] as const) {
    await page.emulateMedia({ reducedMotion });
    await page.goto("/tools/multiplier/", { waitUntil: "domcontentloaded" });
    const impact = page.locator('[data-player] button[aria-label*="% · "][aria-label*="Meryl Ironheart"]');
    await expect(impact).toBeVisible({ timeout: 45_000 });
    const name = page.locator("[data-player] strong").filter({ hasText: /^Siege Edge$/ }).first();
    const labelBounds = await name.boundingBox();
    const gainBounds = await impact.boundingBox();
    expect(labelBounds!.y - (gainBounds!.y + gainBounds!.height)).toBeLessThan(8);
    await impact.scrollIntoViewIfNeeded();
    const samples = await page.evaluateHandle(() => {
      const positions = [window.scrollY];
      document.addEventListener("scroll", () => positions.push(window.scrollY));
      return positions;
    });
    await impact.click();
    const heading = page.locator("h3:has(button:focus)").filter({ hasText: "Siege Edge" });
    await expect(heading).toBeInViewport();
    await expect.poll(() => heading.evaluate((node) =>
      Math.abs(node.parentElement!.getBoundingClientRect().top -
        parseFloat(getComputedStyle(node.parentElement!).scrollMarginTop))
    )).toBeLessThan(3);
    const positions = await samples.jsonValue();
    const start = positions[0]!;
    const distance = positions.at(-1)! - start;
    const intermediate = positions.filter((y) => y > start + distance * 0.1 && y < start + distance * 0.9);
    expect(new Set(intermediate).size).toBeGreaterThan(3);
  }
});

test("Comp imports show the squad size and load the selected preset by keyboard", async ({page}) => {
  await page.goto("/tools/multiplier/", {waitUntil: "domcontentloaded"});
  const trigger = page.getByRole("button", {name: "Import from Comp"});
  await trigger.press("ArrowDown");
  const menu = page.getByRole("listbox", {name: "Import from Comp"});
  await expect(menu.getByRole("option", {name: /Frost 4/})).toBeVisible();
  const raid = menu.getByRole("option", {name: /Frost 8/});
  await expect(raid).toContainText("8 👤");
  await expect(raid.locator("img")).toBeVisible();
  await raid.press("Enter");
  await expect(page.locator("[data-player]")).toHaveCount(8);
  await expect(trigger).toBeFocused();
  await expect(page.getByRole("button", {name: "Undo", exact: true})).toHaveCount(0);
  await trigger.press("ArrowDown");
  await menu.getByRole("option", {name: /Frost 4/}).press("Enter");
  await expect(page.locator("[data-player]")).toHaveCount(4);
});

test("From Build and the file import use the same combat inputs and keep the target on ally import", async ({page, request}) => {
  test.setTimeout(180_000);
  const {demoDraft} = await (await request.get("/game-data/runtime/build-page.json")).json();
  const {capture, digest} = demoDraft.captureSource;
  // Exercise the real browser file gate, catalog mapping and UI, without publishing a profile.
  await page.route("**/api/v1/build/import", route => route.fulfill({json: {
    id: "multiplier-import", kind: "build-import", state: "complete", createdAt: new Date().toISOString(),
    result: {data: capture, source: {digest}},
  }}));
  await page.goto("/tools/multiplier/", {waitUntil: "domcontentloaded"});
  await page.evaluate(draft => localStorage.setItem("tof-build-draft-v1", JSON.stringify({...draft, demo: false})), demoDraft);
  const result = page.locator("#result");
  const imported = page.locator('[data-player][data-target=true]').getByLabel("Player name", {exact: true});
  const allies = page.locator('[data-player][data-target=false]');
  const allyLoadouts = () => allies.evaluateAll(rows => rows.map(row => [
    row.getAttribute('data-player'), row.getAttribute('aria-label'),
    ...Array.from(row.querySelectorAll('img'), img => img.getAttribute('src')),
  ]));
  await expect(allies.first()).toBeVisible({timeout: 45_000});
  const initialAllies = await allyLoadouts();
  const help = page.getByRole("button", { name: "How damage gain is calculated" });
  const dialog = page.getByRole("dialog", { name: "How damage gain is calculated" });
  await help.click();
  await expect(dialog).toContainText("Reference player");
  await page.keyboard.press("Escape");
  const fromBuild = page.getByRole("button", {name: "Import me from Build", exact: true});
  await fromBuild.click();
  await expect(imported).toHaveValue(demoDraft.profile.name, {timeout: 45_000});
  const main = page.locator('[data-player][data-target=true]');
  await expect(main.getByRole("button", {name: / · Matrices ×4 · /})).toHaveCount(3);
  await expect(result.locator("span").filter({hasText: /^Imported build ·/})).toHaveCount(0);
  await help.click();
  await expect(dialog).toContainText("Imported build · " + demoDraft.profile.name);
  await expect(dialog).not.toContainText("Reference player");
  await page.keyboard.press("Escape");
  await expect(fromBuild).toBeHidden();
  await expect(page.getByRole("button", {name: "Undo", exact: true})).toHaveCount(0);
  expect(await allyLoadouts()).toEqual(initialAllies);
  const before = await result.innerText();
  expect(before).not.toContain("NaN");
  const removeTrait = async (row: import("@playwright/test").Locator) => {
    await row.getByRole("button", {name: /^Trait ·/}).first().click();
    await page.getByRole("dialog").getByRole("button", {name: "Remove", exact: true}).click();
  };
  await removeTrait(allies.first());
  await expect(fromBuild).toBeHidden();
  await removeTrait(page.locator('[data-player][data-target=true]'));
  await expect(fromBuild).toBeVisible();
  await page.getByRole("button", {name: "Import from Comp"}).click();
  await page.getByRole("option", {name: /Frost 4/}).click();
  await expect(imported).not.toHaveValue(demoDraft.profile.name);

  const submit = async (button: import("@playwright/test").Locator) => {
    await button.click();
    const chooser = page.waitForEvent("filechooser");
    await page.getByRole("dialog").getByRole("button", {name: "Import .tofbuild"}).click();
    await (await chooser).setFiles({
      name: "test.tofbuild", mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify({format: "tof-hub-build-sealed", version: 1})),
    });
    await page.getByRole("dialog").getByRole("button", {name: "Import .tofbuild"}).click();
  };
  await submit(main.getByRole("button", {name: /^Import · /}));
  await expect(imported).toHaveValue(demoDraft.profile.name, {timeout: 45_000});
  await expect(page.getByRole("button", {name: "Undo", exact: true})).toHaveCount(0);
  expect(await allyLoadouts()).toEqual(initialAllies);
  const playerLabel = demoDraft.profile.name + " · ";
  expect(before).toContain(playerLabel + "Build");
  expect(await result.innerText()).toBe(before.replace(playerLabel + "Build", playerLabel + ".tofbuild"));

  const target = result.getByLabel("Calculate for");
  const original = await target.inputValue();
  const ally = allies.first();
  await submit(ally.getByRole("button", {name: /^Import · /}));
  await expect(ally).toHaveAttribute("aria-label", demoDraft.profile.name);
  await expect(target).toHaveValue(original);
  await expect(imported).toHaveValue(demoDraft.profile.name);
  const savedResult = await result.innerText();
  const savedAllies = await allyLoadouts();
  await page.reload({waitUntil: "domcontentloaded"});
  await expect(imported).toHaveValue(demoDraft.profile.name, {timeout: 45_000});
  expect(await allyLoadouts()).toEqual(savedAllies);
  expect(await result.innerText()).toBe(savedResult);
  await expect(target).toHaveValue(original);

  const element = result.getByRole("combobox", {name: "Element", exact: true});
  const multiplier = result.locator('strong[aria-live="polite"]');
  const previous = await multiplier.innerText();
  const other = (await element.inputValue()) === "Frost" ? "Physical" : "Frost";
  await element.selectOption(other);
  await expect(multiplier).not.toHaveText(previous);
  const changed = await multiplier.innerText();
  await page.reload({waitUntil: "domcontentloaded"});
  await expect(element).toHaveValue(other, {timeout: 45_000});
  await expect(multiplier).toHaveText(changed);
  await expect(target).toHaveValue(original);
});
