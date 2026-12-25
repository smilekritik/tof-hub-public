"use client";

import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { Locale } from "@tof-hub/i18n";
import { useI18n } from "@/lib/i18n";
import type { HandbookMode } from "../contracts/handbook";
import {
  readReferenceSeed,
  referenceMode,
  referencePreviewKey,
  referencePreviewUrl,
  REFERENCE_PREVIEW_TTL_MS,
  type ReferencePreviewSeed,
  type ReferencePreviews,
  type ReferenceSection,
} from "./reference-preview-contract";

type Projection = ReferencePreviews[ReferenceSection];
type Cached<T = Projection> = { value: T; receivedAt: number };
type SeedState = { seed: ReferencePreviewSeed; receivedAt: number };
const Seed = createContext<SeedState | null>(null);
const seedTimes = new WeakMap<ReferencePreviewSeed, number>();
function seedState(seed: ReferencePreviewSeed | null | undefined): SeedState | null {
  if (!seed) return null;
  let receivedAt = seedTimes.get(seed);
  if (receivedAt === undefined) {
    receivedAt = Date.now();
    seedTimes.set(seed, receivedAt);
  }
  return { seed, receivedAt };
}
// Mounted panels, pointer/focus intent and resumed panels share the same small cache.
// Locale and actual data mode are part of the key; no cross-locale/mode fallback.
const resolved = new Map<string, Cached>();
const pending = new Map<string, Promise<Projection>>();
const MAX_ENTRIES = 84;
function remember(key: string, value: Projection, receivedAt = Date.now()) {
  const previous = resolved.get(key);
  if (previous && previous.receivedAt > receivedAt) return;
  resolved.delete(key);
  resolved.set(key, { value, receivedAt });
  while (resolved.size > MAX_ENTRIES) {
    const oldest = resolved.keys().next().value;
    if (oldest === undefined) break;
    resolved.delete(oldest);
  }
}
function read<K extends ReferenceSection>(
  locale: Locale,
  section: K,
  mode: HandbookMode,
  seed: SeedState | null,
): Cached<ReferencePreviews[K]> | undefined {
  const key = referencePreviewKey(locale, section, mode);
  const cache =
    typeof window === "undefined"
      ? undefined
      : (resolved.get(key) as Cached<ReferencePreviews[K]> | undefined);
  const initial = readReferenceSeed(seed?.seed, locale, section, mode);
  if (initial !== undefined && seed && (!cache || seed.receivedAt > cache.receivedAt))
    return { value: initial, receivedAt: seed.receivedAt };
  return cache;
}
function request<K extends ReferenceSection>(
  locale: Locale,
  section: K,
  mode: HandbookMode,
  seed: SeedState | null,
  force = false,
): Promise<ReferencePreviews[K]> {
  const key = referencePreviewKey(locale, section, mode),
    cached = read(locale, section, mode, seed);
  if (!force && cached && Date.now() - cached.receivedAt < REFERENCE_PREVIEW_TTL_MS) {
    remember(key, cached.value, cached.receivedAt);
    return Promise.resolve(cached.value);
  }
  const existing = pending.get(key);
  if (existing) return existing as Promise<ReferencePreviews[K]>;
  const startedAt = Date.now();
  const promise: Promise<ReferencePreviews[K]> = fetch(
    referencePreviewUrl(locale, section, mode),
    force ? { cache: "no-store" } : undefined,
  )
    .then(async (response) => {
      if (!response.ok) throw new Error(`Preview unavailable (${response.status})`);
      const data = (await response.json()) as ReferencePreviews[K] | null;
      if (!data) throw new Error("Empty preview");
      remember(key, data, startedAt);
      return data;
    })
    .finally(() => {
      if (pending.get(key) === promise) pending.delete(key);
    });
  pending.set(key, promise);
  return promise;
}

/** No DOM wrapper: the shared hub still mounts just its selected panel. */
export function ReferencePreviewProvider({
  seed,
  children,
}: {
  seed?: ReferencePreviewSeed | null;
  children: ReactNode;
}) {
  const value = useMemo<SeedState | null>(() => seedState(seed), [seed]);
  useEffect(() => {
    if (!value) return;
    const { seed, receivedAt } = value;
    if (seed.gearGacha)
      remember(referencePreviewKey(seed.locale, "gear", "gacha"), seed.gearGacha, receivedAt);
    if (seed.gearMmo)
      remember(referencePreviewKey(seed.locale, "gear", "mmo"), seed.gearMmo, receivedAt);
    if (seed.multype)
      remember(referencePreviewKey(seed.locale, "multype", "gacha"), seed.multype, receivedAt);
  }, [value]);
  return createElement(Seed.Provider, { value }, children);
}

/** Shared hub intent/selection hook. A warm preview returns immediately; stale data refreshes behind it. */
export function prepareReferencePreview(
  locale: Locale,
  tabId: "handbook" | "multype",
  initial?: ReferencePreviewSeed | null,
) {
  const section = tabId === "handbook" ? "gear" : "multype",
    seed = seedState(initial),
    cached = read(locale, section, "gacha", seed);
  if (cached) {
    remember(referencePreviewKey(locale, section, "gacha"), cached.value, cached.receivedAt);
    if (Date.now() - cached.receivedAt >= REFERENCE_PREVIEW_TTL_MS)
      void request(locale, section, "gacha", seed).catch(() => undefined);
    return Promise.resolve(cached.value);
  }
  return request(locale, section, "gacha", seed);
}

export function useReferencePreviewAccess() {
  const { locale } = useI18n(),
    seed = useContext(Seed);
  const peek = useCallback(
    <K extends ReferenceSection>(section: K, mode: HandbookMode = "gacha") =>
      read(locale, section, mode, seed),
    [locale, seed],
  );
  const preload = useCallback(
    <K extends ReferenceSection>(section: K, mode: HandbookMode = "gacha", force = false) =>
      request(locale, section, mode, seed, force),
    [locale, seed],
  );
  return { locale, peek, preload };
}
export function useReferencePreview<K extends ReferenceSection>(
  section: K,
  server: HandbookMode = "gacha",
) {
  const { locale, peek, preload } = useReferencePreviewAccess();
  const mode = referenceMode(section, server),
    key = referencePreviewKey(locale, section, mode);
  const [result, setResult] = useState<{ key: string; failed: boolean; receivedAt: number }>();
  const [retry, setRetry] = useState<{ key: string; attempt: number }>();
  const requestedRetry = retry?.key === key ? retry.attempt : 0;
  const data = peek(section, mode)?.value;
  useEffect(() => {
    const cached = peek(section, mode);
    if (!requestedRetry && cached && Date.now() - cached.receivedAt < REFERENCE_PREVIEW_TTL_MS)
      return;
    let active = true;
    preload(section, mode, requestedRetry > 0).then(
      () => {
        if (active) setResult({ key, failed: false, receivedAt: Date.now() });
      },
      () => {
        if (active) setResult({ key, failed: true, receivedAt: Date.now() });
      },
    );
    return () => {
      active = false;
    };
  }, [key, mode, section, peek, preload, requestedRetry]);
  return {
    data,
    failed: !data && result?.key === key && result.failed,
    reload: () => {
      setResult(undefined);
      setRetry((previous) => ({
        key,
        attempt: (previous?.key === key ? previous.attempt : 0) + 1,
      }));
    },
  };
}
