import type { MultypeViewModel } from './multype-types';
import { downloadJson } from '@/lib/download';

/**
 * Downloads filtered multype dataset as a JSON file.
 */
export function exportMultypeJson(
  viewModel: MultypeViewModel,
  mode: string,
  filename = 'tof-multype-dataset.json'
): void {
  if (typeof window === 'undefined') return;

  const exportData = {
    exportedAt: new Date().toISOString(),
    mode,
    totalGroups: viewModel.totalGroups,
    totalVisibleSubs: viewModel.totalVisibleSubs,
    totalVisibleValues: viewModel.totalVisibleValues,
    groups: viewModel.groups.map((group) => ({
      mainKey: group.mainKey,
      label: group.displayLabel,
      subColumns: group.subColumns.map((sub) => ({
        subKey: sub.subKey,
        label: sub.displayLabel,
        values: sub.values.map((val) => ({
          label: val.displayLabel,
          ...(val.effectDetails ? { effect: val.effectDetails } : {}),
          ...(val.sources ? { sources: val.sources } : {}),
          primaryKey: val.primaryValueKey,
          allKeys: val.allValueKeys,
          hasRename: val.hasRename,
          ...(mode === 'ai-guess' && val.tiedCandidates.length ? { tiedCandidates: val.tiedCandidates } : {}),
        })),
      })),
    })),
  };

  downloadJson(exportData, filename);
}
