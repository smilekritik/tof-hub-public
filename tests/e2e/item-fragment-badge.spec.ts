import { expect, test } from '@playwright/test';

const texture = 'Hotta/Content/Resources/UI/bag/FragmentImage';
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1sAAAAASUVORK5CYII=', 'base64');

for (const missing of [[], ['webp'], ['webp', 'png']] as readonly string[][]) {
  test(`item fragment badge remains visible when ${missing.join(' and ') || 'neither format'} is missing`, async ({page, context, baseURL}) => {
    test.setTimeout(90000);
    await context.addCookies([{name: 'tof_locale', value: 'en', url: baseURL!}]);
    for (const format of ['webp', 'png']) {
      await page.route(`**/game-assets/${format}/${texture}.${format}`, route =>
        route.fulfill(missing.includes(format) ? {status: 404} : {status: 200, contentType: 'image/png', body: png}));
    }
    await page.goto('/datamine/items/?mode=mmo&q=frag_MMOWeapon_Berry_Phy', {waitUntil: 'domcontentloaded'});
    const badge = page.getByRole('img', {name: 'Shard Item', exact: true}).first();
    await expect(badge).toBeVisible();
    const image = badge.locator('img');
    if (missing.length === 2) {
      await expect(image).toHaveCount(0);
      await expect(badge.locator('svg')).toBeVisible();
    } else {
      await expect(image).toBeVisible();
      await expect(image).toHaveAttribute('src', missing.length ? /FragmentImage\.png$/ : /FragmentImage\.webp$/);
      await expect(badge.locator('svg')).toHaveCount(0);
    }
  });
}
