import 'server-only';
import {versionTrackerSchema, type VersionTracker} from '@tof-hub/contracts';

export type VersionTrackerSeed = {data: VersionTracker; capturedAt: number};
/** The API serves persisted monitor observations, not a visit-triggered launcher request. */
export async function loadVersionTrackerSeed(): Promise<VersionTrackerSeed | null> {
  try {
    const api = (process.env.API_INTERNAL_URL || `${process.env.TOF_HUB_API_ORIGIN || 'http://127.0.0.1:3001'}/api/v1`).replace(/\/$/, '');
    const response = await fetch(`${api}/version-status/tracker`, {cache: 'no-store', signal: AbortSignal.timeout(1500)});
    if (!response.ok) return null;
    const parsed = versionTrackerSchema.safeParse(await response.json());
    return parsed.success && parsed.data.mode === 'live' ? {data: parsed.data, capturedAt: Date.now()} : null;
  } catch { return null; }
}
