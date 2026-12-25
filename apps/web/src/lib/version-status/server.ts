import 'server-only';
import { ReleaseManifestSchema } from '@tof-hub/contracts';
import { loadServerReleaseManifest } from '@/lib/game-data-server';
import { loadSiteVersionStatus } from './loader';
import type { SiteVersionStatusSeed } from './types';

/** Read the mounted release's own provenance, never the launcher or an HTTP endpoint. */
export async function loadServerVersionStatusSeed(): Promise<SiteVersionStatusSeed> {
  const manifest = ReleaseManifestSchema.safeParse(await loadServerReleaseManifest({ throwOnNotFound: false }));
  const version = manifest.success ? manifest.data.snapshot.version || manifest.data.gameVersion : null;
  const { labels: _labels, ...seed } = await loadSiteVersionStatus({
    manifest: manifest.success && version && /^\d+(?:\.\d+)+$/.test(version) ? manifest.data : null,
    liveGlobalVersion: null,
  });
  return { ...seed, checkedAt: null };
}
