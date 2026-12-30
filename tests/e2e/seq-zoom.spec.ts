import {test, expect} from '@playwright/test';

test.use({hasTouch:true, viewport:{width:390, height:844}});

test('Sequential charts support keyboard zoom, touch panning and focus return', async ({page, context, baseURL}) => {
  test.setTimeout(150000);
  await context.addCookies([{name:'tof_locale', value:'ru', url:baseURL!}]);
  await page.goto('/datamine/seq/', {waitUntil:'domcontentloaded'});
  await expect(page.getByRole('button', {name:'Последние 20'})).toBeVisible();
  await expect(page.getByRole('button', {name:'Gacha', exact:true})).toBeEnabled({timeout:90000});
  const stage = page.locator('tbody tr').filter({has:page.locator('td:first-child strong', {hasText:/^38$/})});
  await expect(stage.locator('td').last()).toHaveText('−40 секунд боя');
  const portrait = stage.getByRole('button').first();
  await portrait.scrollIntoViewIfNeeded();
  await portrait.focus();
  const scrollY = await page.evaluate(() => window.scrollY);
  await portrait.press('Enter');
  const viewer = page.getByRole('dialog');
  for (const format of ['WebP', 'PNG']) {
    const button = viewer.getByRole('button', {name:'Скачать ' + format, exact:true});
    await expect(button).toBeVisible();
    const download = page.waitForEvent('download', {timeout:15000});
    await button.click();
    expect((await download).suggestedFilename()).toMatch(new RegExp('\\.' + format + '$', 'i'));
  }
  expect(await page.evaluate(() => window.scrollY)).toBe(scrollY);
  await page.keyboard.press('Escape');
  await expect(viewer).toHaveCount(0);
  await expect(portrait).toBeFocused();
  expect(await page.evaluate(() => window.scrollY)).toBe(scrollY);
  const charts = page.locator('main [role="button"][aria-haspopup="dialog"]');
  await expect(charts).toHaveCount(3);
  const dialog = page.getByRole('dialog');
  for (const [index, chart] of (await charts.all()).entries()) {
    await chart.press(index === 1 ? 'Space' : 'Enter');
    await expect(dialog).toBeVisible();
    const reset = dialog.getByRole('button', {name:'100%'});
    await expect(reset).toBeFocused();
    const canvas = dialog.locator('svg[viewBox="0 0 1800 760"]').locator('..');
    await expect(canvas).not.toHaveCSS('transform','matrix(1, 0, 0, 1, 0, 0)');
    await reset.click();
    await page.keyboard.press('+');
    await expect(canvas).toHaveCSS('transform', 'matrix(1.25, 0, 0, 1.25, 0, 0)');
    if (index === 0) {
      const bounds = (await canvas.boundingBox())!;
      const x = bounds.x + bounds.width/2, y = bounds.y + bounds.height/2;
      const session = await context.newCDPSession(page);
      await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
      await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+48,y}]});
      await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      await session.detach();
      await expect(canvas).not.toHaveCSS('transform', 'matrix(1.25, 0, 0, 1.25, 0, 0)');
      await reset.click();
      await expect(canvas).toHaveCSS('transform','matrix(1, 0, 0, 1, 0, 0)');
    }
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(chart).toBeFocused();
  }
});
