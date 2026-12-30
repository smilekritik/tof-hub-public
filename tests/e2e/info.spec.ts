import { test, expect } from '@playwright/test';

test('Gefion flat skill damage continues growing after level 110 using the raw sparse curve',async({page})=>{
  test.setTimeout(90000);
  await page.goto('/info/simulacra/?server=gacha&char=gefion',{waitUntil:'domcontentloaded'});
  const slider=page.locator('#sim-skill-level-slider');
  await expect(slider).toBeVisible();
  const skill=page.locator('[data-skill-id="GA_FPlayerGefionMelee_AirMelee"]');
  // A visible server-rendered range can accept native keys before React hydrates.
  // Confirm a React-driven tab change before exercising the controlled slider.
  const skillTab=page.getByRole('tab',{name:/^Skill/});
  await expect(async()=>{
    await skillTab.click();
    await expect(skillTab).toHaveAttribute('aria-selected','true',{timeout:1000});
  }).toPass({timeout:30000});
  await page.getByRole('tab',{name:/^Normal/}).click();
  await expect(skill).toBeVisible();
  const selectLevel=async(level:number)=>{
    await slider.press('End');
    await expect(slider).toHaveValue('200');
    // Page Down is the range control's coarse step in Chromium.
    for(let current=200;current>level;){
      const coarse=current-level>=20;
      await slider.press(coarse?'PageDown':'ArrowLeft');
      current-=coarse?20:1;
      await expect(slider).toHaveValue(String(current));
    }
    await expect(slider.locator('..')).toContainText(`Lv. ${level}`);
  };
  await selectLevel(118);
  await expect(skill).toContainText('1118% of ATK + 3525');
  await expect(skill).toContainText('1417% of ATK + 4467');
  await selectLevel(190);
  await expect(skill).toContainText('1417% of ATK + 8053');
  await selectLevel(200);
  await expect(skill).toContainText('1417% of ATK + 8949');
  await page.screenshot({path:'ignore/documentation-media/generated/gefion-skill-curve-max.png',animations:'disabled'});
});

test('Food search rarity remains usable on desktop and narrow EN/RU screens',async({page,context,baseURL})=>{
  test.setTimeout(180000);
  for(const locale of ['en','ru']){
    await context.addCookies([{name:'tof_locale',value:locale,url:baseURL!}]);
    for(const width of [1440,390,320]){
      await page.setViewportSize({width,height:900});
      await page.goto('/info/food/?view=potions',{waitUntil:'domcontentloaded'});
      const controls=page.locator('#food-controls-bar');
      const search=controls.locator('.sim-search-input');
      const rarity=controls.locator('[data-filter-group="rarity"]');
      await expect(rarity).toBeVisible();
      await expect(controls.locator('[data-filter-group="potion-sub"]')).toBeVisible();
      if(width>640)await expect.poll(()=>search.evaluate(input=>{
        const accessory=input.parentElement!.querySelector('.sim-search-accessory')!;
        return parseFloat(getComputedStyle(input).paddingRight)-Math.ceil(accessory.getBoundingClientRect().width);
      }),{timeout:60000}).toBeGreaterThanOrEqual(35);
      await expect(controls.locator('.sim-search-box [data-filter-group="rarity"]')).toHaveCount(1);
      const inputBox=(await search.boundingBox())!,rarityBox=(await rarity.boundingBox())!;
      if(width>640)expect(Math.abs(inputBox.y-rarityBox.y)).toBeLessThan(10);
      else expect(rarityBox.y).toBeGreaterThanOrEqual(inputBox.y+inputBox.height);
      if(width>640){
        const categoryBox=(await controls.locator('[data-filter-group="category"]').boundingBox())!;
        const effects=controls.locator('[data-filter-group="effects"]');
        const effectsBox=(await effects.locator('button').first().boundingBox())!;
        const sortBox=(await controls.locator('.sim-sort-box').boundingBox())!;
        const filtersBox=(await controls.locator('.sim-filter-groups__left').last().boundingBox())!;
        expect(Math.abs(categoryBox.y-effectsBox.y)).toBeLessThan(3);
        expect(Math.abs(filtersBox.y+filtersBox.height/2-sortBox.y-sortBox.height/2)).toBeLessThan(3);
        expect(effectsBox.x).toBeGreaterThan(categoryBox.x+categoryBox.width);
        const nextLine=await effects.locator('button').evaluateAll(buttons=>buttons.map(button=>button.getBoundingClientRect()).filter(rect=>rect.y>buttons[0].getBoundingClientRect().y+5).map(rect=>rect.x));
        expect(Math.min(...nextLine)).toBeLessThan(categoryBox.x+5);
        const chipGap=await effects.locator('button').evaluateAll(buttons=>{
          const first=buttons[0].getBoundingClientRect(),second=buttons[1].getBoundingClientRect();
          return second.x-first.right;
        });
        expect(chipGap).toBe(6);
      }
      expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
      await rarity.locator('button[data-val="SR"]').click();
      await expect(rarity.locator('button[data-val="SR"]')).toHaveAttribute('aria-pressed','true');
      await expect(page).toHaveURL(/[?&]rarity=SR(?:&|$)/);
      await search.fill('Chocolate');
      await search.press('Enter');
      await expect(search).toHaveValue('Chocolate');
      await controls.locator('.sim-search-clear').click();
      await expect(search).toHaveValue('');
      await expect(search).toBeFocused();
      await page.screenshot({path:`ignore/documentation-media/generated/food-controls-${locale}-${width}.png`,animations:'disabled'});
    }
  }
  await page.goto('/info/food/?view=dishes',{waitUntil:'domcontentloaded'});
  await expect(page.locator('#food-controls-bar')).toBeVisible();
  await expect(page.locator('[data-filter-group="recipe"]')).toHaveCount(0);
});

