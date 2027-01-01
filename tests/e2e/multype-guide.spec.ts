import { test, expect } from "@playwright/test";

test("the first guide click stops the highlight in both tools and after reload", async ({ page, context }) => {
  test.setTimeout(120_000);
  const calculator = await context.newPage();
  for (const tab of [page, calculator]) await tab.emulateMedia({ reducedMotion: "no-preference" });
  const links = [page, calculator].map(tab => tab.locator('a[href="/datamine/multype/guide/"]').first());
  const animations = () => Promise.all(links.map(link =>
    link.evaluate(el => getComputedStyle(el, "::before").animationName !== "none")
  ));
  await page.goto("/datamine/multype/", { waitUntil: "domcontentloaded" });
  await calculator.goto("/tools/multiplier/", { waitUntil: "domcontentloaded" });
  await expect.poll(animations, { timeout: 45_000 }).toEqual([true, true]);
  const popup = calculator.waitForEvent("popup");
  await links[1]!.click();
  await (await popup).close();
  await expect.poll(animations).toEqual([false, false]);
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(links[0]!).toBeVisible();
  expect(await animations()).toEqual([false, false]);
});

for (const locale of ["en", "ru"] as const) {
  for (const width of [1440, 390, 320]) {
    test(`Multype guide restored: ${locale}, ${width}px`, async ({ page, context, baseURL }) => {
      await context.addCookies([{ name: "tof_locale", value: locale, url: baseURL! }]);
      await page.setViewportSize({ width, height: 1000 });
      const response = await page.goto("/datamine/multype/guide/", {
        waitUntil: "domcontentloaded",
      });
      expect(response?.status()).toBe(200);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(
        locale === "ru" ? "Стаки баффов и множители" : "Buff Stacking & Multipliers",
      );
      await expect(page).toHaveTitle(
        locale === "ru"
          ? "Гайд по Multype | ToF Hub"
          : "Multype guide | ToF Hub",
      );
      const example = page.locator('[data-example-key="couant"]');
      const lesson = page.locator('#tables');
      const outcomes = lesson.locator('[aria-live] b');
      await expect(outcomes).toHaveText(["120", "121", "110"]);
      await lesson.getByRole("combobox", { name: "B" }).selectOption("20");
      await expect(outcomes).toHaveText(["130", "132", "120"]);
      await expect(async () => {
        await example.click();
        await expect(example).toHaveAttribute("aria-pressed", "true", { timeout: 1000 });
      }).toPass();
      await expect(page.locator("[data-pair-sub-name]")).toHaveText(locale === "ru" ? "Нормал" : "Normal");
      await expect(page.locator("[data-pair-datamined-values]")).toHaveText(
        "Buff_Artifact_SSR012_DamageUp",
      );
      await expect(page.locator("[data-pair-renamed-values]")).toHaveText("Type Count");
      const board = page.locator(".guide-multype-board.multype-main");
      const raw = board.locator('[data-guide-board-mode="datamined"]');
      await raw.focus();
      await raw.press("Enter");
      await expect(raw).toHaveAttribute("aria-pressed", "true");
      await expect(board).toContainText("ModuleExtraType_CardPassive");
      await expect(board).toContainText("Buff_Matrix_SSR88");
      await board.locator('[data-guide-board-mode="renamed"]').click();
      await expect(board).toContainText("Asuka 4pc");
      const toc = width > 1060 ? page.locator(".guide-sidebar") : page.locator(".guide-inline-toc");
      const link = toc.locator('a[href="#simplified"]');
      await link.focus();
      await link.press("Enter");
      await expect(page).toHaveURL(/#simplified$/);
      await expect(page.locator("#simplified h2")).toBeInViewport();
      await expect(page.locator("#simplified")).toContainText(
        locale === "ru" ? "Fusion заменяет обе части тяжёлой раны" : "Fusion replaces both parts of Grievous",
      );
      await expect(link).toHaveAttribute("aria-current", "location");
      await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
      const current = toc.locator('a[aria-current="location"]');
      await expect(current).toHaveAttribute("href", "#disclaimer");
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
      await expect(current).toHaveAttribute("href", "#overview");
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      );
      await expect(page.locator('main a[href="/datamine/multype/"]').first()).toBeAttached();
    });
  }
}
