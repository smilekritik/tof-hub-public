import { expect, test } from '@playwright/test';

test('partial Simulacra profile keeps its summary and retries only the missing details', async ({ page }) => {
  test.setTimeout(90_000);
  let unavailable = true;
  await page.route(url => url.pathname.replace(/\/$/, '') === '/api/game-data/simulacra/gefion', route =>
    unavailable ? route.fulfill({ status: 503, body: '' }) : route.continue(),
  );
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/info/simulacra/?server=gacha', { waitUntil: 'domcontentloaded' });

  const search = page.locator('.sim-search-input');
  await expect(async () => {
    await search.fill('');
    await search.fill('Gefion');
    await expect(page.locator('[id^="sim-card-"]')).toHaveCount(1, { timeout: 1500 });
  }).toPass({ timeout: 30_000 });
  await page.locator('#sim-card-gefion').click();

  const summary = page.locator('#sim-char-hero');
  const notice = page.locator('main').getByRole('alert').filter({ has: page.getByRole('button', { name: 'Retry' }) });
  const retry = notice.getByRole('button', { name: 'Retry' });
  await expect(summary).toContainText('Gefion');
  await expect(notice.getByRole('heading')).toHaveText('Character details unavailable');
  await expect(page.locator('#sim-skill-level-slider')).toHaveCount(0);

  const desktopSummary = (await summary.boundingBox())!;
  const desktopNotice = (await notice.boundingBox())!;
  expect(desktopNotice.x).toBeGreaterThanOrEqual(desktopSummary.x + desktopSummary.width);
  expect(Math.abs(desktopNotice.y - desktopSummary.y)).toBeLessThan(2);

  await page.setViewportSize({ width: 390, height: 844 });
  const phoneNotice = (await notice.boundingBox())!;
  expect(phoneNotice.y + phoneNotice.height).toBeLessThanOrEqual((await summary.boundingBox())!.y);
  expect(phoneNotice.x + phoneNotice.width).toBeLessThanOrEqual(390);

  unavailable = false;
  await retry.focus();
  const [response] = await Promise.all([
    page.waitForResponse(r => /\/api\/game-data\/simulacra\/gefion\/?\?/.test(r.url()) && r.status() === 200, { timeout: 30_000 }),
    retry.press('Enter'),
  ]);
  expect((await response.json()).id).toBe('gefion');
  await expect(page.locator('#sim-skill-level-slider')).toBeVisible();
  await expect(notice).toHaveCount(0);
  await expect(summary).toContainText('Gefion');
  await expect(page).toHaveURL(/char=gefion/);
});
