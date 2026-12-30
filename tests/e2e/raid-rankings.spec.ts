import { expect, test } from '@playwright/test';

test('raid archive loads only the selected boards and reuses them when switching back', async ({page}) => {
  const details: {seasonId: string; scope: {region: string}}[] = [];
  page.on('response', response => {
    if (/\/handbook\/runtime\/details\/raid-rankings\/[a-f0-9]{24}\.json$/.test(response.url())) {
      void response.json().then(board => details.push(board));
    }
  });
  await page.goto('/datamine/raids/?tab=comparison&lang=en', {waitUntil: 'domcontentloaded'});
  await expect(page.getByRole('table', {name: 'First place by season', exact: true})).toBeVisible();
  expect(details).toEqual([]);
  await page.getByRole('link', {name: 'AP · S16 · #1 · 00:27:496', exact: true}).click();
  const ready = page.locator('[data-ranking-ready="true"]');
  await expect(ready).toBeVisible();
  expect(details.length).toBeGreaterThan(0);
  expect(details.every(board => board.seasonId === 'S16' && board.scope.region === 'AP')).toBe(true);
  const ranking = page.getByRole('region', {name: 'Raid rankings', exact: true});
  await ranking.getByRole('button', {name: 'EU', exact: true}).click();
  await expect(ready).toBeVisible();
  expect(details.some(board => board.scope.region === 'EU')).toBe(true);
  expect(details.every(board => board.seasonId === 'S16')).toBe(true);
  const count = details.length;
  await ranking.getByRole('button', {name: 'AP', exact: true}).click();
  await expect(ready).toBeVisible();
  expect(details).toHaveLength(count);
});

test('current nicknames survive fast toggles, a failed refresh batch and cache expiry', async ({page}) => {
  await page.clock.install();
  let refresh = false, authoritativeEmpty = false, started = 0;
  let release!: () => void;
  const delayed = new Promise<void>(resolve => {release = resolve;});
  await page.route('**/api/v1/ranking/player-names', async route => {
    const {identifiers = []} = route.request().postDataJSON() as {identifiers: string[]};
    if (!refresh) {started++; await delayed;}
    if (refresh && !authoritativeEmpty && identifiers.includes('47300474936903')) return route.fulfill({status: 503, json: {code: 'SERVER_BUSY'}});
    return route.fulfill({json: {available: true, entries: authoritativeEmpty ? [] : identifiers.map(identifier => ({identifier, uid: identifier, nickname: `Current ${identifier}`, observedAt: '2026-10-28T10:00:00.000Z'}))}});
  });
  await page.goto('/datamine/raids/?tab=ranking&season=S16&region=AP&lang=en', {waitUntil: 'domcontentloaded'});
  const ranking = page.getByRole('region', {name: 'Raid rankings', exact: true});
  await expect(page.locator('[data-ranking-ready="true"]')).toBeVisible({timeout: 60000});
  const toggle = ranking.getByRole('button', {name: /Current nicknames$/});
  await toggle.click();
  await expect.poll(() => started).toBeGreaterThan(0);
  await toggle.click(); await toggle.click(); await toggle.click(); await toggle.click();
  release();
  const name = ranking.getByRole('button', {name: 'Current 47300474936903', exact: true}).first();
  await expect(name).toBeVisible();
  refresh = true;
  await page.clock.fastForward(61000);
  const refused = page.waitForResponse(response => response.url().endsWith('/api/v1/ranking/player-names') && response.status() === 503);
  await toggle.click(); await toggle.click();
  await refused;
  await page.clock.runFor(100);
  // The failed group must not erase names already obtained for it or successful groups.
  await expect(name).toBeVisible();
  await expect(ranking.getByRole('button', {name: 'Current 47287589983277', exact: true}).first()).toBeVisible();
  await toggle.click(); await expect(ranking.getByRole('button', {name: 'Sr1ver', exact: true}).first()).toBeVisible();
  await toggle.click(); await expect(name).toBeVisible();
  authoritativeEmpty = true;
  await page.clock.fastForward(61000);
  await toggle.click(); await toggle.click();
  await expect(ranking.getByRole('button', {name: 'Sr1ver', exact: true}).first()).toBeVisible();
});

