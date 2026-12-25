import type { Locale } from "@tof-hub/i18n";
import type { HandbookMode } from "../contracts/handbook";
import type {
  BrainfieldPreview,
  EnhancementPreview,
  GearOdds,
  SuppressorPreview,
} from "./handbook-preview-data";
import type { MultypePreview } from "./multype-preview-data";

export type ReferencePreviews = {
  gear: GearOdds;
  suppressor: SuppressorPreview;
  enhancement: EnhancementPreview;
  brainfield: BrainfieldPreview;
  multype: MultypePreview;
};
export type ReferenceSection = keyof ReferencePreviews;
export const REFERENCE_PREVIEW_TTL_MS = 60_000;

/** Modes only participate in the key when they change the projection. */
export function referenceMode(section: ReferenceSection, mode: HandbookMode): HandbookMode {
  return section === "gear" || section === "suppressor"
    ? mode
    : section === "brainfield"
      ? "mmo"
      : "gacha";
}
export function referencePreviewKey(locale: Locale, section: ReferenceSection, mode: HandbookMode) {
  return `${locale}:${section}:${referenceMode(section, mode)}`;
}
export function referencePreviewUrl(locale: Locale, section: ReferenceSection, mode: HandbookMode) {
  return `/api/datamine/preview/${section}/?${new URLSearchParams({ locale, server: referenceMode(section, mode) })}`;
}

/** The compact payload needed for the initial hub and both default gear modes. */
export type ReferencePreviewSeed = {
  locale: Locale;
  gearGacha: GearOdds | null;
  gearMmo: GearOdds | null;
  multype: MultypePreview | null;
};
export function readReferenceSeed<K extends ReferenceSection>(
  seed: ReferencePreviewSeed | null | undefined,
  locale: Locale,
  section: K,
  mode: HandbookMode,
): ReferencePreviews[K] | undefined {
  if (seed?.locale !== locale) return undefined;
  const value =
    section === "multype"
      ? seed.multype
      : section === "gear"
        ? mode === "mmo"
          ? seed.gearMmo
          : seed.gearGacha
        : null;
  return value == null ? undefined : (value as ReferencePreviews[K]);
}
