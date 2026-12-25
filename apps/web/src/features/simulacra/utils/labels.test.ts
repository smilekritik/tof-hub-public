import {describe, expect, it} from 'vitest';
import {SUPPORTED_LOCALES, type Locale} from '@tof-hub/i18n';
import {getSimulacraStrings} from '../copy';
import {localizeComboStep} from './labels';

const expected: Record<Locale, [string, string, string]> = {
  en: ['Attack', 'Hold Attack', 'Jump'],
  ru: ['Атака', 'Удерживать атаку', 'Прыжок'],
  de: ['Angriff', 'Angriff halten', 'Sprung'],
  es: ['Ataque', 'Mantener ataque', 'Salto'],
  fr: ['Attaque', 'Maintenir l’attaque', 'Saut'],
  id: ['Serangan', 'Tahan serangan', 'Lompat'],
  ja: ['攻撃', '攻撃長押し', 'ジャンプ'],
  ko: ['공격', '공격 길게 누르기', '점프'],
  pt: ['Ataque', 'Manter ataque', 'Salto'],
  th: ['โจมตี', 'กดโจมตีค้าง', 'กระโดด'],
  'zh-CN': ['攻击', '长按普攻', '跳跃'],
  'zh-Hans': ['攻击', '长按普攻', '跳跃'],
  'zh-Hans-SG': ['攻击', '长按普攻', '跳跃'],
};

describe('combat combo action labels', () => {
  for (const locale of SUPPORTED_LOCALES) {
    it(`localizes all known action steps in ${locale}`, () => {
      const words = getSimulacraStrings(locale);
      const [attack, holdAttack, jump] = expected[locale];
      expect(localizeComboStep('Attack', locale, words)).toBe(attack);
      expect(localizeComboStep('Normal Attack', locale, words)).toBe(attack);
      expect(localizeComboStep('Hold Attack', locale, words)).toBe(holdAttack);
      expect(localizeComboStep('Hold', locale, words)).toBe(words.comboWordHold);
      expect(localizeComboStep('Jump', locale, words)).toBe(jump);
      expect(localizeComboStep('Air', locale, words)).toBe(jump);
      expect(localizeComboStep('Dodge', locale, words)).toBe(words.comboWordDodge);
      expect(localizeComboStep('Dodge Forward', locale, words)).toBe(words.comboWordDodgeForward);
      expect(localizeComboStep('Dodge Back', locale, words)).toBe(words.comboWordDodgeBack);
      if (locale !== 'en') {
        expect(words.comboWordDodge).not.toBe('Dodge');
        expect(words.comboWordDodgeForward).not.toBe('Dodge Forward');
        expect(words.comboWordDodgeBack).not.toBe('Dodge Back');
      }
    });
  }
});
