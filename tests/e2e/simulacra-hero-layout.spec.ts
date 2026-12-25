import { expect, test } from '@playwright/test';

test('long translated stats stay beside the character name in a narrow hero card', async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: 'tof_locale', value: 'de', url: baseURL! }]);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/info/simulacra/?server=gacha&char=gefion', { waitUntil: 'domcontentloaded' });
  const header = page.locator('[class*="simCharHeroHeader"]');
  const name = header.getByRole('heading', { name: 'Gefion' });
  await expect(name).toBeVisible();
  await expect(header).toContainText('Zerschmettern');
  await expect(header).toContainText('Aufladung');
  await page.evaluate(() => document.fonts.ready.then(() => true));

  for (const width of [320, 375, 390, 450, 1200, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    const layout = await header.evaluate(element => {
      const heading = element.querySelector('h2')!;
      const range = document.createRange();
      range.selectNodeContents(heading);
      const title = heading.getBoundingClientRect();
      const [left, right] = Array.from(element.querySelector('[class*="simHeroPrimaryStats"]')!.children,
        node => node.getBoundingClientRect());
      const bounds = element.getBoundingClientRect();
      return {
        nameLines: range.getClientRects().length,
        sameRow: title.bottom > left.top && title.top < left.bottom && Math.abs(left.top - right.top) < 1,
        inside: title.left >= bounds.left - 1 && title.right <= left.left && left.right <= right.left + 1 && right.right <= bounds.right + 1,
      };
    });
    expect(layout, `viewport ${width}px`).toEqual({ nameLines: 1, sameRow: true, inside: true });
  }
});
