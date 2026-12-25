import {test,expect} from '@playwright/test';
import roster from '../../apps/web/src/features/main-hub/branch-roster.json';
const labels=Object.values(roster).flatMap(group=>Object.values(group));
const tracker={schemaVersion:1,mode:'live',branches:Object.entries(roster).flatMap(([group, branches])=>
 Object.entries(branches).map(([id,label])=>({id,label,group,branch:id,sourceUrl:'https://example.test/version',
 version:'1.2.3',changedAt:'2026-10-30T10:00:00Z',checkedAt:new Date().toISOString(),attemptedAt:null,error:false,
 history:[{id:'fixture-'+id,version:'1.2.3',observedAt:'2026-10-30T10:00:00Z',precision:'instant',origin:'monitor',resourceBranch:id,sourceUrl:'https://example.test/version'}],
 })))};
for(const locale of ['en','ru']){
 test('public main hub navigation and live version dialog: '+locale,async({page,context,baseURL})=>{
  await context.addCookies([{name:'tof_locale',value:locale,url:baseURL!}]);
  await page.route('**/api/v1/version-status/tracker',route=>route.fulfill({json:tracker}));
  await page.goto('/');
  await expect(page.locator('[data-main-hub]')).toHaveCount(3);
  await expect(page.getByRole('main')).toBeVisible();
  for(const href of ['/info/','/tools/','/datamine/'])await expect(page.locator(`main a[href="${href}"]`).first()).toBeVisible();
  await expect(page.locator('[data-version-group]')).toHaveCount(4);
  for(const label of labels) await expect(page.getByRole('button',{name:new RegExp('^'+label)})).toBeVisible();
  await expect(page.locator('[data-version-group] button strong')).toHaveText(Array(8).fill('1.2.3'));
  const trigger=page.getByRole('button',{name:/^Global Live/});
  await trigger.focus();await trigger.press('Enter');
  const dialog=page.getByRole('dialog');
  await expect(dialog).toBeVisible();await expect(dialog).toContainText('1.2.3');
  await page.keyboard.press('Escape');await expect(dialog).toHaveCount(0);await expect(trigger).toBeFocused();
  for(const width of [390,320]){
   await page.setViewportSize({width,height:844});
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  }
 });
}
for(const locale of ['en','ru']){
 for(const viewport of [{width:1920,height:1080},{width:2560,height:1440}]){
  test(`public main hub fits desktop: ${locale}, ${viewport.width}`,async({page,context,baseURL})=>{
   await context.addCookies([{name:'tof_locale',value:locale,url:baseURL!}]);
   await page.setViewportSize(viewport);
   await page.route('**/api/v1/version-status/tracker',route=>route.fulfill({json:tracker}));
   await page.goto('/');
   await expect(page.locator('[data-version-group="live"] button').first()).toBeVisible();
   for(const card of await page.locator('[data-main-hub]').all())await expect(card).toBeInViewport({ratio:1});
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
   expect(await page.evaluate(()=>document.documentElement.scrollHeight<=innerHeight+1)).toBe(true);
  });
 }
}

test('public version tracker retains all names and no history when source fails',async({page})=>{
 await page.route('**/api/v1/version-status/tracker',route=>route.fulfill({status:503,json:{message:'Unavailable'}}));
 await page.goto('/');
 const rows=page.locator('[data-version-group] button');
 await expect(rows).toHaveCount(8);
 for(const label of labels) await expect(page.getByRole('button',{name:new RegExp('^'+label)})).toBeDisabled();
 await expect(rows.locator('strong')).toHaveText(Array(8).fill('—'));
 await expect(rows.locator('time')).toHaveCount(0);
});
test('standalone live-only backend does not invent observations for other named branches',async({page})=>{
 await page.route('**/api/v1/version-status/tracker',route=>route.fulfill({json:{...tracker,branches:tracker.branches.slice(0,2)}}));
 await page.goto('/');
 await expect(page.locator('[data-version-group] button strong')).toHaveText(['1.2.3','1.2.3', ...Array(6).fill('—')]);
 await expect(page.locator('[data-version-group] button:disabled')).toHaveCount(6);
});
