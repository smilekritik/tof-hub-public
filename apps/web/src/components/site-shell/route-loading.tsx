"use client";

import { LoadingState } from "@tof-hub/ui";
import { useI18n } from "@/lib/i18n";

export function RouteLoading() {
  const { t } = useI18n();
  return (
    <LoadingState
      fullPage
      message={t("common.routeLoading", { section: t("common.routeSectionFallback") })}
    />
  );
}