test('unique-player counter covers the full selection and current names survive toggles and reload without refetching', async ({page}) => {
  let requests = 0;
  await page.route('**/api/v1/ranking/player-names', route => {
    requests++;
    const body = route.request().postDataJSON() as {identifiers: string[]};
    return route.fulfill({json: {available: true, entries: body.identifiers.map(identifier => ({identifier, uid: identifier, nickname: `Current ${identifier}`, observedAt: '2026-10-27T10:00:00.000Z'}))}});
  });
  await page.goto('/datamine/raids/?tab=ranking&season=S16&lang=en', {waitUntil: 'domcontentloaded'});
  const ranking = page.getByRole('region', {name: 'Raid rankings', exact: true});
  await expect(page.locator('[data-ranking-ready="true"]')).toBeVisible({timeout: 60000});
  const counter = ranking.getByText(/^Results: \d+ · Unique players: \d+$/);
  await expect(counter).toHaveText(/^Results: 97 · Unique players: [1-9]\d*$/);
  await expect(ranking.getByRole('article')).toHaveCount(25);
  await ranking.getByRole('button', {name: 'AP', exact: true}).click();
  const before = await counter.textContent();
  expect(before).toMatch(/^Results: 24 · Unique players: [1-9]\d*$/);
  await ranking.getByRole('button', {name: 'Unique players only', exact: true}).click();
  await expect(counter).toHaveText(before!);
  const toggle = ranking.getByRole('button', {name: 'Current nicknames', exact: true});
  await toggle.click();
  await expect(ranking.getByRole('button', {name: /^Current \d+$/}).first()).toBeVisible({timeout: 60000});
  const initialRequests = requests;
  expect(initialRequests).toBeGreaterThan(0);
  await toggle.click(); await toggle.click();
  await expect(ranking.getByRole('button', {name: /^Current \d+$/}).first()).toBeVisible();
  expect(requests).toBe(initialRequests);
  await expect.poll(() => page.evaluate(() => !!localStorage.getItem('tof-raid-player-cache-v1'))).toBe(true);
  await page.reload({waitUntil: 'domcontentloaded'});
  await expect(ranking.getByRole('button', {name: /^Current \d+$/}).first()).toBeVisible({timeout: 60000});
  expect(requests).toBe(initialRequests);
  await expect(counter).toHaveText(before!);
});

test('raid list headings follow the site header on desktop and mobile', async ({page}) => {
  await page.goto('/datamine/raids/?tab=ranking&region=AP&layout=list&lang=en', {waitUntil: 'domcontentloaded'});
  const list = page.getByRole('table', {name: 'Raid rankings', exact: true});
  await expect(list).toBeVisible({timeout: 30000});
  for (const width of [1440, 390]) {
    await page.setViewportSize({width, height: 720});
    await list.evaluate(table => {
      window.scrollBy(0, table.getBoundingClientRect().top + 200);
      table.parentElement!.scrollLeft = 200;
    });
    await expect.poll(() => list.locator('thead').evaluate(header => {
      const inset = document.querySelector('[data-site-header]')!.getBoundingClientRect().bottom;
      return Math.abs(header.getBoundingClientRect().top - inset);
    })).toBeLessThan(2);
  }
});

test('S16 teams, filtering, current names and player statistics through comparison', async ({page, context, baseURL}) => {
  await context.addCookies([{name: 'tof_locale', value: 'en', url: baseURL!}]);
  const hydration: string[] = [];
  page.on('console', message => {if (/hydration|did not match/i.test(message.text())) hydration.push(message.text());});
  await page.goto('/datamine/raids/?tab=ranking&season=S16&layout=teams&unique=0&region=AP', {waitUntil: 'domcontentloaded'});
  const ranking = page.getByRole('region', {name: 'Raid rankings', exact: true});
  await expect(page.locator('[data-ranking-ready="true"]')).toBeVisible({timeout: 60000});
  await expect(ranking.getByRole('article')).toHaveCount(25);
  expect(await ranking.getByRole('button', {name: /^S\d+$/}).allTextContents()).toEqual(Array.from({length: 16}, (_, index) => `S${index + 1}`));
  await expect(ranking.getByText('00:27:496', {exact: true}).first()).toBeVisible();
  await expect(ranking.getByRole('heading')).toHaveCount(0);
  await expect(ranking.getByText('Source data', {exact: true})).toHaveCount(0);
  await expect(ranking.getByText('Nickname statistics', {exact: true})).toHaveCount(0);
  await expect(ranking.getByRole('img', {name: 'Tank', exact: true}).first()).toBeVisible();
  await page.screenshot({path: 'ignore/documentation-media/generated/raid-ranking-s16-en.png'});
  await ranking.getByRole('button', {name: 'Unique players only', exact: true}).click();
  await expect(ranking.getByRole('button', {name: 'Unique players only', exact: true})).toHaveAttribute('aria-pressed', 'true');
  await expect(ranking.getByRole('button', {name: 'ネローローツ', exact: true})).toHaveCount(1);
  await expect(page).toHaveURL(/unique=1/);
  await ranking.getByRole('textbox').fill('nightcore');
  await expect(ranking.getByRole('article')).toHaveCount(2);
  for (const place of ['AP · #4', 'AP · #8']) {
    const team = ranking.getByRole('article', {name: place, exact: true});
    await expect(team.getByRole('button', {name: 'nightcore', exact: true})).toBeVisible();
    await expect(team.locator('[data-raid-player]')).toHaveCount(8);
  }
  await ranking.getByRole('textbox').fill('');
  await expect(ranking.getByRole('article')).not.toHaveCount(2);
  await ranking.getByRole('radio', {name: 'List', exact: true}).click();
  await expect.poll(() => ranking.getByRole('radiogroup', {name: 'Display', exact: true}).evaluate(toggle => new DOMMatrixReadOnly(getComputedStyle(toggle, '::before').transform).m41)).toBeGreaterThan(40);
  const list = ranking.getByRole('table', {name: 'Raid rankings', exact: true});
  await expect(list).toBeVisible();
  expect(await list.getByRole('img').evaluateAll(icons => icons.slice(0, 8).map(icon => icon.getAttribute('aria-label')))).toEqual(['DPS', 'DPS', 'DPS', 'Tank', 'Healer', 'Healer', 'Healer', 'Healer']);
  await page.route('**/api/v1/ranking/player-names', route => route.fulfill({json: {available: true, entries: [{identifier: '47300474936903', nickname: 'Current Sr1ver', observedAt: '2026-10-26T10:00:00.000Z'}]}}));
  await ranking.getByRole('button', {name: 'Current nicknames', exact: true}).click();
  await ranking.getByRole('button', {name: 'Current Sr1ver', exact: true}).first().click();
  await expect(page).toHaveURL(/tab=comparison/);
  await expect(page).toHaveURL(/player=role%3A47300474936903/);
  const comparison = page.getByRole('region', {name: 'Raid comparison', exact: true});
  const stats = comparison.locator('#raid-nickname-statistics');
  await expect(stats.getByRole('heading', {name: 'Current Sr1ver'})).toBeVisible();
  await stats.locator('summary').click();
  await expect(stats.getByRole('table', {name: 'Nickname statistics', exact: true})).toBeVisible();
  await expect(stats).toContainText('S15'); await expect(stats).toContainText('S16');
  const s15 = stats.getByRole('row').filter({has: page.getByRole('link', {name: 'S15', exact: true})});
  await expect(s15.getByRole('cell').nth(2)).toHaveText('5');
  await expect(comparison.locator('select')).toHaveCount(0);
  await page.reload();
  await expect(stats.getByRole('heading', {name: 'Current Sr1ver'})).toBeVisible();
  await comparison.getByRole('button', {name: 'Back to rankings'}).click();
  await expect(ranking.getByRole('table', {name: 'Raid rankings', exact: true})).toBeVisible();
  await expect(ranking.getByRole('button', {name: 'AP', exact: true})).toHaveAttribute('aria-pressed', 'true');
  expect(hydration).toEqual([]);
});

