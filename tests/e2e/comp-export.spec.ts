import {test,expect} from '@playwright/test';
import {readFileSync} from 'node:fs';

test('named local teams survive reload and keep saved data separate from edits and share links', async ({page}) => {
  await page.goto('/tools/comp/');
  const sidebar = page.getByTestId('comp-page').locator('aside');
  const player = page.getByRole('textbox', {name: 'Player 1 name', exact: true});
  const name = sidebar.getByRole('textbox', {name: 'Team name'});
  const button = (label: string) => sidebar.getByRole('button', {name: label, exact: true});
  const confirm = (label: string) => page.getByRole('dialog').getByRole('button', {name: label, exact: true}).click();
  const avatar = page.locator('[class*="traitAvatar"]').first();
  const upload = async (buffer: Buffer) => {
    await avatar.press('Enter');
    await page.getByRole('dialog').locator('input[type="file"]').setInputFiles({
      name: 'portrait.png', mimeType: 'image/png', buffer,
    });
    await expect(avatar.locator('img')).toHaveAttribute('src', 'data:image/png;base64,' + buffer.toString('base64'));
  };
  const portrait = await avatar.screenshot();
  const other = await page.locator('[class*="traitAvatar"]').nth(1).screenshot();
  await upload(portrait);
  await player.fill('Shiro');
  await expect(page).toHaveURL(/\?c=.+/);
  await name.fill('  Raid  ');
  const url = page.url();
  await name.press('Enter');
  await expect(button('Open · Raid')).toBeVisible();
  expect(page.url()).toBe(url);
  await upload(other);
  await player.fill('Fiona');
  await button('Rename · Raid').click();
  await name.fill('Мой рейд');
  await name.press('Enter');
  await expect(button('Open · Мой рейд')).toBeVisible();
  await page.reload();
  await expect(player).toHaveValue('Fiona');
  await button('Open · Мой рейд').click();
  await confirm('Open');
  await expect(player).toHaveValue('Shiro');
  await expect(avatar.locator('img')).toHaveAttribute('src', 'data:image/png;base64,' + portrait.toString('base64'));
  await player.fill('Lin');
  await name.fill('МОЙ РЕЙД');
  await name.press('Enter');
  await confirm('Overwrite');
  await expect(name).toHaveValue('');
  await expect(sidebar.getByRole('listitem')).toHaveCount(1);
  await button('MMO').click();
  await expect(button('MMO')).toHaveAttribute('aria-pressed', 'true');
  await button('Open · Мой рейд').click();
  await confirm('Open');
  await expect(button('Standard')).toHaveAttribute('aria-pressed', 'true');
  await expect(player).toHaveValue('Lin');
  await button('Delete · Мой рейд').click();
  await confirm('Cancel');
  await button('Delete · Мой рейд').click();
  await confirm('Delete');
  await expect(button('Open · Мой рейд')).toHaveCount(0);
  await expect(player).toHaveValue('Lin');
});

