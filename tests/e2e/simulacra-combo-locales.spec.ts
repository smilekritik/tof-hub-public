import {expect, test} from '@playwright/test';

const cases = [
  ['en', 'Attack', 'Hold Attack'],
  ['ru', 'Атака', 'Удерживать атаку'],
  ['de', 'Angriff', 'Angriff halten'],
  ['es', 'Ataque', 'Mantener ataque'],
  ['fr', 'Attaque', 'Maintenir l’attaque'],
  ['id', 'Serangan', 'Tahan serangan'],
  ['ja', '攻撃', '攻撃長押し'],
  ['ko', '공격', '공격 길게 누르기'],
  ['pt', 'Ataque', 'Manter ataque'],
  ['th', 'โจมตี', 'กดโจมตีค้าง'],
  ['zh-CN', '攻击', '长按普攻'],
  ['zh-Hans', '攻击', '长按普攻'],
  ['zh-Hans-SG', '攻击', '长按普攻'],
] as const;

for (const [locale, attack, hold] of cases) {
  test(`Nemesis combo controls are localized in ${locale}`, async ({page, context, baseURL}) => {
    test.setTimeout(60000);
    await context.addCookies([{name: 'tof_locale', value: locale, url: baseURL!}]);
    await page.setViewportSize({width: 390, height: 844});
    await page.goto('/info/simulacra/?server=gacha&char=nemesisbs#skill-GA_FPlayerNemesisBSMelee_Melee', {waitUntil: 'domcontentloaded'});
    const attackChip = page.locator('#skill-GA_FPlayerNemesisBSMelee_Melee [class*="simComboChip"]').first();
    const holdChip = page.locator('#skill-GA_FPlayerNemesisBSMelee_BranchMelee [class*="simComboChip"]').filter({hasText: hold}).first();
    await expect(attackChip).toHaveText(attack);
    await expect(attackChip).toHaveAttribute('title', attack);
    await expect(holdChip).toHaveText(hold);
    await expect(holdChip).toHaveAttribute('title', hold);
    await holdChip.scrollIntoViewIfNeeded();
    const image = holdChip.locator('img');
    const src = locale === 'en' || locale === 'ru' || locale === 'de'
      ? new RegExp(`/L10N/${locale}/.*changan_L10N\\.webp$`)
      : /\/Resources\/UI\/equiptips\/Skill\/jinengzhaoshu_zhaoshu_gongji\.webp$/;
    await expect(image).toHaveAttribute('src', src);
    await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    const bounds = (await holdChip.boundingBox())!;
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(391);
  });
}