test.describe('Info Navigation: Hub -> Section -> Detail', () => {
  test('renders /info hub with all 7 encyclopedia previews and links', async ({ page }) => {
    test.setTimeout(90000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const response = await page.goto('/info/', { waitUntil: 'domcontentloaded' });
    expect(response?.status()).toBe(200);

    // 1. Verify accessible landmark heading
    const heading = page.getByRole('heading', { level: 1 });
    await expect(heading).toBeAttached();
    await expect(heading).toHaveText(/^(Info|База знаний)$/);

    // Check every preview independently of header navigation.
    const sections = page.locator('[data-section-hub]');
    const tabs = sections.getByRole('tablist', { name: /^(Info|База знаний)$/ }).getByRole('tab');
    await expect(tabs).toHaveCount(7);
    const expectedRoutes = [
      '/info/simulacra',
      '/info/matrices',
      '/info/relics',
      '/info/pets',
      '/info/food',
      '/info/cosmetics',
      '/info/arts',
    ];

    for (const [index, route] of expectedRoutes.entries()) {
      const tab = tabs.nth(index);
      await expect(async () => {
        await tab.click();
        await expect(tab).toHaveAttribute('aria-selected', 'true', { timeout: 1000 });
      }).toPass({ timeout: 30000 });
      const preview = sections.getByRole('tabpanel').locator(`article[data-hub-card="${route.split('/').at(-1)}"]`);
      await expect(preview).toBeVisible();
      await expect(preview.locator(':scope > header').getByRole('heading', { level: 2 })).toBeVisible();
      await expect(preview.locator('footer').locator(`a[href^="${route}/"]`).last()).toBeVisible();
    }
  });

  test('navigates from hub to simulacra section and enters character detail view', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/info/', { waitUntil: 'domcontentloaded' });

    // The preview's catalog link (not the header or a selected character link).
    const simLink = page.locator('[data-hub-card="simulacra"] footer').getByRole('link', { name: /Full catalog|Весь каталог/ });
    await simLink.click();
    await page.waitForURL(url => url.pathname.replace(/\/$/, '') === '/info/simulacra' && url.searchParams.get('server') === 'gacha' && !url.searchParams.has('char'));

    // Verify catalog controls are present
    const searchInput = page.locator('input.sim-search-input');
    await expect(searchInput).toBeVisible();

    // Verify character cards are rendered
    const cards = page.locator('[id^="sim-card-"]');
    await expect(cards.first()).toBeVisible({ timeout: 15000 });
    const initialCount = await cards.count();
    expect(initialCount).toBeGreaterThan(0);

    // Filter by search query "Saki"
    await searchInput.fill('Saki');
    const sakiCard = page.locator('[id^="sim-card-"]').filter({ hasText: 'Saki Fuwa' }).first();
    await expect(sakiCard).toBeVisible({ timeout: 10000 });

    // Click character card to enter Detail View
    await sakiCard.click();

    // Verify Detail View navigation and elements
    const backBtn = page.locator('#sim-back-btn');
    await expect(backBtn).toBeVisible({ timeout: 20000 });

    // Verify character detail content (hero card or tabs)
    const mainContent = page.locator('.simulacra-main');
    await expect(mainContent).toContainText(/Saki Fuwa/i);

    // Test pager next character button if available
    const nextBtn = page.locator('#sim-next-char-btn');
    if (await nextBtn.isVisible()) {
      await nextBtn.click();
      await page.waitForTimeout(300);
      await expect(backBtn).toBeVisible();
    }

    // Click back button to return to Catalog Grid
    await backBtn.click();
    await expect(searchInput).toBeVisible();
    await expect(cards.first()).toBeVisible();
  });

  test('navigates to matrices catalog and opens/closes detail modal', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/info/matrices');
    await page.waitForLoadState('domcontentloaded');

    const matrixCards = page.locator('[id^="matrix-card-"]');
    await expect(matrixCards.first()).toBeVisible({ timeout: 15000 });
    await expect.poll(() => matrixCards.evaluateAll(cards => {
      const top = cards[0]?.getBoundingClientRect().top;
      return cards.filter(card => card.getBoundingClientRect().top === top).length;
    })).toBe(2);

    // Click the first matrix card
    await matrixCards.first().click();

    // Detail modal dialog appears
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible({ timeout: 10000 });

    // Close modal via Escape key
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden({ timeout: 5000 });
  });

  test('navigates to relics catalog and opens/closes detail modal', async ({ page }) => {
    await page.goto('/info/relics');
    await page.waitForLoadState('domcontentloaded');

    const relicCards = page.locator('[id^="relic-card-"]');
    await expect(relicCards.first()).toBeVisible({ timeout: 15000 });

    // Click the first relic card
    await relicCards.first().click();

    // Detail modal appears
    const dialog = page.locator('[role="dialog"]');
    await expect(dialog).toBeVisible({ timeout: 10000 });

    // Close modal via Escape key
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden({ timeout: 5000 });
  });

  test('uses resistance icons for relic defense while preserving Physical filtering',async({page})=>{
    await page.goto('/info/relics/?server=gacha&elem=phys');
    const icons=await (await page.request.get('/game-data/relic-resistance-icons.json')).json();
    const defense=page.locator('[id^="relic-card-"] [data-passive-type="def"]');
    await expect(defense.first()).toBeVisible();
    for(const badge of await defense.all()){
      await expect(badge).toContainText('Phys DEF');
      await expect(badge.locator('img')).toHaveAttribute('src',icons.phys);
    }
    await defense.first().locator('xpath=ancestor::*[starts-with(@id,"relic-card-")]').click();
    await expect(page.getByRole('dialog').locator('[data-passive-type="def"] img').first()).toHaveAttribute('src',icons.phys);
    await page.keyboard.press('Escape');
    await page.setViewportSize({width:390,height:844});
    await page.getByRole('button',{name:'Language selector: English',exact:true}).click();
    await page.locator('[data-datamine-language="ru"]').click();
    await expect(defense.first()).toContainText('Физ. защита');
    await expect(defense.first().locator('img')).toHaveAttribute('src',icons.phys);
  });

  test('keeps the food catalog visible after closing a detail card on mobile', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/info/food');
    await page.waitForLoadState('domcontentloaded');

    const cards = page.locator('[id^="dish-card-"]');
    await expect(cards.first()).toBeVisible({ timeout: 15000 });

    await cards.first().click();
    const dialog = page.locator('[role="dialog"]');
    await expect(dialog).toBeVisible({ timeout: 10000 });

    await page.getByRole('button', { name: 'Close modal' }).click();
    await expect(dialog).toBeHidden({ timeout: 5000 });
    await expect(cards.first()).toBeVisible();

    const viewportWidth = await page.evaluate(() => window.innerWidth);
    const documentWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(documentWidth).toBeLessThanOrEqual(viewportWidth);
  });

  test('navigates to simulacra changelog and back to catalog', async ({ page }) => {
    await page.goto('/info/simulacra/changelog');
    await page.waitForLoadState('domcontentloaded');

    const backLink = page.getByRole('link', { name: /Back to Simulacra/i });
    await expect(backLink).toBeVisible();
    const destination = new URL(await backLink.getAttribute('href') ?? '', page.url());
    expect(destination.pathname.replace(/\/$/, '')).toBe('/info/simulacra');
    expect(['gacha', 'mmo']).toContain(destination.searchParams.get('server'));
    await backLink.click();
    await page.waitForURL(url => url.pathname.replace(/\/$/, '') === '/info/simulacra' && url.searchParams.get('server') === destination.searchParams.get('server'));
    await expect(page.locator('input.sim-search-input')).toBeVisible();
  });
});

