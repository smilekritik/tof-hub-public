import {expect, test, type Locator, type Page} from '@playwright/test';

test.use({hasTouch: true, isMobile: true, viewport: {width: 390, height: 844}});
test.setTimeout(150_000);

async function pinch(page: Page, view: Locator, outward: boolean) {
  await view.evaluate(node => node.scrollIntoView({block: 'center'}));
  const box = (await view.boundingBox())!;
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  const session = await page.context().newCDPSession(page);
  const distances = [48, 60, 72, 84, 96];
  if (!outward) distances.reverse();
  try {
    for (const [i, distance] of distances.entries()) {
      await session.send('Input.dispatchTouchEvent', {
        type: i === 0 ? 'touchStart' : 'touchMove',
        touchPoints: [{x: x - distance, y, id: 1}, {x: x + distance, y, id: 2}],
      });
    }
    await session.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
  } finally {
    await session.detach();
  }
  expect(await page.evaluate(() => window.visualViewport?.scale)).toBeCloseTo(1);
}

test('Multype pinches around a scrolled position without opening a card or zooming the page', async ({page}) => {
  await page.goto('/datamine/multype/', {waitUntil: 'domcontentloaded'});
  const view = page.locator('#table');
  const scale = page.getByRole('group', {name: 'Table scale'});
  await expect(view.locator('[aria-haspopup="dialog"]').first()).toBeVisible({timeout:60_000});
  // Wait for interactive controls before sending native touch events to the server-rendered grid.
  await expect(async () => {
    await scale.getByRole('button', {name:'Zoom in', exact:true}).click();
    await expect(scale).toContainText('110%', {timeout: 1000});
  }).toPass({timeout: 40_000});
  await scale.getByText('110%').click();
  await view.evaluate(node => {node.scrollLeft = 720; node.scrollTop = 170;});
  await pinch(page, view, true);
  await expect(scale).toContainText('200%');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(await view.evaluate(node => node.scrollLeft)).toBeGreaterThan(1440);
  await pinch(page, view, false);
  await expect(scale).toContainText('100%');
  const offsets = await view.evaluate(node => [node.scrollLeft, node.scrollTop]);
  expect(Math.abs(offsets[0] - 720)).toBeLessThan(3);
  expect(Math.abs(offsets[1] - 170)).toBeLessThan(3);
  await view.locator('[aria-haspopup="dialog"]').first().tap();
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('the team table zooms inside its own dialog', async ({page}) => {
  await page.goto('/tools/multiplier/', {waitUntil:'domcontentloaded'});
  await page.getByRole('button', {name:'Multiplier table', exact:true}).click({timeout:90_000});
  const view = page.getByRole('dialog').getByRole('region');
  const width = await view.evaluate(node => node.scrollWidth);
  await pinch(page, view, true);
  await expect.poll(() => view.evaluate(node => node.scrollWidth)).toBeGreaterThan(width * 1.8);
  await expect(page.getByRole('dialog')).toHaveCount(1);
  const card = view.locator('button[aria-haspopup="dialog"]').first();
  await card.tap();
  await expect(page.locator('[inert] [role="region"][aria-label="Multiplier table"]')).toHaveCount(1);
  await expect(page.getByRole('dialog').last()).toContainText('Source buff files');
  await page.keyboard.press('Escape');
  await expect(card).toBeFocused();
});

test('Brainfield zoom keeps the selected neuron', async ({page}) => {
  await page.goto('/datamine/handbook/?server=mmo#brainfield', {waitUntil:'domcontentloaded'});
  const view = page.getByRole('region', {name:/Neuron graph/});
  const selected = view.locator('button[aria-pressed="true"]');
  await expect(selected).toBeVisible({timeout:60_000});
  const name = await selected.getAttribute('aria-label');
  const size = (await selected.boundingBox())!.width;
  await pinch(page, view, true);
  await expect.poll(async () => (await selected.boundingBox())!.width).toBeGreaterThan(size * 1.8);
  expect(await selected.getAttribute('aria-label')).toBe(name);
});

for (const route of ['bygone', 'seq']) {
  test(`${route} chart follows two fingers after reset`, async ({page}) => {
    await page.goto('/datamine/' + route + '/', {waitUntil:'domcontentloaded'});
    const trigger = route === 'bygone' ? page.locator('main canvas').first()
      : page.locator('main [role="button"][aria-haspopup="dialog"]').first();
    const dialog = page.getByRole('dialog');
    await expect(async () => {
      await trigger.click();
      await expect(dialog).toBeVisible({timeout:1500});
    }).toPass({timeout:60_000});
    await dialog.getByRole('button', {name:'100%'}).click();
    const wrap = dialog.locator('canvas, svg[viewBox="0 0 1800 760"]').first().locator('..');
    await pinch(page, wrap.locator('..'), true);
    await expect.poll(() => wrap.evaluate(node => new DOMMatrix(getComputedStyle(node).transform).a)).toBeCloseTo(2);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
  });
}
