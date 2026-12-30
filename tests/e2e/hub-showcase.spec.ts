import { test, expect } from '@playwright/test';

test('Tools previews the calculator’s default squad without saving a build', async ({page}) => {
  test.setTimeout(120000);
  await page.goto('/tools/#multiplier', {waitUntil: 'domcontentloaded'});
  const preview = page.locator('[data-hub-card="multiplier"]');
  const totals = preview.locator('dd');
  await expect(totals).toHaveCount(3, {timeout: 45000});
  const initial = await totals.allTextContents();
  const weapons = preview.locator('li small');
  await expect(weapons).toHaveCount(12);
  const firstSquad = await weapons.allTextContents();
  expect(firstSquad.some(value => value.includes('%'))).toBe(true);
  await expect(preview.locator('li > b').filter({hasText: '%'})).toHaveCount(3);
  expect(parseFloat(initial[2])).toBeCloseTo((Number(initial[1].slice(1)) / Number(initial[0].slice(1)) - 1) * 100, 0);
  await preview.locator('button[aria-pressed]').nth(1).click();
  await expect(totals.last()).not.toHaveText(initial[2]);
  expect(await weapons.allTextContents()).not.toEqual(firstSquad);
  expect(await page.evaluate(() => localStorage.getItem('tof-multiplier-v1'))).toBeNull();
  await preview.locator('a[href="/tools/multiplier/"]').click();
  const result = page.locator('#result');
  await expect(result).toBeVisible({timeout: 45000});
  const values = (await result.innerText()).replace(/\s/g, '');
  for (const factor of initial.slice(0, 2)) expect(values).toContain(factor);
});

for (const locale of ['en', 'ru'] as const) for (const width of [1440, 390]) {
  test(`A2 hubs keep every preview, keyboard navigation and deep links: ${locale}, ${width}`, async ({ page, context, baseURL }) => {
    test.setTimeout(240000);
    await context.addCookies([{ name: 'tof_locale', value: locale, url: baseURL! }]);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width, height: 900 });
    let sharedStage: {x: number; width: number} | null = null;
    for (const [route, count] of [['info', 7], ['tools', 7], ['datamine', 8]] as const) {
      await page.goto(`/${route}/`, { waitUntil: 'domcontentloaded' });
      const tabs = page.locator('[data-section-hub] [role=tablist]').first().getByRole('tab');
      await expect(tabs).toHaveCount(count);
      const stage = page.locator('[data-section-hub]').getByRole('tabpanel').first();
      const geometry = await stage.boundingBox();
      expect(geometry).not.toBeNull();
      const currentStage = {x: geometry!.x, width: geometry!.width};
      // Info keeps its separately approved compact mobile frame; Tools and
      // Datamine use the shared mobile frame. Desktop all three must align.
      if (width > 880 || route !== 'info') {
        if (sharedStage) {
          expect(Math.abs(currentStage.x - sharedStage.x)).toBeLessThanOrEqual(1);
          expect(Math.abs(currentStage.width - sharedStage.width)).toBeLessThanOrEqual(1);
        } else sharedStage = currentStage;
      }
      for (let index = 0; index < count; index++) {
        const tab = tabs.nth(index);
        await expect(async () => {
          await tab.click();
          await expect(tab).toHaveAttribute('aria-selected', 'true', { timeout: 1000 });
        }).toPass({ timeout: 30000 });
        const panel = page.locator('[data-section-hub]').getByRole('tabpanel').first();
        await expect(panel).toBeVisible();
        const panelGeometry = await panel.boundingBox();
        expect(panelGeometry).not.toBeNull();
        expect(Math.abs(panelGeometry!.x - currentStage.x)).toBeLessThanOrEqual(1);
        expect(Math.abs(panelGeometry!.width - currentStage.width)).toBeLessThanOrEqual(1);
        await expect(panel.getByRole('heading', { level: 2 }).first()).toBeVisible();
        const action = panel.locator(`a[href^="/${route}/"]`).last();
        await expect(action).toBeVisible();
        expect(await action.getAttribute('href')).not.toMatch(/localhost|127\.0\.0\.1|\/ignore\/|file:/);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      }
      await tabs.last().focus();
      await page.keyboard.press('Home');
      await expect(tabs.first()).toHaveAttribute('aria-selected', 'true');
      await page.keyboard.press('End');
      await expect(tabs.last()).toHaveAttribute('aria-selected', 'true');
      await expect(page.locator('[data-autoplay]')).toHaveAttribute('data-autoplay', 'off');
    }
    await page.goto('/info/#matrices', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('[data-section-hub] [role=tablist]').first().getByRole('tab').nth(1)).toHaveAttribute('aria-selected', 'true');
  });
}

