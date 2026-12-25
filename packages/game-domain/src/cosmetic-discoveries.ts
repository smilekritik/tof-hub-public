import {createHash} from 'node:crypto';

type Row = {id: string; category: string};
type Batch = {version: string | null; keys: string[]};
export type CosmeticJournal = {schemaVersion: 1; snapshot: string; batches: Batch[]};

function inventory(rows: Row[]) {
  if (!Array.isArray(rows) || !rows.length || rows.some(row => !row?.id || !row.category)) {
    throw new Error('Expected a nonempty cosmetics catalog with stable category and ID');
  }
  const keys = [...new Set(rows.map(row => row.category + ':' + row.id))].sort();
  return {keys, snapshot: createHash('sha256').update(JSON.stringify(keys)).digest('hex')};
}

/** Only first observations count. Baseline items and returning IDs never become new. */
export function observeCosmetics(rows: Row[], version: string | null, previous?: CosmeticJournal): CosmeticJournal {
  const {keys, snapshot} = inventory(rows);
  if (!previous) return {schemaVersion: 1, snapshot, batches: [{version: null, keys}]};
  if (previous.schemaVersion !== 1 || !previous.batches?.length) throw new Error('Invalid cosmetics journal');
  if (snapshot === previous.snapshot) return previous;
  const known = new Set(previous.batches.flatMap(batch => batch.keys));
  const added = keys.filter(key => !known.has(key));
  return {...previous, snapshot, batches: added.length ? [...previous.batches, {version, keys: added}] : previous.batches};
}

/** As in Arts, retain discoveries in the last contributing major.minor series across hotfixes. */
export function newCosmeticKeys(rows: Row[], journal?: CosmeticJournal): string[] {
  if (!journal || journal.schemaVersion !== 1 || journal.batches.length < 2 || !rows.length) return [];
  const {keys, snapshot} = inventory(rows);
  if (snapshot !== journal.snapshot) return [];
  const series = (version: string | null) => version?.match(/^\d+\.\d+(?=\.|$)/)?.[0];
  const recent = journal.batches.at(-1)!;
  const activeSeries = series(recent.version);
  const available = new Set(keys);
  return journal.batches.slice(1).filter(batch => batch === recent || (activeSeries && series(batch.version) === activeSeries))
    .flatMap(batch => batch.keys.filter(key => available.has(key)));
}