test.describe('Language Switching & Cookie Persistence', () => {
  test('switches language between EN and RU and persists across reloads and navigation', async ({ page, context }) => {
    // 1. Initial visit to /info in default English
    await page.goto('/info');
    await page.waitForLoadState('domcontentloaded');

    const langTrigger = page.locator('button[data-info-lang-trigger]');
    await expect(langTrigger).toBeVisible();
    await expect(langTrigger).toContainText('EN');

    // 2. Open dropdown and select Russian
    await langTrigger.click();
    const ruOption = page.locator('button[data-datamine-language="ru"]');
    await expect(ruOption).toBeVisible();
    await ruOption.click();

    // Verify trigger updates to RU
    await expect(langTrigger).toContainText('RU');

    // Verify cookie tof_locale is set to 'ru'
    let cookies = await context.cookies();
    let localeCookie = cookies.find((c) => c.name === 'tof_locale');
    expect(localeCookie?.value).toBe('ru');

    // Verify localized heading
    const heading = page.getByRole('heading', { level: 1 });
    await expect(heading).toHaveText('База знаний');

    // 3. Reload page and assert Russian persistence
    await page.reload();
    await page.waitForLoadState('domcontentloaded');

    await expect(langTrigger).toContainText('RU');
    await expect(heading).toHaveText('База знаний');

    // 4. Navigate to /info/simulacra and verify Russian copy persists
    await page.goto('/info/simulacra');
    await page.waitForLoadState('domcontentloaded');

    await expect(langTrigger).toContainText('RU');
    const searchInput = page.locator('input.sim-search-input');
    await expect(searchInput).toBeVisible();
    await expect(searchInput).toHaveAttribute('placeholder', /поиск/i);

    // 5. Switch back to English
    await langTrigger.click();
    const enOption = page.locator('button[data-datamine-language="en"]');
    await expect(enOption).toBeVisible();
    await enOption.click();

    await expect(langTrigger).toContainText('EN');
    await expect(searchInput).toHaveAttribute('placeholder', /search/i);

    // Verify cookie tof_locale is now 'en'
    cookies = await context.cookies();
    localeCookie = cookies.find((c) => c.name === 'tof_locale');
    expect(localeCookie?.value).toBe('en');

    // Reload and verify English persists
    await page.reload();
    await page.waitForLoadState('domcontentloaded');
    await expect(langTrigger).toContainText('EN');
  });
});