test('shared MMO weapon picker matches the Info MMO roster and release order',async({page})=>{
  test.setTimeout(90000);
  await page.goto('/info/simulacra/?server=mmo',{waitUntil:'domcontentloaded'});
  const cards=page.locator('[id^="sim-card-"][data-id]');
  await expect(cards.first()).toBeVisible();
  const expected=await cards.evaluateAll(items=>items.map(item=>item.getAttribute('data-id')));
  expect(expected[0]).toBe('salidy-mmo');
  await page.goto('/tools/comp/?c=G17JfZ28KSfYCsdU4Bt7xLLOVO8hEro9QnqHl6AujdcmLX6eMpesHFOtx6727VSd98dEENaH7oZCgLqfhp5SHu4FsJdOgLwqbwLhyCCn9c0EAIyDxTB1B7R9IwEjtCMVct9XsmUuVSovLokzExNIe7psWOu1VLFDR7zdxRgfmAkHUXStbb5T2qXuD3wj6XCF4YjrXtlqWCvZh1yuVdlpzipUulaNkDgVYFtqt7RcMSIR7fuU9Nj7foR7VdpXazyXBzsH7FQnzvT6NNKxf5CrgcxwluEohkdZgDuwTjVzVoSDl8q2ftZqdTs0KOcfEx94Ye7pvgOHkBngtgRK7CELQFUDEBrfiJ0gIX5M86fIH68',{waitUntil:'domcontentloaded'});
  await expect(page.getByRole('button',{name:'MMO',exact:true})).toHaveAttribute('aria-pressed','true');
  const row=page.getByRole('row').filter({has:page.getByRole('textbox',{name:/^(Player 2 name|Имя игрока 2)$/})});
  await row.locator('[class*="colWeapons"] [role="button"]').first().focus();
  await page.keyboard.press('Enter');
  const dialog=page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('[data-id]')).toHaveCount(expected.length);
  expect(await dialog.locator('[data-id]').evaluateAll(items=>items.map(item=>item.getAttribute('data-id')))).toEqual(expected);
  await expect(dialog.locator('[data-id="aige-mmo"]')).toContainText('Thunderous Halberd');
  await page.screenshot({path:'ignore/documentation-media/generated/comp-mmo-info-order.png',animations:'disabled'});
  const search=dialog.locator('input[name="catalog-search"]');
  await search.fill('aige');await search.press('Enter');
  await expect(dialog.locator('[data-id]')).toHaveCount(1);
  await expect(dialog.locator('[data-id="aige-mmo"]')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button',{name:'Language selector: English',exact:true}).click();
  await page.locator('[data-datamine-language="ru"]').click();
  await page.setViewportSize({width:390,height:844});
  await expect(page.getByRole('button',{name:'MMO',exact:true})).toHaveAttribute('aria-pressed','true');
  await row.locator('[class*="colWeapons"] [role="button"]').first().focus();
  await page.keyboard.press('Enter');
  await expect(dialog.locator('[data-id]')).toHaveCount(expected.length);
  expect(await dialog.locator('[data-id]').evaluateAll(items=>items.map(item=>item.getAttribute('data-id')))).toEqual(expected);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({path:'ignore/documentation-media/generated/comp-mmo-info-order-ru-mobile.png',animations:'disabled'});
});

test('Auto role follows weapon resonance even after a manual override',async({page})=>{
  await page.goto('/tools/comp/');
  const row=page.getByRole('row').filter({has:page.locator('input[value="Player 1"]')});
  const role=row.locator('[class*="roleBadge"]');
  await expect(role).toContainText('Tank');
  await role.click();
  const dialog=page.getByRole('dialog');
  await expect(dialog.getByRole('button',{name:'Auto (Tank)',exact:true})).toHaveAttribute('aria-pressed','true');
  await dialog.getByRole('button',{name:'DPS (Attack)',exact:true}).click();
  await expect(role).toContainText('DPS');
  await role.click();
  await expect(dialog.getByRole('button',{name:'DPS (Attack)',exact:true})).toHaveAttribute('aria-pressed','true');
  await expect(dialog.getByRole('button',{name:'Auto (Tank)',exact:true})).toHaveAttribute('aria-pressed','false');
  await page.screenshot({path:'ignore/documentation-media/generated/comp-role-popover.png',animations:'disabled'});
  await dialog.getByRole('button',{name:'Auto (Tank)',exact:true}).click();
  await expect(role).toContainText('Tank');
});

