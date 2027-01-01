import 'server-only';
import {hubRankingPreviewSchema, type HubRankingPreview} from '@tof-hub/contracts';

/** The hub waits only for a compact cache read, with a bounded 2.8-second first-render budget. */
export async function loadHubRankingPreview(): Promise<HubRankingPreview | null> {
  try {
    // A compute node has no local ranking cache. Use the same routed API as the browser.
    const api = process.env.RANKING_COMPUTE_ROLE === 'compute'
      ? new URL('/api/v1', process.env.SITE_URL).href
      : (process.env.API_INTERNAL_URL || `${process.env.TOF_HUB_API_ORIGIN || 'http://127.0.0.1:3001'}/api/v1`).replace(/\/$/, '');
    const response = await fetch(`${api}/ranking/hub-preview`, {cache: 'no-store', signal: AbortSignal.timeout(2800)});
    if (!response.ok) return null;
    const result = hubRankingPreviewSchema.safeParse(await response.json());
    return result.success ? result.data : null;
  } catch { return null; }
}
