import { loadServerGameData } from '@/lib/game-data-server';
import type { HubSummary } from './types';
export type ToolsHubSummary = Pick<HubSummary, 'tools'>;

/** Pipeline-generated hub summary; null when the data root has none yet (cards then show no preview). */
export function loadHubSummary(): Promise<HubSummary | null> {
  return loadServerGameData<HubSummary | null>('', 'hub-summary', { throwOnNotFound: false });
}

/** The Tools landing page needs only tool strip/banner data, not unrelated catalogs. */
export async function loadToolsHubSummary(): Promise<ToolsHubSummary | null> {
  const summary = await loadHubSummary();
  return summary?.tools ? {tools: summary.tools} : null;
}