test('first-place comparison shows every region without a heading or region filter', async ({page}) => {
  await page.goto('/datamine/raids/?tab=comparison&region=AP&lang=en', {waitUntil: 'domcontentloaded'});
  const comparison = page.getByRole('region', {name: 'Raid comparison', exact: true});
  await expect(comparison.getByRole('table')).toBeVisible({timeout: 60000});
  expect(await comparison.locator('tbody tr td:first-child [data-region]').evaluateAll(regions => regions.map(region => region.getAttribute('data-region')))).toEqual(['AP', 'NA', 'EU', 'SA', 'SEA', 'KR', 'TW', 'PS']);
  await expect(comparison.getByRole('heading')).toHaveCount(0);
  await expect(comparison.getByRole('region', {name: 'Filters', exact: true})).toHaveCount(0);
  await expect(comparison.getByRole('link', {name: 'NA · S1 · #1 · 5:45:07'})).toBeVisible();
  await expect(comparison.getByRole('link', {name: 'AP · S16 · #1 · 00:27:496'})).toHaveCount(1);
  await expect(comparison.getByText('Sources', {exact: true})).toHaveCount(0);
  await expect(comparison.getByText('Screenshot OCR', {exact: true})).toHaveCount(0);
  await expect(comparison.getByRole('link', {name: /^PS · EU · S16 ·/})).toHaveCount(1);
  await page.screenshot({path: 'ignore/documentation-media/generated/raid-ranking-comparison-en.png'});
  await comparison.getByRole('link', {name: 'AP · S16 · #1 · 00:27:496'}).click();
  await expect(page.locator('[data-ranking-ready="true"]')).toBeVisible({timeout: 60000});
  await expect(page.getByRole('article')).toHaveCount(24);
});

test('player history uses raid titles and includes only seasons with that participant', async ({page}) => {
  await page.goto('/datamine/raids/?tab=comparison&player=role%3A47274705030693&lang=en', {waitUntil: 'domcontentloaded'});
  const stats = page.locator('#raid-nickname-statistics');
  await stats.locator('summary').click();
  const row = (season: string) => stats.getByRole('row').filter({has: page.getByRole('link', {name: season, exact: true})});
  await expect(row('S1').getByRole('cell').nth(1)).toHaveText('Gluttonous Feast');
  await expect(row('S14').getByRole('cell').nth(1)).toHaveText('Evolution Beyond');
  await expect(row('S15').getByRole('cell').nth(1)).toHaveText('Manic God-Favored');
  await expect(row('S16').getByRole('cell').nth(1)).toHaveText('Astral Favor');
  await expect(row('S14').getByRole('link')).toHaveAttribute('href', /season=S14/);
  const seasons = await stats.getByRole('table', {name: 'Nickname statistics', exact: true}).getByRole('link').allTextContents();
  expect(seasons[0]).toMatch(/^S1 /);
  expect(seasons.at(-1)).toMatch(/^S16 /);
  await page.goto('/datamine/raids/?tab=comparison&player=role%3A47382079215381&lang=en', {waitUntil: 'domcontentloaded'});
  await stats.locator('summary').click();
  await expect(stats.getByRole('table', {name: 'Nickname statistics', exact: true})).toBeVisible();
  await expect(stats.getByRole('table', {name: 'Nickname statistics', exact: true}).getByRole('row')).toHaveCount(3);
  await expect(row('S16').getByRole('cell').nth(1)).toHaveText('Astral Favor');
  await expect(stats.getByRole('table', {name: 'Nickname statistics', exact: true}).getByRole('link')).toHaveCount(1);
  const matrix = stats.getByRole('table', {name: 'Best regional and overall places', exact: true});
  await expect(matrix.getByText('—', {exact: true})).toHaveCount(45);
});