test.describe('Responsive Viewports & Adaptive Shell', () => {
  test('desktop viewport (1280x720): renders multi-column grid and inline header navigation', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/info');
    await page.waitForLoadState('domcontentloaded');

    // Header banner and inline nav
    const header = page.locator('header[data-site-header]');
    await expect(header).toBeVisible();
    const navLinks = page.locator('header[data-site-header] nav a');
    await expect(navLinks.first()).toBeVisible();

    // Section cards in desktop grid
    const simCard = page.locator('a[href="/info/simulacra"], a[href="/info/simulacra/"]').first();
    await expect(simCard).toBeVisible();

    // Verify Simulacra catalog desktop layout
    await page.goto('/info/simulacra');
    await page.waitForLoadState('domcontentloaded');

    const searchInput = page.locator('input.sim-search-input');
    await expect(searchInput).toBeVisible();
    const simCards = page.locator('[id^="sim-card-"]');
    await expect(simCards.first()).toBeVisible({ timeout: 15000 });

    // Check that multiple cards fit horizontally without viewport overflow
    const bodyScrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(bodyScrollWidth).toBeLessThanOrEqual(1280);
  });

  test('tablet viewport (768x1024): maintains responsive 2-row header without horizontal overflow', async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.goto('/info');
    await page.waitForLoadState('domcontentloaded');

    const header = page.locator('header[data-site-header]');
    await expect(header).toBeVisible();

    // Verify no unexpected viewport horizontal scroll
    const bodyScrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(bodyScrollWidth).toBeLessThanOrEqual(768);
  });

  test('mobile viewport (390x844): stacks cards and preserves interactive detail navigation', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/info');
    await page.waitForLoadState('domcontentloaded');

    const header = page.locator('header[data-site-header]');
    await expect(header).toBeVisible();

    // Verify cards are visible in mobile viewport
    const simCard = page.locator('a[href="/info/simulacra"], a[href="/info/simulacra/"]').first();
    await expect(simCard).toBeVisible();

    // Navigate to simulacra on mobile
    await page.goto('/info/simulacra');
    await page.waitForLoadState('domcontentloaded');

    const simCards = page.locator('[id^="sim-card-"]');
    await expect(simCards.first()).toBeVisible({ timeout: 15000 });

    // Confirm React has hydrated before leaving the catalog. An SSR card link
    // can otherwise navigate to another SSR document before Back has a handler.
    const searchInput = page.locator('input.sim-search-input');
    await expect(async () => {
      await searchInput.fill('Saki');
      await expect(simCards).toHaveCount(1, { timeout: 1000 });
    }).toPass();
    await expect(simCards.first()).toContainText('Saki Fuwa');

    // Open detail view on mobile
    await simCards.first().click();
    const backBtn = page.locator('#sim-back-btn');
    await expect(backBtn).toBeVisible({ timeout: 20000 });

    // Verify back navigation works on mobile
    await backBtn.click();
    await expect(simCards.first()).toBeVisible();
    await expect(searchInput).toHaveValue('Saki');
    await expect(simCards.first()).toContainText('Saki Fuwa');
    await expect(page).not.toHaveURL(/[?&]char=/);

    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scrollWidth).toBeLessThanOrEqual(395);
  });
});

