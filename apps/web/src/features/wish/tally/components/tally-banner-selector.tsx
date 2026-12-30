'use client';

import { localeText } from '@/lib/i18n/text';
import { localized } from '@tof-hub/i18n';
import React from 'react';
import Image from 'next/image';
import { Badge } from '@tof-hub/ui';
import type { WishBannerDto, WishTallyBannerSummary } from '@tof-hub/game-domain';
import { WISH_TRANSLATIONS, type WishLocale } from '../../wish-i18n';
import { formatTallyCount, tallyBannerDisplay } from '../tally-display';
import { formatBannerDate } from '../../format-pull-date';

interface TallyBannerSelectorProps {
  selectedBannerId: string;
  onSelectBannerId: (id: string) => void;
  selectedCategory: string;
  onSelectCategory: (category: string) => void;
  banner: WishBannerDto;
  summary: WishTallyBannerSummary;
  allSummaries: WishTallyBannerSummary[];
  locale: WishLocale;
}

export function TallyBannerSelector({
  selectedBannerId,
  onSelectBannerId,
  selectedCategory,
  onSelectCategory,
  banner,
  summary,
  allSummaries,
  locale,
}: TallyBannerSelectorProps) {
  const t = localized(WISH_TRANSLATIONS, locale) ?? WISH_TRANSLATIONS.en;

  const categories = [
    { id: 'all', label: localeText(locale)('All Banners', 'Все баннеры') },
    { id: 'weapon_limited', label: t.tallyCategoryLimitedWeapon },
    { id: 'matrix_limited', label: t.tallyCategoryLimitedMatrix },
    { id: 'standard_weapon', label: t.tallyCategoryStandardWeapon },
    { id: 'standard_matrix', label: t.tallyCategoryStandardMatrix },
    { id: 'black_nucleus', label: t.tallyCategoryBlackNucleus },
  ];

  const filteredBanners = allSummaries.filter((b) => {
    if (selectedCategory === 'all') return true;
    return b.banner_type === selectedCategory;
  });

  const { title, character, splash } = tallyBannerDisplay(summary, locale);

  return (
    <div className="space-y-6">
      {/* Category Pills */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-thin">
        {categories.map((cat) => {
          const isActive = selectedCategory === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              aria-pressed={isActive}
              onClick={() => onSelectCategory(cat.id)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all duration-200 border ${
                isActive
                  ? 'bg-amber-500/20 text-amber-300 border-amber-500/50 shadow-sm shadow-amber-500/20'
                  : 'bg-[#151926] text-[#9ca3af] border-white/5 hover:text-white hover:border-white/20'
              }`}
            >
              {cat.label}
            </button>
          );
        })}
      </div>

      {/* Banner Cards Ribbon */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
        {filteredBanners.map((item) => {
          const isSelected = item.banner_id === selectedBannerId;
          const display = tallyBannerDisplay(item, locale);

          return (
            <button
              key={item.banner_id}
              type="button"
              aria-pressed={isSelected}
              onClick={() => onSelectBannerId(item.banner_id)}
              className={`flex min-w-0 items-center gap-2 rounded-lg border p-2.5 text-left transition-colors ${
                isSelected
                  ? 'bg-amber-500/10 border-amber-500/60'
                  : 'bg-[var(--surface-panel)]/80 hover:bg-[#181e2e] border-white/10 hover:border-white/25 text-[#9ca3af]'
              }`}
            >
              {display.icon && (
                <span className="relative h-9 w-9 shrink-0 overflow-hidden rounded-md bg-black/30">
                  <Image src={display.icon} alt="" fill sizes="36px" className="object-contain" unoptimized />
                </span>
              )}
              <span className="min-w-0 [overflow-wrap:anywhere]">
                <span className={`block text-xs font-bold leading-snug ${isSelected ? 'text-amber-300' : 'text-white'}`}>
                  {display.title}
                </span>
                {display.character && <span className="block text-xs text-[#b7bdc9]">{display.character}</span>}
                <span className="mt-1 block text-[0.6875rem] text-[#b7bdc9]">
                  {formatTallyCount(item.total_pulls, 'wishes', locale)}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      {/* Featured Banner Hero Card */}
      <div className="relative isolate rounded-xl border border-white/10 bg-[var(--surface-panel)] overflow-hidden">
        {splash ? (
          <div className="absolute inset-y-0 right-0 w-full md:w-[70%] pointer-events-none" aria-hidden="true">
            <Image
              src={splash}
              alt=""
              fill
              sizes="(max-width: 768px) 100vw, 70vw"
              className="object-cover object-[72%_center] opacity-75 md:opacity-90"
              priority
              unoptimized
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[var(--surface-panel)] via-[var(--surface-panel)]/70 to-[var(--surface-panel)]/15 md:bg-gradient-to-r md:from-[var(--surface-panel)] md:via-[var(--surface-panel)]/75 md:to-transparent" />
            <div className="absolute inset-0 bg-gradient-to-b from-[var(--surface-panel)]/20 via-transparent to-[var(--surface-panel)]/35" />
          </div>
        ) : null}

        <div className="relative z-10 p-4 sm:p-6">
          {/* Banner Meta Info */}
          <div className="w-full space-y-3 md:max-w-[68%]">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="warning" size="sm" className="font-semibold uppercase tracking-wider">
                {banner.banner_type === 'weapon_limited'
                  ? (localeText(locale)('Limited Weapon', 'Ивентовое оружие'))
                  : banner.banner_type === 'matrix_limited'
                  ? (localeText(locale)('Limited Matrices'))
                  : banner.banner_type === 'black_nucleus'
                  ? (localeText(locale)('Black Nucleus', 'Фиолетовые крутки'))
                  : (localeText(locale)('Standard Order', 'Стандартный заказ'))}
              </Badge>
              {banner.pity_target > 0 && (
                <Badge variant="info" size="sm">
                  {banner.pity_target} {localeText(locale)('Pity Target')}
                </Badge>
              )}

            </div>

            <div>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight font-sans">
                {title}
              </h2>
              <p className="mt-1 text-xs text-[#cbd5e1] sm:text-sm">
                {character && <>{character} · </>}{formatBannerDate(summary.start_date, locale)} — {formatBannerDate(summary.end_date, locale)}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
