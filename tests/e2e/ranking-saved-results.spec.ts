import {expect,test} from '@playwright/test';

const examples=[
  {locale:'en',pending:'The updated rankings are not ready yet.',saved:'Showing results saved on',action:'Check for updates',width:1280},
  {locale:'ru',pending:'Новый рейтинг пока не готов.',saved:'Показаны результаты, сохранённые',action:'Проверить обновление',width:320},
] as const;

for(const {locale,pending,saved,action,width} of examples){
  test(`ranking explains the saved result without implying a live calculation (${locale})`,async({context,page,baseURL})=>{
    await context.addCookies([{name:'tof_locale',value:locale,url:baseURL!}]);
    await page.setViewportSize({width,height:800});
    const snapshotAt='2026-12-23T04:01:04.000Z';
    let state:'saved'|'updating'|'current'='saved';
    await page.route('**/api/v1/ranking/players?**',route=>route.fulfill({json:{
      available:true,entries:[],total:0,overall:0,
      ...(state==='current'?{}:{updating:true}),...(state==='saved'?{snapshotAt}:{}),
    }}));
    await page.goto('/tools/ranking/');
    const notice=page.getByRole('status').filter({hasText:pending});
    const button=page.getByRole('button',{name:action,exact:true});
    await expect(notice).toContainText(saved);
    await expect(notice.locator('time')).toHaveAttribute('datetime',snapshotAt);
    const displayTime=await page.evaluate(({snapshotAt,locale})=>new Date(snapshotAt).toLocaleString(locale,{year:'numeric',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'}),{snapshotAt,locale});
    await expect(notice.locator('time')).toHaveText(displayTime);
    for(const target of [notice,button]){
      const box=await target.boundingBox();
      expect(box).not.toBeNull();expect(box!.x).toBeGreaterThanOrEqual(0);expect(box!.x+box!.width).toBeLessThanOrEqual(width+1);
    }
    state='updating';await button.click();
    await expect(notice).toHaveText(pending);await expect(notice.locator('time')).toHaveCount(0);
    state='current';await button.click();
    await expect(notice).toHaveCount(0);await expect(button).toHaveCount(0);
  });
}
