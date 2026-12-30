import { gameAsset } from '@tof-hub/game-assets';
import type { WishTallyBannerSummary } from '@tof-hub/game-domain';
import { formatNumber } from '@/lib/i18n/format';
import { localeText } from '@/lib/i18n/text';
import type { WishLocale } from '../wish-i18n';

// Older API records can still contain Unreal paths alongside published artwork URLs.
function bannerAsset(path: string) {
  return /^\/Game\//i.test(path) ? gameAsset(path) : path;
}

export function tallyBannerDisplay(item: WishTallyBannerSummary, locale: WishLocale) {
  const title = (locale === 'ru' ? item.banner_name_ru || item.banner_name : item.banner_name).trim();
  const name = (locale === 'ru' ? item.featured_character_ru || item.featured_character : item.featured_character).trim();
  return {
    title: title || name,
    character: title && name !== title ? name : '',
    icon: bannerAsset(item.icon),
    splash: bannerAsset(item.splash),
  };
}

const russianPlural = new Intl.PluralRules('ru');
const forms = {
  wishes: { one: 'крутка', few: 'крутки', many: 'круток', other: 'крутки' },
  profiles: { one: 'профиль', few: 'профиля', many: 'профилей', other: 'профиля' },
};

export function formatTallyCount(count: number, unit: keyof typeof forms, locale: WishLocale) {
  const value = formatNumber(count, locale);
  if (locale === 'ru') {
    const form = russianPlural.select(count);
    const word = forms[unit];
    return `${value} ${form === 'one' || form === 'few' || form === 'many' ? word[form] : word.other}`;
  }
  if (locale === 'en') return `${value} ${count === 1 ? (unit === 'wishes' ? 'wish' : 'profile') : unit}`;
  const t = localeText(locale);
  return `${value} ${unit === 'wishes' ? t('wishes') : t('profiles')}`;
}
