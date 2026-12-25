import { localized } from '@tof-hub/i18n';
import {
  determineVersionStatus,
  formatSnapshotDate,
  versionTrackerSchema,
  type ReleaseManifest,
  type VersionSource,
} from '@tof-hub/contracts';
import type { SiteVersionStatusData, SiteVersionStatusSeed } from './types';
import { VERSION_STATUS_STRINGS } from './strings';
import { createLocaleCopies, LANGUAGES, SUPPORTED_LOCALES, type Locale } from '@tof-hub/i18n';

let cachedStatusPromise: Promise<SiteVersionStatusData> | null = null;
let cachedStatus: SiteVersionStatusData | null = null;
let cachedManifestPromise: Promise<ReleaseManifest | null> | null = null;
const VERSION_STATUS_REQUEST_TIMEOUT_MS = 5000;

async function fetchVersionStatusResource(url: string): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(
    () => controller.abort(),
    VERSION_STATUS_REQUEST_TIMEOUT_MS
  );

  try {
    return await fetch(url, { cache: 'no-store', signal: controller.signal });
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Fetches release-manifest.json from the public static assets route (/game-data/release-manifest.json).
 */
export async function fetchReleaseManifest(
  baseUrl = '/game-data'
): Promise<ReleaseManifest | null> {
  try {
    const res = await fetchVersionStatusResource(`${baseUrl}/release-manifest.json`);
    if (!res.ok) return null;
    return (await res.json()) as ReleaseManifest;
  } catch {
    return null;
  }
}

/** Share local provenance between the immediate snapshot and background comparison. */
function getReleaseManifestCached(): Promise<ReleaseManifest | null> {
  return cachedManifestPromise ??= fetchReleaseManifest();
}

export function getSnapshotVersionStatusCached(): Promise<SiteVersionStatusData> {
  return loadSiteVersionStatus({liveGlobalVersion: null});
}

/**
 * Reads Global Live from the same persistent version tracker used by the main hub.
 * Falls back to the generated tracker snapshot when the database API is unavailable.
 */
export async function fetchLiveGlobalVersion(baseUrl = '/game-data'): Promise<string | null> {
  try {
    const res = await fetchVersionStatusResource('/api/v1/version-status/tracker');
    if (res.ok) {
      const tracker = versionTrackerSchema.parse(await res.json());
      const version = tracker.branches.find((branch) => branch.id === 'live-global')?.version;
      if (version?.trim()) return version.trim();
    }
  } catch {
    // Use the same generated snapshot that seeds the main hub tracker.
  }

  try {
    const res = await fetchVersionStatusResource(`${baseUrl}/version-tracker.json`);
    if (!res.ok) return null;
    const tracker = versionTrackerSchema.parse(await res.json());
    const version = tracker.branches.find((branch) => branch.id === 'live-global')?.version;
    return version?.trim() || null;
  } catch {
    return null;
  }
}

/**
 * Formats source branches for human readability (EN/RU).
 */
export function formatSourceBranch(sources: VersionSource[]): Record<Locale, string> {
  if (!sources || sources.length === 0) {
    return createLocaleCopies({ en: '—', ru: '—' });
  }

  const en = sources.map((s) => `${s.client} — ${s.branch}`).join(', ');
  const ru = sources.map((s) => `${s.clientRu || s.client} — ${s.branch}`).join(', ');

  return createLocaleCopies({ en, ru });
}

export interface LoadVersionStatusOptions {
  manifest?: ReleaseManifest | null;
  liveGlobalVersion?: string | null;
  baseUrl?: string;
}

/**
 * Evaluates full SiteVersionStatusData from static manifest provenance and live Global version.
 */
export async function loadSiteVersionStatus(
  options: LoadVersionStatusOptions = {}
): Promise<SiteVersionStatusData> {
  const manifest =
    options.manifest !== undefined
      ? options.manifest
      : await (options.baseUrl ? fetchReleaseManifest(options.baseUrl) : getReleaseManifestCached());

  const datasetVersion = manifest?.snapshot?.version || manifest?.gameVersion || null;

  let liveGlobal = options.liveGlobalVersion;
  if (liveGlobal === undefined) {
    // Use the persistent tracker first, then its generated seed snapshot as an offline fallback.
    const serverGlobal = await fetchLiveGlobalVersion(options.baseUrl);
    liveGlobal = serverGlobal;
  }

  const { state, updateAvailable, isCurrent } = determineVersionStatus(
    datasetVersion,
    liveGlobal
  );

  const exportedAt = manifest?.snapshot?.exportedAt || null;
  const sources: VersionSource[] = manifest?.snapshot?.sources || [];

  return {
    state,
    datasetVersion,
    globalVersion: liveGlobal,
    isCurrent,
    updateAvailable,
    exportedAt,
    formattedExportDate: Object.fromEntries(SUPPORTED_LOCALES.map(locale => [locale,
      locale === 'en' || locale === 'ru' ? formatSnapshotDate(exportedAt, locale)
        : exportedAt && Number.isFinite(Date.parse(exportedAt))
          ? new Intl.DateTimeFormat(localized(LANGUAGES, locale).intl, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(exportedAt)) : '—',
    ])) as Record<Locale, string>,
    sources,
    sourceBranch: formatSourceBranch(sources),
    checkedAt: manifest?.clientVersions?.global?.lastChanged || new Date().toISOString(),
    labels: VERSION_STATUS_STRINGS,
  };
}

/**
 * Returns cached SiteVersionStatusData for the page lifecycle to prevent redundant HTTP queries.
 */
export async function getVersionStatusCached(
  options?: LoadVersionStatusOptions
): Promise<SiteVersionStatusData> {
  if (cachedStatus !== null) {
    return cachedStatus;
  }

  if (cachedStatusPromise) {
    return cachedStatusPromise;
  }

  cachedStatusPromise = (async () => {
    try {
      const data = await loadSiteVersionStatus(options);
      cachedStatus = data;
      return data;
    } catch {
      // Return safe fallback unavailable state on critical error
      return {
        state: 'unavailable',
        datasetVersion: null,
        globalVersion: null,
        isCurrent: null,
        updateAvailable: false,
        exportedAt: null,
        formattedExportDate: createLocaleCopies({ en: '—', ru: '—' }),
        sources: [],
        sourceBranch: createLocaleCopies({ en: '—', ru: '—' }),
        checkedAt: null,
        labels: VERSION_STATUS_STRINGS,
      };
    } finally {
      cachedStatusPromise = null;
    }
  })();

  return cachedStatusPromise;
}

/**
 * Reset the memory cache (used primarily in test suites or on full page refresh).
 */
export function _resetVersionStatusCache(): void {
  cachedStatus = null;
  cachedStatusPromise = null;
  cachedManifestPromise = null;
  cachedLiveComparison = null;
  liveComparisonPromise = null;
}

// The release itself was already resolved on the server. Share only the
// comparison request across the header and any page consumers.
const COMPARISON_TTL_MS = 60_000;
const FAILED_COMPARISON_TTL_MS = 10_000;
let cachedLiveComparison: { value: string | null; expiresAt: number } | null = null;
let liveComparisonPromise: Promise<string | null> | null = null;

function getLiveComparisonCached(): Promise<string | null> {
  if (cachedLiveComparison && Date.now() < cachedLiveComparison.expiresAt) {
    return Promise.resolve(cachedLiveComparison.value);
  }
  if (liveComparisonPromise) return liveComparisonPromise;
  const request = (async () => {
    let version: string | null = null;
    try {
      const res = await fetch('/api/v1/version-status/tracker', { cache: 'no-store', signal: AbortSignal.timeout(VERSION_STATUS_REQUEST_TIMEOUT_MS) });
      if (res.ok) {
        const result = versionTrackerSchema.safeParse(await res.json());
        const branch = result.success && result.data.mode === 'live'
          ? result.data.branches.find(br => br.id === 'live-global') : null;
        version = branch && !branch.error ? branch.version?.trim() || null : null;
      }
    } catch { /* no live comparison available; retain the actual snapshot */ }
    return version;
  })();
  liveComparisonPromise = request;
  void request.then(value => {
    if (liveComparisonPromise !== request) return;
    cachedLiveComparison = { value, expiresAt: Date.now() + (value ? COMPARISON_TTL_MS : FAILED_COMPARISON_TTL_MS) };
    liveComparisonPromise = null;
  });
  return request;
}

export async function compareSeedWithLiveGlobal(seed: SiteVersionStatusSeed): Promise<SiteVersionStatusData> {
  const globalVersion = await getLiveComparisonCached();
  return {
    ...seed,
    ...determineVersionStatus(seed.datasetVersion, globalVersion),
    globalVersion,
    labels: VERSION_STATUS_STRINGS,
  };
}