test('overall places combine every region and remain stable under region, search and display filters', async ({page}) => {
  await page.goto('/datamine/raids/?tab=ranking&season=S16&region=all&layout=teams&unique=0&lang=en', {waitUntil: 'domcontentloaded'});
  const ranking = page.getByRole('region', {name: 'Raid rankings', exact: true});
  await expect(page.locator('[data-ranking-ready="true"]')).toBeVisible({timeout: 60000});
  const firstPlaces = await ranking.getByRole('article').evaluateAll(cards => cards.slice(0, 10).map(card => card.getAttribute('data-place')));
  expect(firstPlaces).toEqual(Array.from({length: 10}, (_, index) => String(index + 1)));
  await expect(ranking.getByRole('article').nth(1)).toHaveAttribute('data-region', 'NA');
  await expect(ranking.getByRole('article').nth(1)).toHaveAttribute('data-source-rank', '1');
  await expect(ranking.getByRole('article').nth(1).locator('header small')).toHaveCount(0);
  await ranking.getByRole('button', {name: 'EU', exact: true}).click();
  const first = ranking.getByRole('article').first();
  await expect(first).toHaveAttribute('data-place', '1');
  const sort = ranking.getByRole('button', {name: /^Order Time:/});
  await sort.click();
  await ranking.getByRole('option', {name: 'Time: Low → High · Overall places', exact: true}).click();
  await expect(first).toHaveAttribute('data-place', '7');
  await expect(first).toHaveAttribute('data-source-rank', '1');
  await expect(page).toHaveURL(/places=global/);
  const color = await first.locator('header [data-region="EU"]').evaluate(element => getComputedStyle(element).color);
  expect(color).toBe('rgb(245, 158, 11)');
  await sort.focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/sort=time-desc/);
  await sort.click();
  await ranking.getByRole('option', {name: 'Time: Low → High · Overall places', exact: true}).click();
  await page.reload();
  await expect(page.locator('[data-ranking-ready="true"]')).toBeVisible();
  await expect(ranking.getByRole('article').first()).toHaveAttribute('data-place', '7');
  await ranking.getByRole('radio', {name: 'List', exact: true}).click();
  await expect(ranking.getByRole('table', {name: 'Raid rankings', exact: true}).getByRole('row').nth(1).getByRole('cell').first()).toHaveText('7');
  await expect(ranking.getByRole('table', {name: 'Raid rankings', exact: true}).getByRole('row').nth(1).getByRole('cell').nth(1)).toHaveText('EU');
});

test('UID search resolves database identities while keeping historical nicknames and silent name fallback', async ({page}) => {
  const requests: unknown[] = [];
  await page.route('**/api/v1/ranking/player-names', route => {
    const body = route.request().postDataJSON(); requests.push(body);
    return route.fulfill({json: body.uids?.includes('1234567890')
      ? {available: true, entries: [{identifier: '47300474936903', uid: '1234567890', nickname: 'Database nickname', observedAt: '2026-10-26T10:00:00.000Z'}]}
      : {available: false, entries: []}});
  });
  await page.goto('/datamine/raids/?tab=ranking&season=S16&region=AP&layout=teams&unique=1&lang=en', {waitUntil: 'domcontentloaded'});
  const ranking = page.getByRole('region', {name: 'Raid rankings', exact: true});
  await expect(page.locator('[data-ranking-ready="true"]')).toBeVisible({timeout: 60000});
  await ranking.getByPlaceholder('Search by nickname or UID').fill('1234567890');
  await expect(ranking.getByRole('article')).toHaveCount(1);
  await expect(ranking.getByRole('article').first().locator('[data-raid-player]')).toHaveCount(8);
  await expect(ranking.getByRole('button', {name: 'Sr1ver', exact: true})).toBeVisible();
  await expect(ranking.getByText('Database nickname', {exact: true})).toHaveCount(0);
  expect(requests).toContainEqual({identifiers: [], uids: ['1234567890']});
  await ranking.getByPlaceholder('Search by nickname or UID').fill('');
  await ranking.getByRole('button', {name: 'Current nicknames', exact: true}).click();
  await expect(ranking.getByText('Current nicknames are unavailable. Historical names are shown.', {exact: true})).toHaveCount(0);
  await expect(ranking.getByRole('button', {name: 'Database nickname', exact: true}).first()).toBeVisible();
  await expect(ranking.getByRole('button', {name: 'Shonya', exact: true}).first()).toBeVisible();
  await ranking.getByPlaceholder('Search by nickname or UID').fill('Database nickname');
  await expect(ranking.getByRole('article')).toHaveCount(1);
  await expect(ranking.getByRole('article').first().locator('[data-raid-player]')).toHaveCount(8);
});

