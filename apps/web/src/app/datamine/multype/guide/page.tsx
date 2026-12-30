import { translateUiText } from "@tof-hub/i18n";
import type { Metadata } from "next";
import { resolveServerLocale } from "@/lib/i18n/server";
import { buildMetadata } from "@/lib/seo";
import { GUIDE_COPY } from "@/features/datamine/multype/guide/guide-copy";
import { MultypeGuideView } from "@/features/datamine/multype/guide/multype-guide-view";

export async function generateMetadata(): Promise<Metadata> {
  const { locale } = await resolveServerLocale();
  const t = GUIDE_COPY[locale];
  return buildMetadata({
    title: translateUiText('Multype guide', locale),
    description: t.metaDesc,
    path: "/datamine/multype/guide/",
  });
}

export default function MultypeGuidePage() {
  return <MultypeGuideView />;
}
