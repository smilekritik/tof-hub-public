import { localized } from "@tof-hub/i18n";
import type { Metadata } from "next";
import { InfoHubView, INFO_HUB_COPY } from "@/features/info-hub";
import { loadInfoHubPreview } from "@/features/info-hub/info-preview.server";
import { buildMetadata } from "@/lib/seo";
import { resolveServerLocale } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { locale } = await resolveServerLocale();
  return buildMetadata({
    title: "Info",
    description: localized(INFO_HUB_COPY, locale)?.heroSubtitle ?? INFO_HUB_COPY.en.heroSubtitle,
    path: "/info/",
  });
}

export default async function InfoHubPage() {
  const { locale } = await resolveServerLocale();
  const preview = await loadInfoHubPreview(locale);
  return <InfoHubView preview={preview} />;
}
