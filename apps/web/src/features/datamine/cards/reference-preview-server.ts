import "server-only";
import {dataminePreviewServerKey,forgetPreviousPreviewRevision} from './preview-revision-server';

import type { Locale } from "@tof-hub/i18n";
import type { HandbookMode } from "../contracts/handbook";
import {
  brainfieldPreview,
  enhancementPreview,
  gearOdds,
  suppressorPreview,
} from "./handbook-preview-data";
import { multypePreview } from "./multype-preview-data";
import {
  referenceMode,
  referencePreviewKey,
  REFERENCE_PREVIEW_TTL_MS,
  type ReferencePreviewSeed,
  type ReferencePreviews,
  type ReferenceSection,
} from "./reference-preview-contract";

type Projection = ReferencePreviews[ReferenceSection];
type Entry = { promise: Promise<Projection | null>; expiresAt: number };
// Only localized compact projections are held in memory, never the source tables.
// Keys are limited to the supported locales and the seven actual variants.
const compact = new Map<string, Entry>();
function build(
  section: ReferenceSection,
  locale: Locale,
  mode: HandbookMode,
): Promise<Projection | null> {
  switch (section) {
    case "gear":
      return gearOdds(locale, mode);
    case "suppressor":
      return suppressorPreview(locale, mode);
    case "enhancement":
      return enhancementPreview(locale);
    case "brainfield":
      return brainfieldPreview(locale);
    case "multype":
      return multypePreview(locale);
  }
}
export function loadReferencePreview<K extends ReferenceSection>(
  section: K,
  locale: Locale,
  mode: HandbookMode = "gacha",
): Promise<ReferencePreviews[K] | null> {
  const now = Date.now(),
    publicKey = referencePreviewKey(locale, section, mode),
    key=dataminePreviewServerKey(publicKey,section==='multype'?locale:undefined);
  forgetPreviousPreviewRevision(compact,key,publicKey);
  for (const [id, value] of compact) if (value.expiresAt <= now) compact.delete(id);
  let entry = compact.get(key);
  if (!entry) {
    const pending: Entry = { expiresAt: Infinity, promise: Promise.resolve(null) };
    pending.promise = build(section, locale, referenceMode(section, mode)).then(
      (data) => {
        if (data) pending.expiresAt = Date.now() + REFERENCE_PREVIEW_TTL_MS;
        else if (compact.get(key) === pending) compact.delete(key);
        return data;
      },
      (error) => {
        if (compact.get(key) === pending) compact.delete(key);
        throw error;
      },
    );
    compact.set(key, pending);
    entry = pending;
  }
  return entry.promise as Promise<ReferencePreviews[K] | null>;
}
export async function loadReferencePreviewSeed(locale: Locale): Promise<ReferencePreviewSeed> {
  // The Gacha/MMO gear projections share the same request-scoped native dataset read.
  const [gearGacha, gearMmo, multype] = await Promise.all([
    loadReferencePreview("gear", locale, "gacha").catch(() => null),
    loadReferencePreview("gear", locale, "mmo").catch(() => null),
    loadReferencePreview("multype", locale).catch(() => null),
  ]);
  return { locale, gearGacha, gearMmo, multype };
}

/** Warm page reloads may reuse completed compact projections; cold sources stay lazy. */
export async function readCachedReferencePreviewSeed(locale:Locale):Promise<ReferencePreviewSeed>{
  const read=<K extends ReferenceSection>(section:K,mode:HandbookMode='gacha')=>{
    const entry=compact.get(dataminePreviewServerKey(referencePreviewKey(locale,section,mode),section==='multype'?locale:undefined));
    if(!entry||!Number.isFinite(entry.expiresAt)||entry.expiresAt<=Date.now())return Promise.resolve(null);
    return entry.promise.catch(()=>null) as Promise<ReferencePreviews[K]|null>;
  };
  const [gearGacha,gearMmo,multype]=await Promise.all([read('gear','gacha'),read('gear','mmo'),read('multype')]);
  return {locale,gearGacha,gearMmo,multype};
}