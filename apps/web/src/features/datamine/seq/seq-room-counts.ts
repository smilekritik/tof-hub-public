import type { SeqCacheDataset } from '@tof-hub/contracts';

const elements = { frost: 'Frost', flame: 'Flame', volt: 'Volt', physical: 'Physical' } as const;

export function sequentialRoomLabels(counts: SeqCacheDataset['roomCounts'], shared: string,
  translate: (label: string) => string): [string, number][] {
  if (!counts) return [];
  const regular = Object.entries(elements).flatMap(([key, label]): [string, number][] => {
    const n = counts[key as keyof typeof elements];
    return n === undefined ? [] : [[translate(label), n]];
  });
  const labels: [string, number][] = regular.length === 4 && regular.every(([, n]) => n === regular[0][1])
    ? [[shared, regular[0][1]]] : regular;
  if (counts.altered !== undefined) labels.push([translate('Altered'), counts.altered]);
  return labels;
}