test('relic previews use the cumulative Build effect presentation',async({page})=>{
  await page.goto('/tools/comp/');
  await expect(page.getByRole('button',{name:'Squad Preset Compositions',exact:true})).toContainText('Frost');
  await expect(page.getByRole('button',{name:'8 Players',exact:true})).toHaveAttribute('aria-pressed','true');
  await page.getByRole('button',{name:'Squad Preset Compositions',exact:true}).click();
  await page.getByRole('option').nth(1).click();
  await expect(page.getByText('@kritik',{exact:true})).toHaveCount(1);
  await page.locator('[class*="traitAvatar"]').first().hover();
  await expect(page.locator('[class*="compTooltip"]')).toBeVisible();
  await expect(page.getByRole('tooltip')).toContainText('Echo');
  await expect(page.getByRole('tooltip').locator('.sim-num-hl').filter({hasText:'6%'})).toBeVisible();
  await expect(page.locator('main [title]')).toHaveCount(0);
  const matrix=page.locator('[class*="slotEquippedMatrix"]').filter({has:page.locator('img[alt="Proof of Trust"]')}).first();
  await matrix.hover();
  await expect(page.getByRole('tooltip')).toContainText('Proof of Trust');
  await expect(page.getByRole('tooltip').locator('.sim-num-hl').filter({hasText:'20%'})).toBeVisible();
  await expect(page.getByRole('tooltip').locator('.game-range-dim').filter({hasText:'12.5%'})).toBeVisible();
  const split=page.locator('[class*="colMatrices"] [data-comp-tip*="sections"]').first();
  await split.hover();
  await expect(page.getByRole('tooltip').locator('.game-rich-text')).toHaveCount(2);
  const relic=page.getByRole('button',{name:'Thalassic Heart',exact:true}).first();
  await relic.scrollIntoViewIfNeeded();
  await relic.hover();
  const tooltip=page.getByRole('tooltip');
  await expect(tooltip).toContainText('Thalassic Heart');
  await expect(tooltip.locator(':scope > .game-rich-text')).toBeVisible();
  for(const rank of [1,2,3,4,5])await expect(tooltip.getByText(`R${rank}`,{exact:true})).toBeVisible();
  await expect(tooltip).not.toContainText('Perk:');
  const box=await tooltip.boundingBox();
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.y+box!.height).toBeLessThanOrEqual(await page.evaluate(()=>innerHeight));
  await page.screenshot({path:'ignore/documentation-media/generated/comp-relic-build-effects.png',animations:'disabled'});
});

test('exports the Comp table at the chosen width, even on a phone', async ({page}) => {
  test.setTimeout(90000);
  await page.goto('/tools/comp/');
  const resolution = page.getByRole('button', {name: 'Resolution · PNG'});
  const exportPng = page.getByRole('button', {name: 'Export PNG', exact: true});
  await expect(resolution).toContainText('3840 px');
  await expect(resolution).toContainText('≈');
  const portrait = page.locator('[class*="traitAvatar"] img').first();
  await expect.poll(() => portrait.evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  const playerName = page.getByRole('textbox', {name: 'Player 1 name', exact: true});
  await playerName.fill('Frost team');
  const save = async (width: number) => {
    const pending = page.waitForEvent('download');
    await exportPng.click();
    const download = await pending;
    expect(download.suggestedFilename()).toBe('squad-comp-8p.png');
    const file = 'ignore/documentation-media/generated/comp-export-' + width + '.png';
    await download.saveAs(file);
    const png = readFileSync(file);
    expect(png.readUInt32BE(16)).toBe(width);
    await expect(playerName).toHaveValue('Frost team');
    return {height: png.readUInt32BE(20), bytes: png.length};
  };
  // Inspect the exact subtree passed to the rasterizer, before it is disposed.
  const crop = await portrait.evaluate(img => getComputedStyle(img).transform);
  const snapshot = page.evaluate(() => new Promise(resolve => {
    const observer = new MutationObserver(() => {
      const card = document.querySelector('[class*="tableCard"][class*="snapshot"]');
      if (!card) return;
      observer.disconnect();
      const avatar = card.querySelector('[class*="traitAvatar"] img')!;
      const signature = card.querySelector('[class*="tableSignature"]')!;
      const header = signature.parentElement!.getBoundingClientRect();
      resolve({
        crop: getComputedStyle(avatar).transform,
        signature: signature.textContent?.trim(),
        topRight: header.right - signature.getBoundingClientRect().right < 30,
        name: card.textContent?.includes('Frost team'),
        actions: getComputedStyle(card.querySelector('[class*="colActions"]')!).display,
      });
    });
    observer.observe(document.body, {childList: true});
  }));
  const full = await save(3840);
  expect(await snapshot).toEqual({crop, signature: '@kritik', topRight: true, name: true, actions: 'none'});
  await page.setViewportSize({width: 390, height: 844});
  await resolution.click();
  const options = page.getByRole('listbox', {name: 'Resolution · PNG'}).getByRole('option');
  await expect(options).toHaveCount(4);
  await expect(options).toHaveText([/3840 px.*≈/, /2560 px.*≈/, /1920 px.*≈/, /1280 px.*≈/]);
  await options.last().click();
  const small = await save(1280);
  expect(Math.abs(small.height * 3 - full.height)).toBeLessThanOrEqual(2);
  expect(small.bytes).toBeLessThan(full.bytes);
});
