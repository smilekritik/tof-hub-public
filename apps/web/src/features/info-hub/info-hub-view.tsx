"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/lib/i18n";
import { localized } from "@tof-hub/i18n";
import { localeText } from "@/lib/i18n/text";
import { SectionHubLayout } from "@/components/section-hub";
import { INFO_NAV_ITEMS } from "@/components/site-shell/site-navigation";
import { SimulacraShowcase } from "./simulacra-showcase";
import { InfoCatalogShowcase } from "./catalog-showcase";
import type { InfoHubPreview } from "./preview-data";
import { prepareInfoImages, simulacrumHeroArt } from "./prepare-preview";
import { INFO_SECTION_CARDS } from "./constants";
import { INFO_HUB_COPY } from "./copy";

export interface InfoHubViewProps {
  preview: InfoHubPreview;
}

export function InfoHubView({ preview }: InfoHubViewProps) {
  const { locale } = useI18n(), t = localeText(locale);
  const router = useRouter();
  const [refreshing, startTransition] = useTransition();
  const retry = () => startTransition(() => router.refresh());
  // Locale changes refresh the server projection. The preceding snapshot remains
  // mounted until the new locale arrives; no blank tab or partial catalog state.
  const loading = refreshing || preview.locale !== locale;
  const copy = localized(INFO_HUB_COPY, locale);
  const descriptions: Record<string, string> = {
    simulacra: t("Characters, weapons, skills and stats.", "Персонажи, оружие, навыки и статы."),
    matrices: t("Set effects and their carriers.", "Эффекты комплектов и их носители."),
    relics: t("Effects, advancements and cooldowns.", "Эффекты, улучшения и перезарядка."),
    pets: t("Combat servants, skills and modules.", "Боевые спутники, навыки и модули."),
    food: t("Food effects and recipes.", "Эффекты блюд и рецепты."),
    cosmetics: t("Outfits, avatars, frames and titles.", "Костюмы, аватары, рамки и титулы."),
    arts: t("Game artwork and wallpapers.", "Иллюстрации и обои из игры."),
  };
  const matrix = preview.matrices?.rows[0], relic = preview.relics?.gacha.rows[0],
    pet = preview.pets?.modes.gacha.rows[0], dish = preview.food?.dishes.rows[0], art = preview.arts?.rows[0];
  const images: Record<string, readonly (string | null | undefined)[]> = {
    simulacra: [simulacrumHeroArt(preview.simulacra?.gacha.rows[0])],
    matrices: [matrix?.icon || matrix?.piece_icon || matrix?.suit_portrait],
    relics: [relic?.drawing || relic?.card_image || relic?.item_icon],
    pets: [pet?.photo || pet?.icon],
    food: [dish?.icon],
    cosmetics: preview.cosmetics?.records.slice(0, 2).map(row => row.image) ?? [],
    arts: [art?.webpUrl || art?.url],
  };
  return (
    <SectionHubLayout
      title={t("Info", "База знаний")}
      gridLabel={copy.sectionsAria}
      kind="info"
      showcase={INFO_NAV_ITEMS.map((entry) => ({
        id: entry.id,
        title: localized(entry.label, locale),
        shortTitle: localized(entry.label, locale),
        description: descriptions[entry.id],
        prepare: () => prepareInfoImages(images[entry.id] ?? []),
      }))}
    >
      <SimulacraShowcase data={preview} copy={copy} loading={loading} retry={retry} />
      {INFO_SECTION_CARDS.map((card) => (
        <InfoCatalogShowcase key={card.id} card={card} data={preview} loading={loading} retry={retry} />
      ))}
    </SectionHubLayout>
  );
}
