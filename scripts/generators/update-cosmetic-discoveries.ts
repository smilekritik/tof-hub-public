import fs from 'node:fs';
import path from 'node:path';
import {newCosmeticKeys, observeCosmetics, type CosmeticJournal} from '../../packages/game-domain/src/cosmetic-discoveries';

type CosmeticRows = Parameters<typeof observeCosmetics>[0];
const fileName = (root: string) => path.join(root, 'changelog/cosmetics.json');
const read = (file: string) => JSON.parse(fs.readFileSync(file, 'utf8'));
const sourceFile = (root: string) => path.join(root, 'en/cosmetics.json');
const runtimeFile = (root: string, locale = 'en') => path.join(root, locale, 'runtime/cosmetics.json');
const rows = (file: string): CosmeticRows => read(file).items;

export function readCosmeticJournal(root: string): CosmeticJournal | undefined {
  const file = fileName(root);
  if (fs.existsSync(file)) {
    const journal = read(file) as CosmeticJournal | null;
    if (!journal || journal.schemaVersion !== 1 || !/^[0-9a-f]{64}$/.test(journal.snapshot) ||
        !Array.isArray(journal.batches) || !journal.batches.length ||
        journal.batches.some(batch => !batch || !Array.isArray(batch.keys) || batch.keys.some(key => typeof key !== 'string'))) {
      throw new Error('Invalid cosmetics journal');
    }
    return journal;
  }
  const catalog = sourceFile(root);
  return fs.existsSync(catalog) ? observeCosmetics(rows(catalog), null) : undefined;
}

function saveJournal(root: string, journal: CosmeticJournal) {
  const target = fileName(root);
  // One line per observation batch keeps future release diffs small.
  const text = '{"schemaVersion":1,"snapshot":' + JSON.stringify(journal.snapshot) + ',"batches":[\n' +
    journal.batches.map(batch => JSON.stringify(batch)).join(',\n') + '\n]}\n';
  if (fs.existsSync(target) && fs.readFileSync(target, 'utf8') === text) return false;
  fs.mkdirSync(path.dirname(target), {recursive: true});
  const temporary = target + '.' + process.pid + '.tmp';
  try {
    fs.writeFileSync(temporary, text);
    fs.renameSync(temporary, target);
  } finally {
    if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
  }
  return true;
}

/** The checkout owns this observation ledger, not the incoming update package. */
export function updateCosmeticJournal(root: string, previous?: CosmeticJournal) {
  const journal = observeCosmetics(rows(sourceFile(root)), read(path.join(root, 'release-manifest.json')).gameVersion ?? null, previous);
  saveJournal(root, journal);
}

/** Publication also accepts manual catalog edits, so reconcile after runtime generation and version selection. */
export function reconcileCosmeticJournal(root: string) {
  const source = sourceFile(root), runtime = runtimeFile(root);
  const hasSource = fs.existsSync(source), hasRuntime = fs.existsSync(runtime);
  if (!hasSource && !hasRuntime) return {state: 'absent' as const};
  const inventory = rows(hasSource ? source : runtime);
  const baseline = observeCosmetics(inventory, null);
  const previous = readCosmeticJournal(root);
  // Every published locale must describe the same inventory (names and ordering may differ).
  for (const entry of fs.readdirSync(root, {withFileTypes: true})) {
    if (!entry.isDirectory()) continue;
    const file = runtimeFile(root, entry.name);
    if (fs.existsSync(file) && observeCosmetics(rows(file), null).snapshot !== baseline.snapshot) {
      throw new Error('Cosmetics runtime inventory differs from the release: ' + entry.name);
    }
  }
  if (!hasSource && (!previous || previous.snapshot !== baseline.snapshot)) {
    throw new Error('Cosmetics discovery journal differs from the runtime-only release. Regenerate it from the materialized source.');
  }
  // No source means verification only: never invent discoveries from a runtime projection.
  let journal = previous ?? baseline;
  if (hasSource && journal.snapshot !== baseline.snapshot) {
    const version = read(path.join(root, 'release-manifest.json')).gameVersion;
    if (typeof version !== 'string' || !/^\d+\.\d+(?:\.\d+)+$/.test(version)) {
      throw new Error('A valid release game version is required to record new cosmetic observations.');
    }
    journal = observeCosmetics(inventory, version, journal);
  }
  const known = new Set(journal.batches.flatMap(batch => batch.keys));
  if (baseline.batches[0]!.keys.some(key => !known.has(key))) {
    throw new Error('Invalid or incomplete cosmetics discovery journal.');
  }
  const saved = hasSource && saveJournal(root, journal);
  return {state: saved ? 'updated' as const : 'verified' as const,
    total: inventory.length, newCount: newCosmeticKeys(inventory, journal).length, snapshot: journal.snapshot};
}

if (process.argv[1] && path.basename(process.argv[1]) === 'update-cosmetic-discoveries.ts') {
  console.log(JSON.stringify(reconcileCosmeticJournal(path.resolve(process.argv[2] ?? 'apps/web/public/game-data'))));
}
