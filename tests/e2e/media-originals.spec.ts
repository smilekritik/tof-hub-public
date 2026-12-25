import { expect, test } from '@playwright/test';
import fs from 'node:fs';

for (const locale of ['en', 'ru'] as const) {
  test(`Arts uses WebP until an explicit original request (${locale})`, async ({ page, context, baseURL }) => {
    await context.addCookies([{name: 'tof_locale', value: locale, url: baseURL!}]);
    await page.setViewportSize({width: 390, height: 700});
    const dataset = await page.request.get('/game-data/en/arts.json');
    expect(dataset.ok()).toBe(true);
    const data = await dataset.json();
    const art = data.items.find((item: {webpUrl?: string; pngUrl?: string}) => item.webpUrl && item.pngUrl);
    expect(art).toBeTruthy();

    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1sAAAAASUVORK5CYII=', 'base64');
    let originals = 0;
    await page.route('**/game-assets/png/**', async route => {
      originals += 1;
      if (originals === 1) return route.fulfill({status: 503, body: 'Unavailable'});
      if (originals === 2) return route.fulfill({status: 404, body: 'Missing original'});
      return route.fulfill({status: 200, contentType: 'image/png', body: png});
    });
    await page.goto(`/info/arts/?lang=${locale}&art=${encodeURIComponent(art.id)}`);
    const dialog = page.getByRole('dialog');
    const image = () => dialog.locator('img[src*=".webp"]:visible').first();
    await expect(dialog).toBeVisible();
    await expect.poll(() => image().evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);
    expect(originals).toBe(0);

    const download = dialog.getByRole('button', {name: locale === 'ru' ? 'Скачать PNG' : 'Download PNG', exact: true});
    await download.click();
    await expect(dialog.getByRole('status')).toContainText(locale === 'ru' ? 'временно недоступен' : 'temporarily unavailable');
    await expect(image()).toBeVisible();

    const original = dialog.getByRole('button', {name: locale === 'ru' ? 'Посмотреть оригинал PNG' : 'View original PNG', exact: true});
    await original.click();
    await expect(dialog.getByRole('status')).toContainText(locale === 'ru' ? 'Оригинал PNG недоступен.' : 'Original PNG is unavailable.');
    await expect(image()).toBeVisible();

    const [saved] = await Promise.all([page.waitForEvent('download'), download.click()]);
    expect(saved.suggestedFilename()).toMatch(/\.png$/);
    expect(fs.readFileSync((await saved.path())!)).toEqual(png);
    expect(originals).toBe(3);
    await expect(image()).toBeVisible();
    await page.keyboard.press('ArrowRight');
    expect(originals).toBe(3);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
  });
}