test('Simulacra links only the matching buff percentages and follows matrix rank', async ({page}) => {
  const response = await page.goto('/info/simulacra/?server=gacha&char=nemesisbs');
  const initial = await response!.text();
  expect(initial.includes('data-hint="Nemesis → Final damage"')).toBe(true);
  expect(initial.includes('ModuleExtraType_Nemesis</code>')).toBe(true);
  const first = page.locator('#advancement-1 .sim-num-hl[data-hint]');
  await expect(first).toHaveText(['10%']);
  await first.hover();
  const hint = page.locator('[data-hint-popup]');
  await expect(hint).toHaveText('Passive weapon effects → Final damage');
  await page.keyboard.press('Escape');
  await expect(hint).toBeHidden();
  await expect(page.locator('#sim-back-btn')).toBeVisible();
  const third = page.locator('#advancement-3 .sim-num-hl[data-hint]');
  await expect(third).toHaveText(['30%', '2%', '2%']);
  await expect(third.first()).toHaveAttribute('data-hint', 'No module → Personal ignore');
  for (const bonus of [third.nth(1), third.nth(2)]) {
    await bonus.hover();
    await expect(hint).toHaveText('Nemesis → Final damage');
    await expect(bonus).toHaveAttribute('aria-describedby', /.+/);
  }
  const matrix = page.locator('#matrix-set4');
  const bonus = matrix.locator('[data-hint*="Final damage"]');
  await expect(bonus).toHaveText('17%');
  await matrix.getByRole('button').first().click();
  await expect(bonus).toHaveText('5%');
  await bonus.focus();
  await expect(hint).toHaveText('Matrices → Final damage · Elemental damage');
  await expect(hint.locator('img')).toHaveCount(0);
  const altered = page.locator('#trait-4000 [data-hint*="Altered"]');
  await altered.hover();
  await expect(hint).toHaveText('Traits → Elemental damage · Altered');
  await expect.poll(() => hint.locator('img').evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
});

test('captures reference states as review artifacts', async ({ page }, testInfo) => {
  for (const [name, url] of [
    ['catalog', '/info/simulacra/?server=gacha'],
    ['gefion', '/info/simulacra/?server=gacha&char=gefion'],
    ['salidy', '/info/simulacra/?server=mmo&char=salidy-mmo'],
  ]) {
    await page.goto(url);
    await expect(page.locator(name === 'catalog' ? '.sim-search-input' : '#sim-back-btn')).toBeVisible();
    await page.screenshot({path: testInfo.outputPath(`${name}.png`)});
  }
});

test('Arts categories persist in query URLs and preserve artwork deep links',async({page})=>{
  await page.goto('/info/arts/?q=');
  await page.waitForLoadState('networkidle');
  const loading=page.locator('.arts-catalog-page button[data-val="loading"]');
  await loading.click();
  await expect(page).toHaveURL(/\?q=&cat=loading$/);
  await page.reload();
  await page.waitForLoadState('networkidle');
  await expect(loading).toHaveAttribute('aria-pressed','true');
  await page.locator('.arts-catalog-page button[data-val="all"]').click();
  await expect(page).toHaveURL(/\?q=$/);
  await page.goto('/info/arts/?cat=character_bg#season_4_huodongzh2_tuozhanbao_bg');
  await page.waitForLoadState('networkidle');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/cat=character_bg$/);
  await page.setViewportSize({width:390,height:844});
  await loading.click();
  await expect(page).toHaveURL(/cat=loading$/);
});

