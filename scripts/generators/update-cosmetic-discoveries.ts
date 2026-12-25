import fs from 'node:fs';
import path from 'node:path';
import {observeCosmetics, type CosmeticJournal} from '../../packages/game-domain/src/cosmetic-discoveries';

const fileName = (root: string) => path.join(root, 'changelog/cosmetics.json');
export function readCosmeticJournal(root: string): CosmeticJournal | undefined {
  const file = fileName(root);
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
  const catalog = path.join(root, 'en/cosmetics.json');
  return fs.existsSync(catalog) ? observeCosmetics(JSON.parse(fs.readFileSync(catalog, 'utf8')).items, null) : undefined;
}

/** The checkout owns this observation ledger, not the incoming update package. */
export function updateCosmeticJournal(root: string, previous?: CosmeticJournal) {
  const read = (file: string) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
  const journal = observeCosmetics(read('en/cosmetics.json').items, read('release-manifest.json').gameVersion ?? null, previous);
  const target = fileName(root);
  // One line per observation batch keeps future release diffs small.
  const text = '{"schemaVersion":1,"snapshot":' + JSON.stringify(journal.snapshot) + ',"batches":[\n' +
    journal.batches.map(batch => JSON.stringify(batch)).join(',\n') + '\n]}';
  if (fs.existsSync(target) && fs.readFileSync(target, 'utf8') === text + '\n') return;
  fs.mkdirSync(path.dirname(target), {recursive: true});
  fs.writeFileSync(target + '.tmp', text + '\n');
  fs.renameSync(target + '.tmp', target);
}
