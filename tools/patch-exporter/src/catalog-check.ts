import fs from 'node:fs';
import path from 'node:path';
import { artworkIdentity } from '../../../scripts/normalize-game-data/artwork-history';

const datasets = ['simulacra', 'matrices', 'arts'] as const;
type Dataset = typeof datasets[number];
type Catalog = Partial<Record<Dataset, string[]>>;

/** A manifest hash cannot tell us which entries disappeared from a changed catalog. */
export function readCatalog(publicDir: string, fallbackDir?: string): Catalog {
  const catalog: Catalog = {};
  for (const dataset of datasets) {
    const relative = `game-data/en/${dataset}.json`;
    let file = path.join(publicDir, relative);
    if (!fs.existsSync(file) && fallbackDir) file = path.join(fallbackDir, relative);
    if (!fs.existsSync(file)) continue;
    const { items } = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!Array.isArray(items) || !items.length) throw new Error(`Empty catalog: ${file}`);
    catalog[dataset] = items.map(item => dataset === 'arts' ? artworkIdentity(item) : item.id);
  }
  return catalog;
}

export function checkCatalog(previous: Catalog, next: Catalog, allowRemovals = false): void {
  const losses: string[] = [];
  for (const dataset of datasets) {
    if (!next[dataset]?.length) throw new Error(`Missing generated catalog: ${dataset}`);
    const keys = new Set(next[dataset]);
    const missing = previous[dataset]?.filter(key => !keys.has(key)) ?? [];
    if (missing.length) losses.push(`${dataset} (${missing.length}): ${missing.join(', ')}`);
  }
  if (!losses.length) return;
  const message = 'Removed catalog entries:\n' + losses.join('\n');
  if (!allowRemovals) throw new Error(message + '\nVerify the client and extraction before using --allow-catalog-removals.');
  console.warn(message);
}