test('Arts keeps tracked additions first in continuous 16:9 rows and shows New on mobile', async ({page, request, context, baseURL}) => {
  const response = await request.get('/game-data/en/runtime/arts.json');
  expect(response.ok()).toBeTruthy();
  const data = await response.json();
  const added = data.items.filter((item: {isNew?: boolean}) => item.isNew);
  expect(added.length).toBeGreaterThan(0);
  const titles = added.map((item: {title: string}) => item.title).sort();
  await page.goto('/info/arts/');
  const cards = page.locator('.arts-catalog-page article');
  await expect(cards.first()).toBeVisible();
  // Reach the end of the additions through the catalog's incremental loading.
  const loadAdditions = async () => {
    await expect.poll(async () => {
      const count = await cards.count();
      if (count <= added.length) await cards.last().scrollIntoViewIfNeeded();
      return count;
    }, {timeout: 20000}).toBeGreaterThan(added.length);
    await cards.first().scrollIntoViewIfNeeded();
  };
  await loadAdditions();
  const first = await cards.evaluateAll((elements, count) => elements.slice(0, count).map(element => element.getAttribute('aria-label')), added.length);
  expect(first.sort()).toEqual(titles);
  const layout = await cards.evaluateAll(elements => elements.map(element => {
    const preview = element.querySelector('img')!.parentElement!;
    const {top, width, height} = preview.getBoundingClientRect();
    return {top: Math.round(top), ratio: width / height};
  }));
  for (const preview of layout) expect(preview.ratio).toBeCloseTo(16 / 9, 2);
  const columns = layout.filter(preview => preview.top === layout[0].top).length;
  expect(columns).toBeGreaterThan(1);
  for (let index = 0; index < layout.length; index++) {
    expect(layout[index].top).toBe(layout[Math.floor(index / columns) * columns].top);
  }
  await page.screenshot({path: 'ignore/documentation-media/generated/arts-discovery-desktop.png', fullPage: true});
  const selected = cards.nth(columns);
  const selectedTitle = await selected.getAttribute('aria-label');
  await selected.focus();
  await selected.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('dialog')).toContainText(selectedTitle!);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.setViewportSize({width: 390, height: 844});
  await page.goto('/info/arts/?cat=new');
  await expect(page.locator('.arts-catalog-page button[data-val="new"]')).toHaveCount(0);
  await loadAdditions();
  await expect(cards.nth(added.length)).toBeVisible();
  await expect(cards.first().getByText('New', {exact: true})).toBeVisible();
  await context.addCookies([{name: 'tof_locale', value: 'ru', url: baseURL!}]);
  await page.reload();
  await expect(cards.first().getByText('Новые', {exact: true})).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({path: 'ignore/documentation-media/generated/arts-discovery-mobile-ru.png', fullPage: true});
});