test('historical OCR keeps rosters, one-time identity evidence, and blank participants', async ({page}) => {
  await page.goto('/datamine/raids/?tab=ranking&season=S1&region=AP&layout=teams&unique=0&lang=en', {waitUntil: 'domcontentloaded'});
  const ranking = page.getByRole('region', {name: 'Raid rankings', exact: true});
  await expect(page.locator('[data-ranking-ready="true"]')).toBeVisible({timeout: 60000});
  await expect(ranking.getByRole('article')).toHaveCount(25);
  const player = ranking.getByRole('article').first().getByRole('button', {name: 'handler.one', exact: true});
  await expect(ranking.getByRole('article', {name: 'AP · #20', exact: true}).getByRole('listitem').filter({has: page.getByRole('button', {name: 'Yu魚', exact: true})}).getByRole('img', {name: 'Balance', exact: true})).toBeVisible();
  await player.hover();
  await expect(page.getByText(/^UID: /)).toBeVisible();
  await ranking.getByRole('button', {name: 'Show more', exact: true}).scrollIntoViewIfNeeded();
  await expect(ranking.getByRole('article')).toHaveCount(50);
  await expect(ranking.getByRole('article').filter({hasText: '#36'}).getByRole('button', {name: 'Unreadable nickname', exact: true})).toHaveCount(1);
  await player.click();
  await expect(page).toHaveURL(/tab=comparison/);
  await expect(page).toHaveURL(/player=role%3A47373489365980/);
  await page.goto('/datamine/raids/?tab=ranking&season=S3&region=EU&layout=teams&unique=0&lang=en', {waitUntil: 'domcontentloaded'});
  await expect(page.locator('[data-ranking-ready="true"]')).toBeVisible();
  const balanceMember = ranking.getByRole('article', {name: 'EU · #3', exact: true}).getByRole('listitem').filter({has: page.getByRole('button', {name: 'smilekritik', exact: true})});
  await expect(balanceMember.getByRole('img', {name: 'Balance', exact: true})).toBeVisible();
  const blank = ranking.getByRole('article', {name: 'EU · #13', exact: true}).getByRole('button', {name: 'Unresolved nickname', exact: true});
  await expect(blank).toBeVisible();
  await expect(blank.locator('[class*="blankName"]')).toHaveCount(0);
  await blank.hover();
  await expect(page.getByText('UID: Unknown', {exact: true})).toBeVisible();
  await blank.click();
  await expect(page).toHaveURL(/player=observation%3A/);
  const stats = page.locator('#raid-nickname-statistics');
  await stats.locator('summary').click();
  await expect(stats.getByRole('row').filter({has: page.getByRole('link', {name: 'S3', exact: true})}).getByRole('cell').nth(2)).toHaveText('1');
});

test('rankings render 25 teams at a time and reset batches when filters change', async ({page}) => {
  await page.goto('/datamine/raids/?tab=ranking&season=S14&region=all&layout=teams&unique=0&lang=en', {waitUntil: 'domcontentloaded'});
  const ranking = page.getByRole('region', {name: 'Raid rankings', exact: true});
  await expect(page.locator('[data-ranking-ready="true"]')).toBeVisible({timeout: 60000});
  const cards = ranking.getByRole('article');
  await expect(cards).toHaveCount(25);
  await expect(cards.last()).toHaveAttribute('data-place', '25');
  await ranking.getByRole('button', {name: 'Show more', exact: true}).scrollIntoViewIfNeeded();
  await expect(cards).toHaveCount(50);
  await expect(cards.nth(25)).toHaveAttribute('data-place', '26');
  await expect(cards.last()).toHaveAttribute('data-place', '50');
  const laterNickname = await cards.nth(25).getByRole('button').first().innerText();
  await ranking.getByRole('textbox').fill(laterNickname);
  await expect(cards.first()).toContainText(laterNickname);
  await ranking.getByRole('textbox').fill('');
  await expect(cards).toHaveCount(25);
  await ranking.getByRole('button', {name: 'S15', exact: true}).click();
  await expect(cards).toHaveCount(25);
  await expect(cards.first()).toHaveAttribute('data-place', '1');
  await ranking.getByRole('radio', {name: 'List', exact: true}).click();
  const rows = ranking.getByRole('table', {name: 'Raid rankings', exact: true}).getByRole('row');
  const firstBatchRows = await rows.count();
  expect(firstBatchRows).toBeGreaterThan(25);
  expect(firstBatchRows).toBeLessThanOrEqual(201);
  await ranking.getByRole('button', {name: 'Show more', exact: true}).scrollIntoViewIfNeeded();
  await expect.poll(() => rows.count()).toBeGreaterThan(firstBatchRows);
  await ranking.getByRole('radio', {name: 'Teams', exact: true}).click();
  await expect(cards).toHaveCount(25);
});

