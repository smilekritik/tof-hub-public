import { expect, test } from '@playwright/test';

test('OoW keeps the URL season visible on reload before hydration', async ({page}) => {
  // Leave streamed HTML and CSS intact but prevent React from fixing a misplaced rail.
  await page.route('**/_next/static/**/*.js', route => route.abort());
  await page.setViewportSize({width: 1920, height: 929});
  await page.goto('/datamine/oow/?s=25&tab=charts');
  const current = page.locator('[data-season-pill="25"][aria-current="true"]');
  await expect(current).toBeInViewport({ratio: 0.99});
  await current.evaluate(item => { item.parentElement!.scrollTop = 0; });
  await page.reload();
  await expect(current).toBeInViewport({ratio: 0.99});
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test('OoW follows the selected season when the rail switches direction', async ({page}) => {
  await page.setViewportSize({width: 1440, height: 900});
  await page.goto('/datamine/oow/?s=23');
  const current = page.locator('[data-season-pill="23"][aria-current="true"]');
  await expect(current).toBeInViewport();
  await page.setViewportSize({width: 412, height: 850});
  await expect(current).toBeInViewport({ratio: 0.99});
  await page.reload();
  await expect(current).toBeInViewport({ratio: 0.99});
  await page.setViewportSize({width: 1440, height: 900});
  await expect(current).toBeInViewport({ratio: 0.99});
});