test('Simulacra disclosures keep their height after closing and reopening',async({page})=>{
  await page.goto('/info/simulacra/?server=gacha&char=gefion',{waitUntil:'domcontentloaded'});
  const item=page.locator('#advancement-4');
  const summary=item.locator('> summary');
  await expect(summary).toBeVisible();
  await expect(item).toHaveAttribute('open','');
  await page.evaluate(()=>document.fonts.ready);
  const original=await item.evaluate(node=>node.getBoundingClientRect().height);
  await expect(async()=>{
    if(await item.getAttribute('open')!==null)await summary.press('Enter');
    await expect(item).not.toHaveAttribute('open','',{timeout:600});
  }).toPass();
  await expect.poll(()=>item.evaluate(node=>node.getBoundingClientRect().height)).toBeLessThan(original);
  await summary.press('Enter');
  await expect(item).toHaveAttribute('open','');
  // A retained animation fill used to leave the panel taller by its padding.
  await expect.poll(()=>item.evaluate(node=>Math.round(node.getBoundingClientRect().height))).toBe(Math.round(original));
  await page.waitForTimeout(500);
  expect(Math.round(await item.evaluate(node=>node.getBoundingClientRect().height))).toBe(Math.round(original));
});

test('Cosmetics titles fit the preview and show only tracked additions in EN and RU', async ({page, context, baseURL, request}) => {
  test.setTimeout(120000);
  const journal = await (await request.get('/game-data/changelog/cosmetics.json')).json();
  const latest = journal.batches.at(-1);
  const series = (version: string | null) => version?.match(/^\d+\.\d+(?=\.|$)/)?.[0];
  const active = new Set(journal.batches.slice(1).filter((b: {version: string | null}) =>
    b === latest || (series(latest.version) && series(b.version) === series(latest.version))).flatMap((b: {keys: string[]}) => b.keys));
  for (const [locale, width] of [['en', 1440], ['ru', 390]] as const) {
    await context.addCookies([{name: 'tof_locale', value: locale, url: baseURL!}]);
    await page.setViewportSize({width, height: 850});
    const {items} = await (await request.get('/game-data/' + locale + '/runtime/cosmetics.json')).json();
    for (const name of ['Evening Tide', 'Friend From Afar', 'Clock Wreath', 'Christmas Wishes', 'Snowy Night Smile Giftbox']) {
      const item = items.find((row: {name_en?: string}) => row.name_en === name);
      const title = locale === 'ru' ? item.name_ru || item.name : name;
      await page.goto('/info/cosmetics/?q=' + encodeURIComponent(title));
      const card = page.getByRole('button', {name: title, exact:true}).first();
      const image = card.locator('img').last();
      await expect(image).toBeVisible();
      const size = await image.evaluate(async (img: HTMLImageElement) => {
        await img.decode();
        const bounds = img.getBoundingClientRect(), stage = img.closest('article')!.firstElementChild!.getBoundingClientRect();
        return {fit: getComputedStyle(img).objectFit, scale: Math.min(bounds.width, bounds.height) / Math.min(stage.width, stage.height),
          inside: bounds.left >= stage.left && bounds.right <= stage.right + 1 && bounds.top >= stage.top && bounds.bottom <= stage.bottom + 1};
      });
      expect(size.fit).toBe('contain');
      expect(size.inside).toBe(true);
      if (item.category === 'titles') expect(size.scale).toBeGreaterThan(.65);
      await expect(card.getByText(locale === 'ru' ? 'Новые' : 'New', {exact:true})).toHaveCount(active.has(item.category + ':' + item.id) ? 1 : 0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
  }
});