test('A2 autoplay advances after three seconds and holds after interaction', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/info/', { waitUntil: 'domcontentloaded' });
  const tabs = page.locator('[data-section-hub] [role=tablist]').first().getByRole('tab');
  const playbar = page.locator('[data-autoplay]');
  await expect(playbar).toHaveAttribute('data-autoplay', 'running');
  // The server already renders "running". Wait for the first live frame before freezing time.
  await expect(playbar.locator('i')).toHaveAttribute('style', /scaleX\(/);
  await page.clock.install();
  await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now()) + 5000));
  // Advance mocked time explicitly. Programmatic clicks avoid Playwright's own
  // actionability animation checks while the page clock is paused; the other
  // cases exercise real pointer and keyboard navigation.
  const toggle = playbar.getByRole('button');
  await toggle.evaluate(button => (button as HTMLButtonElement).click());
  await expect(playbar).toHaveAttribute('data-autoplay', 'off');
  await toggle.evaluate(button => (button as HTMLButtonElement).click());
  await expect(playbar).toHaveAttribute('data-autoplay', 'running');
  const selected = await tabs.evaluateAll(nodes => nodes.findIndex(node => node.getAttribute('aria-selected') === 'true'));
  expect(selected).toBeGreaterThanOrEqual(0);
  await page.clock.runFor(2900);
  await expect(tabs.nth(selected)).toHaveAttribute('aria-selected', 'true');
  // Allow the 3s deadline plus the bounded (750ms) destination-art preparation.
  await page.clock.runFor(1000);
  await expect(tabs.nth((selected + 1) % 7)).toHaveAttribute('aria-selected', 'true');
  await tabs.nth(2).evaluate(button => (button as HTMLButtonElement).click());
  await expect(playbar).toHaveAttribute('data-autoplay', 'waiting');
  // Observe the actual commit to within one 50ms tick, not an assumed click time.
  for (let elapsed = 0; elapsed < 1000 && await tabs.nth(2).getAttribute('aria-selected') !== 'true'; elapsed += 50) {
    await page.clock.runFor(50);
  }
  await expect(tabs.nth(2)).toHaveAttribute('aria-selected', 'true');
  await page.clock.runFor(29800);
  await expect(tabs.nth(2)).toHaveAttribute('aria-selected', 'true');
  await page.clock.runFor(1200);
  await expect(tabs.nth(3)).toHaveAttribute('aria-selected', 'true');
});

// A cold preview must not replace the visible panel with a spinner. The later
// selection may supersede it, and returning to a warm preview reuses cached data.
test('Datamine prepares a cold preview without blanking the current panel', async ({ page }) => {
  test.setTimeout(120000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  let requests = 0;
  let releaseRequest: () => void = () => undefined;
  const held = new Promise<void>(resolve => { releaseRequest = resolve; });
  await page.route('**/api/datamine/floor-preview/bygone/**', async route => {
    requests++;
    await held;
    await route.continue();
  });
  try {
    await page.goto('/datamine/', { waitUntil: 'domcontentloaded' });
    const tabs = page.locator('[data-section-hub] [role=tablist]').first().getByRole('tab');
    const oow = tabs.nth(0);
    const bygone = tabs.nth(2);
    const panel = page.locator('[data-section-hub]').getByRole('tabpanel').first();
    await expect(oow).toHaveAttribute('aria-selected', 'true');
    const before = await panel.boundingBox();
    expect(before).not.toBeNull();
    await bygone.click();
    await expect(bygone).toHaveAttribute('aria-busy', 'true');
    await expect.poll(() => requests).toBeGreaterThan(0);
    await expect(oow).toHaveAttribute('aria-selected', 'true');
    expect(await panel.boundingBox()).toEqual(before);
    await oow.click();
    await expect(bygone).not.toHaveAttribute('aria-busy', 'true');
    await expect(oow).toHaveAttribute('aria-selected', 'true');
    releaseRequest();
    await expect(oow).toHaveAttribute('aria-selected', 'true');
    await bygone.click();
    await expect(bygone).toHaveAttribute('aria-selected', 'true', { timeout: 30000 });
    await expect(bygone).not.toHaveAttribute('aria-busy', 'true');
    const coldRequests = requests;
    expect(coldRequests).toBeGreaterThan(0);
    await oow.click();
    await expect(oow).toHaveAttribute('aria-selected', 'true');
    await bygone.click();
    await expect(bygone).toHaveAttribute('aria-selected', 'true');
    expect(requests).toBe(coldRequests);
  } finally { releaseRequest(); }
});