test('RU mobile keeps controls, teams and comparison inside the viewport', async ({page, context, baseURL}) => {
  await context.addCookies([{name: 'tof_locale', value: 'ru', url: baseURL!}]);
  await page.setViewportSize({width: 390, height: 844});
  await page.goto('/datamine/raids/?tab=ranking&season=S16&layout=teams&unique=0', {waitUntil: 'domcontentloaded'});
  await expect(page.locator('[data-ranking-ready="true"]')).toBeVisible({timeout: 60000});
  await expect(page.getByRole('button', {name: 'Только уникальные игроки', exact: true})).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({path: 'ignore/documentation-media/generated/raid-ranking-s16-ru-mobile.png'});
  await page.getByRole('radio', {name: 'Сравнение', exact: true}).click();
  await expect(page.getByRole('table')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('raid tabs share the chosen season and URLs omit implicit defaults', async ({page}) => {
  await page.goto('/datamine/raids/?tab=ranking&season=S16&region=all&layout=teams&unique=0&names=historical&lang=en', {waitUntil: 'domcontentloaded'});
  const ranking = page.getByRole('region', {name: 'Raid rankings', exact: true});
  await expect(page.locator('[data-ranking-ready="true"]')).toBeVisible({timeout: 60000});
  const params = () => new URL(page.url()).searchParams;
  await expect.poll(() => params().toString()).toBe('tab=ranking&lang=en');
  await expect(ranking.getByRole('button', {name: 'All', exact: true})).toHaveAttribute('aria-pressed', 'true');
  await expect(ranking.getByRole('button', {name: 'S16', exact: true})).toHaveAttribute('aria-pressed', 'true');
  await ranking.getByRole('button', {name: 'S14', exact: true}).click();
  await page.getByRole('radio', {name: 'Description', exact: true}).click();
  await expect(page.getByRole('heading', {name: 'Evolution Beyond', exact: true})).toBeVisible();
  await page.getByRole('radio', {name: 'Ranking', exact: true}).click();
  await expect(ranking.getByRole('button', {name: 'S14', exact: true})).toHaveAttribute('aria-pressed', 'true');
  await expect(ranking.getByRole('button', {name: 'All', exact: true})).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('radio', {name: 'Description', exact: true}).click();
  await page.getByRole('button', {name: 'Team8P_21 · Manic God-Favored', exact: true}).click();
  await page.getByRole('radio', {name: 'Ranking', exact: true}).click();
  await expect(ranking.getByRole('button', {name: 'S15', exact: true})).toHaveAttribute('aria-pressed', 'true');
  await page.goto('/datamine/raids/?tab=ranking&region=AP&season=S14&lang=en', {waitUntil: 'domcontentloaded'});
  await expect(page.locator('[data-ranking-ready="true"]')).toBeVisible();
  await ranking.getByRole('button', {name: 'All', exact: true}).click();
  await page.getByRole('radio', {name: 'Comparison', exact: true}).click();
  await page.getByRole('radio', {name: 'Ranking', exact: true}).click();
  await expect(ranking.getByRole('button', {name: 'All', exact: true})).toHaveAttribute('aria-pressed', 'true');
  expect(params().has('region')).toBe(false);
  await ranking.getByRole('radio', {name: 'List', exact: true}).click();
  await expect(page).toHaveURL(/layout=list/);
  await ranking.getByRole('radio', {name: 'Teams', exact: true}).click();
  expect(params().has('layout')).toBe(false);
});

test('captured invisible nicknames reuse Ranking blank labels and repeated teams retain compact places', async ({page}) => {
  await page.goto('/datamine/raids/?tab=ranking&season=S8&region=EU&lang=en', {waitUntil: 'domcontentloaded'});
  const ranking = page.getByRole('region', {name: 'Raid rankings', exact: true});
  await expect(page.locator('[data-ranking-ready="true"]')).toBeVisible({timeout: 60000});
  const blank = ranking.getByRole('article', {name: 'EU · #11', exact: true}).getByRole('button', {name: 'blank', exact: true});
  await expect(blank).toBeVisible();
  await expect(blank.locator('[class*="blankName"]')).toHaveCSS('font-style', 'italic');
  await page.screenshot({path: 'ignore/documentation-media/generated/raid-captured-blank-ranking-style.png'});
  await blank.click();
  await expect(page).toHaveURL(/player=role%3A55856049730639/);
  await expect(page.getByRole('region', {name: 'Player raid showcase', exact: true})).toBeVisible();
  await page.goto('/datamine/raids/?tab=ranking&season=S3&region=SEA&unique=1&lang=en', {waitUntil: 'domcontentloaded'});
  await expect(page.locator('[data-ranking-ready="true"]')).toBeVisible();
  const repeated = ranking.getByRole('article', {name: 'SEA · #5', exact: true});
  await expect(repeated).toHaveAttribute('data-empty', 'true');
  await expect(repeated.getByRole('button')).toHaveCount(0);
  await expect(ranking.getByRole('article', {name: 'SEA · #6', exact: true})).toHaveAttribute('data-place', '6');
  await ranking.getByRole('radio', {name: 'List', exact: true}).click();
  await expect(ranking.getByRole('columnheader').nth(1)).toHaveText('Region');
  await expect(ranking.getByRole('columnheader').nth(2)).toHaveText('Player');
  const rows = ranking.getByRole('table').getByRole('row');
  const fifth = rows.filter({has: page.getByRole('cell', {name: '5', exact: true})});
  await expect(fifth.getByRole('cell').nth(2)).toHaveText('No new participants');
  await expect(fifth).toHaveAttribute('data-separator-before', 'true');
  expect(await rows.evaluateAll(rows => rows.slice(1).some(row => row.children[0].textContent === '6'))).toBe(true);
  await ranking.getByRole('button', {name: 'All', exact: true}).click();
  await ranking.getByRole('radio', {name: 'Teams', exact: true}).click();
  await expect(ranking.locator('article[data-place="13"]')).toHaveAttribute('data-empty', 'true');
  await expect(ranking.locator('article[data-place="14"]')).toHaveCount(1);
});

for (const layout of ['teams', 'list'] as const) {
  test(`player Back restores ${layout} batches, filters and the exact nickname position`, async ({page}) => {
    await page.goto(`/datamine/raids/?tab=ranking&season=S14&layout=${layout}&lang=en`, {waitUntil: 'domcontentloaded'});
    const ranking = page.getByRole('region', {name: 'Raid rankings', exact: true});
    await expect(page.locator('[data-ranking-ready="true"]')).toBeVisible({timeout: 60000});
    await ranking.getByRole('button', {name: 'Show more', exact: true}).scrollIntoViewIfNeeded();
    await expect.poll(() => ranking.locator('[data-raid-entry]').evaluateAll(nodes => new Set(nodes.map(node => (node as HTMLElement).dataset.raidEntry)).size)).toBeGreaterThanOrEqual(50);
    const entry = await ranking.locator('[data-raid-entry]').evaluateAll(nodes => [...new Set(nodes.map(node => (node as HTMLElement).dataset.raidEntry))][35]);
    const escaped = await page.evaluate(value => CSS.escape(value!), entry);
    const target = ranking.locator(`[data-raid-entry="${escaped}"]`).first();
    await target.scrollIntoViewIfNeeded();
    const originUrl = page.url();
    const original = await target.evaluate(element => ({top: element.getBoundingClientRect().top, player: element.getAttribute('data-raid-player')}));
    await target.click();
    const back = page.getByRole('button', {name: 'Back to rankings', exact: true});
    await expect(back).toBeVisible();
    if (layout === 'teams') {await page.reload(); await expect(back).toBeVisible();}
    await back.click();
    await expect(page).toHaveURL(originUrl);
    await expect(page.locator('[data-ranking-ready="true"]')).toBeVisible();
    await expect(target).toHaveAttribute('data-raid-player', original.player!);
    await expect.poll(() => target.evaluate(element => element.getBoundingClientRect().top)).toBeCloseTo(original.top, 0);
    await expect(target).toBeFocused();
    await target.click();
    await expect(back).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(originUrl);
    await expect.poll(() => page.evaluate(({entry, player}) => [...document.querySelectorAll<HTMLElement>('[data-raid-entry]')].find(el => el.dataset.raidEntry === entry && el.dataset.raidPlayer === player)?.getBoundingClientRect().top ?? -99999, {entry, player: original.player})).toBeCloseTo(original.top, 0);
  });
}

test('player showcase displays renamed identities, disjoint season bands and overall places', async ({page}) => {
  test.setTimeout(90000);
  await page.route('**/api/v1/ranking/player-names', route => route.fulfill({json: {available: true, entries: [{identifier: '47274705030693', uid: '1100703621', nickname: 'Latest nickname', observedAt: '2026-10-27T00:00:00.000Z'}]}}));
  await page.goto('/datamine/raids/?tab=comparison&season=S1&player=role%3A47274705030693&lang=en', {waitUntil: 'domcontentloaded'});
  await expect(page.locator('[data-encounter-ready="true"]')).toBeVisible({timeout: 60000});
  const stats = page.locator('#raid-nickname-statistics');
  await expect(stats.getByRole('heading', {level: 3})).toContainText('(Latest nickname)');
  await expect(stats.getByText('1100703621', {exact: true})).toBeVisible();
  const roles = stats.getByLabel('Resonances in best regional results', {exact: true});
  expect(await roles.locator('b').allTextContents().then(values => values.reduce((sum, value) => sum + Number(value), 0))).toBe(16);
  const bands = stats.getByLabel('Seasons by best regional place', {exact: true});
  await expect(bands).toContainText('1–8 13'); await expect(bands).toContainText('9–24 3'); await expect(bands).toContainText('25–100 0');
  const matrix = stats.getByRole('table', {name: 'Best regional and overall places', exact: true});
  await expect(matrix.getByRole('columnheader')).toHaveCount(17);
  const played = matrix.getByRole('row').filter({has: page.getByRole('rowheader', {name: 'Role played', exact: true})});
  await expect(played.getByRole('img')).toHaveCount(16);
  await expect(stats.locator('details[open]')).toHaveCount(0);
  await page.route('**/api/v1/ranking/player-names', route => {
    if (!route.request().postDataJSON().historyFor) return route.fallback();
    return route.fulfill({json:{available:true, entries:[{nickname:'Site alias', date:'2026-11-01'}]}});
  });
  const names = stats.locator('details').filter({hasText:'Nickname history'});
  await names.locator('summary').click();
  await expect(names.getByText('Site alias', {exact:true})).toBeVisible();
  await expect(names.locator('time[datetime="2026-11-01"]')).toBeVisible();
  await expect(names.getByText('S1', {exact:true})).toBeVisible();
  await names.locator('summary').click();
  await matrix.getByRole('link', {name: 'S16 · Overall #1', exact: true}).hover();
  await expect(page.getByRole('tooltip')).toContainText('00:27:496');
  await expect(matrix.getByRole('rowheader', {name: 'Overall', exact: true})).toBeVisible();
  await expect(matrix.getByRole('link', {name: 'S16 · Overall #1', exact: true})).toHaveAttribute('href', /q=1100703621/);
  await expect(stats).not.toContainText('resonance is unknown');
  await page.goto('/datamine/raids/?tab=comparison&season=S1&names=current&player=role%3A47274705030693&lang=en', {waitUntil: 'domcontentloaded'});
  await expect(stats.getByRole('heading', {level: 3})).toHaveText('Latest nickname');
  await page.getByRole('button', {name: 'Back to rankings', exact: true}).click();
  await expect(page).toHaveURL(/tab=ranking/); await expect(page).toHaveURL(/season=S1/);

});

test('nickname hover shows the database UID or unknown in cards and lists', async ({page}) => {
  const requested: string[][] = [];
  await page.route('**/api/v1/ranking/player-names', route => {
    const ids = route.request().postDataJSON().identifiers ?? [];
    requested.push(ids);
    return route.fulfill({json: {available: true, entries: ids.includes('47300474936903')
      ? [{identifier: '47300474936903', uid: '1234567890', nickname: 'Database current name', observedAt: '2026-10-27T00:00:00.000Z'}] : []}});
  });
  await page.goto('/datamine/raids/?tab=ranking&region=AP&layout=list&lang=en', {waitUntil: 'domcontentloaded'});
  const ranking = page.getByRole('region', {name: 'Raid rankings', exact: true});
  await expect(page.locator('[data-ranking-ready="true"]')).toBeVisible({timeout: 60000});
  expect(requested).toHaveLength(0);
  const known = ranking.getByRole('button', {name: 'Sr1ver', exact: true}).first();
  await known.hover();
  await expect(page.getByText('UID: 1234567890', {exact: true})).toBeVisible();
  await expect(known).toHaveText('Sr1ver');
  await ranking.getByRole('radio', {name: 'Teams', exact: true}).click();
  await ranking.getByRole('article').first().getByRole('button', {name: 'Sr1ver', exact: true}).hover();
  await expect(page.getByText('UID: 1234567890', {exact: true})).toBeVisible();
  expect(requested.filter(ids => ids.includes('47300474936903'))).toHaveLength(1);
  await ranking.getByRole('article').first().getByRole('button', {name: 'Shonya', exact: true}).hover();
  await expect(page.getByText('UID: Unknown', {exact: true})).toBeVisible();
});

test('showcase nickname hover explains invisible characters for current names and aliases', async ({page, baseURL}) => {
  test.setTimeout(90000);
  const rawNickname = String.fromCodePoint(0x200b, 0x3164) + 'Hidden nickname';
  await page.route('**/api/v1/ranking/player-names', route => route.fulfill({json: {available: true, entries: [{identifier: '47274705030693', uid: '1100703621', nickname: rawNickname, observedAt: '2026-10-27T00:00:00.000Z'}]}}));
  await page.goto('/datamine/raids/?tab=comparison&season=S1&names=current&player=role%3A47274705030693&lang=en', {waitUntil: 'domcontentloaded'});
  await expect(page.locator('[data-encounter-ready="true"]')).toBeVisible({timeout: 60000});
  const name = page.locator('#raid-nickname-statistics').getByRole('heading', {level: 3});
  await expect(name).toHaveText('blankHidden nickname');
  await name.locator('b').first().hover();
  await expect(page.getByRole('tooltip')).toContainText('UID: 1100703621');
  await expect(page.getByRole('tooltip')).toContainText('Invisible characters: U+200B U+3164');
  await page.goto('/datamine/raids/?tab=comparison&season=S1&player=role%3A47274705030693&lang=en', {waitUntil: 'domcontentloaded'});
  await expect(page.locator('[data-encounter-ready="true"]')).toBeVisible({timeout: 60000});
  await expect(name).toContainText('(blankHidden nickname)');
  await name.locator('b').first().hover();
  await expect(page.getByRole('tooltip')).toContainText('UID: 1100703621');
  await expect(page.getByRole('tooltip')).not.toContainText('Invisible characters:');
  await name.locator('small b').hover();
  await expect(page.getByRole('tooltip')).toContainText('Invisible characters: U+200B U+3164');
  await page.screenshot({path: 'ignore/documentation-media/generated/raid-showcase-nickname-tooltip-en.png'});
  await page.context().addCookies([{name: 'tof_locale', value: 'ru', url: baseURL!}]);
  await page.goto('/datamine/raids/?tab=comparison&season=S1&names=current&player=role%3A47274705030693&lang=ru', {waitUntil: 'domcontentloaded'});
  await expect(page.locator('[data-encounter-ready="true"]')).toBeVisible({timeout: 60000});
  await name.locator('b').first().hover();
  await expect(page.getByRole('tooltip')).toContainText('UID: 1100703621');
  await expect(page.getByRole('tooltip')).toContainText('Невидимые символы: U+200B U+3164');
  await page.screenshot({path: 'ignore/documentation-media/generated/raid-showcase-nickname-tooltip-ru.png'});
});
