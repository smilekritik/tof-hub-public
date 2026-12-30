import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

for (const width of [1920, 390]) {
  test(`FCE roster shows Taotie and uses the available width at ${width}px`, async ({page}) => {
    await page.setViewportSize({width, height: 900});
    await page.goto('/datamine/fce/?boss=boss-hum-055');
    const roster = page.locator('#bosses nav');
    const selected = roster.locator('button[aria-pressed="true"]');
    await expect(selected).toHaveAttribute('title', /Taotie/);
    const icon = selected.locator('img');
    await expect(icon).toHaveAttribute('src', /\/bigboss024\.thumb\.webp$/);
    await expect.poll(() => icon.evaluate(el => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    await expect(icon).toBeVisible();

    // Desktop labels share the full row; on phones only the roster may scroll.
    const bounds = await roster.evaluate(el => {
      const rect = el.getBoundingClientRect();
      const pageWidth = document.documentElement.clientWidth;
      return {left: rect.left, right: pageWidth - rect.right,
        overflows: el.scrollWidth > el.clientWidth, pageOverflows: document.documentElement.scrollWidth > pageWidth};
    });
    expect(bounds.left).toBeGreaterThanOrEqual(0);
    expect(bounds.right).toBeGreaterThanOrEqual(0);
    expect(bounds.left).toBeLessThanOrEqual(32);
    expect(bounds.right).toBeLessThanOrEqual(32);
    expect(bounds.overflows).toBe(width === 390);
    expect(bounds.pageOverflows).toBe(false);
    await expect.poll(() => roster.locator('img').evaluateAll(images => images.filter(image => !(image as HTMLImageElement).naturalWidth).length)).toBe(0);
  });
}

test('FCE shows the verified last phase for Laurent and does not invent missing stats', async ({page}) => {
  await page.setViewportSize({width: 1440, height: 900});
  const {standard} = JSON.parse(readFileSync('apps/web/public/game-data/fce-cards.json', 'utf8'));
  const laurent = standard.find((boss: {slug: string}) => boss.slug === 'laurent');
  const taotie = standard.find((boss: {slug: string}) => boss.slug === 'boss-hum-055');
  expect(laurent.last_phase.phase).toBe(5);
  const stats = laurent.last_phase;
  await page.goto('/datamine/fce/?boss=laurent');
  const plate = page.locator('ul[aria-label="Laurent"]');
  await expect(plate).toContainText('Phase 5');
  const hp = stats.fields.MaxHealth;
  const hpLabel = hp >= 1e12 ? Number((hp / 1e12).toFixed(2)) + ' T' : Number((hp / 1e9).toFixed(2)) + ' G';
  await expect(plate.getByTitle(hp.toLocaleString('en-US'))).toContainText(hpLabel);
  await expect(plate).toContainText(String(Number(stats.derived.resistPct.physical.toFixed(1))) + '%');
  await expect(plate).toContainText(String(Number(stats.derived.finalCritDefPct.toFixed(1))) + '%');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('tof_fce_last_boss_standard'))).toBe('laurent');
  await page.getByRole('button', {name: 'Hide stats'}).click();
  await expect(plate).toHaveCount(0);
  await page.getByRole('button', {name: 'Show stats'}).click();
  await expect(plate).toBeVisible();

  await page.goto('/datamine/fce/?boss=boss-hum-055');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('tof_fce_last_boss_standard'))).toBe('boss-hum-055');
  const taotiePlate = page.locator('ul[aria-label="Darkness: Taotie"]');
  if (taotie.last_phase) {
    await expect(taotiePlate).toContainText('Phase ' + taotie.last_phase.phase);
  } else {
    await expect(taotiePlate).toHaveCount(0);
    await expect(page.getByRole('button', {name: 'Hide stats'})).toHaveCount(0);
  }
});

for (const width of [1440, 390]) {
  test(`MMO FCE shows base values for the exact final wave at ${width}px`, async ({page}) => {
    await page.setViewportSize({width,height:900});
    await page.goto('/datamine/fce/?mode=mmo&boss=s3-gu-chen#gu-chen', {waitUntil:'domcontentloaded'});
    await expect(async () => {
      await page.getByRole('button', {name:'Chaos Armor Level 29'}).click();
      await expect(page.locator('article ul[aria-label="Chaos Armor"]')).toBeVisible({timeout:1000});
    }).toPass({timeout:15000});
    await page.getByRole('button', {name:'Gu Chen Level 83'}).click();
    const {mmo} = JSON.parse(readFileSync('apps/web/public/game-data/fce-cards.json','utf8'));
    const boss = mmo.find((row:{slug:string}) => row.slug === 's3-gu-chen');
    const stats = boss.mmo_last_phase;
    expect(stats.rowId).toBe('Boss_hum_060_5');
    const plate = page.locator('article ul[aria-label="Gu Chen"]');
    await expect(plate).toContainText('Phase 5');
    await expect(plate).toContainText('Base HP');
    await expect(plate).toContainText('Base DEF');
    await expect(plate).toContainText('19%');
    await expect(plate.locator('li[title="12,731,288,000"]')).toHaveCount(1);
    await expect(plate.locator('li[title="10,847.046"]')).toHaveCount(1);
    expect(await plate.evaluate(el => {
      const bounds=el.closest('article')!.getBoundingClientRect();
      return Array.from(el.children).every(child => {
        const r=child.getBoundingClientRect();
        return r.left >= bounds.left && r.right <= bounds.right && r.bottom <= bounds.bottom;
      });
    })).toBe(true);
    await expect(page.getByRole('button', {name:'Gu Chen Level 83'})).toHaveAttribute('aria-pressed','true');
    await page.getByRole('button',{name:'Hide stats'}).click();
    await expect(plate).toHaveCount(0);
    await page.getByRole('button',{name:'Show stats'}).click();
    await expect(plate).toBeVisible();
  });
}
