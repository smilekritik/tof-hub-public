import fs from 'node:fs';
import path from 'node:path';
import type {ChangelogBaselinePayload} from '../src/baseline';
import {compareEditionChangelogs, type CharacterChangelogEntry} from '../src/changelog';

type History = Record<string, CharacterChangelogEntry[]>;
const editions = ['gacha', 'mmo'] as const;
const journal = 'changelog/simulacra-history.json';

export function readSimulacraSnapshot(root: string) {
  function read(name: string) {
    const file = path.join(root, name);
    return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
  }
  return {
    gacha: read('changelog/simulacra.json') as ChangelogBaselinePayload | null,
    mmo: read('changelog/simulacra-mmo.json') as ChangelogBaselinePayload | null,
    history: (read(journal) ?? {}) as History,
    manifest: read('release-manifest.json'),
  };
}

type Snapshot = ReturnType<typeof readSimulacraSnapshot>;

// One display description per skill and language. Skip repeated scaling tables
// and never compare unrelated skills after a change in their ordering.
export function collectHistory(before: Snapshot, after: Snapshot): History {
  const history = {...before.history};
  const source = after.manifest?.snapshot?.sources?.[0];
  const patch = after.manifest?.gameVersion;
  const date = after.manifest?.snapshot?.exportedAt?.slice(0, 10);
  if (!patch || !date || !source?.client) return history;
  const previousSource = before.manifest?.snapshot?.sources?.[0];
  if (previousSource?.client !== source.client || previousSource.branch !== source.branch) return history;
  for (const edition of editions) {
    const old = before[edition], next = after[edition];
    if (!old || !next) continue;
    const comparison = compareEditionChangelogs(edition, old, next, {
      patch, date, client: source.client, clientRu: source.clientRu || source.client,
    });
    for (const [id, diff] of Object.entries(comparison.characterDiffs)) {
      const entry = diff.changelogEntry;
      if (!entry) continue;
      const a = old.characters[id], b = next.characters[id];
      const seen = new Set<string>();
      const changes = entry.changes.flatMap(change => {
        if ([change.old, change.new].some(value => typeof value === 'string' && /\p{Script=Han}/u.test(value))) return [];
        const [kind, group, index, field] = change.path.split('.');
        if (kind === 'advancements' || kind === 'traits') {
          const prop = kind === 'traits' ? 'affinity' : 'star';
          if (index !== 'description' || a[kind]?.[Number(group)]?.[prop] !== b[kind]?.[Number(group)]?.[prop]) return [];
          return [change];
        }
        if (kind === 'skills' && /^desc(?:_display)?_(en|ru)$/.test(field)) {
          const skill = b.weapon?.skills?.[group]?.[index];
          if (!skill?.id || skill.id !== a.weapon?.skills?.[group]?.[index]?.id) return [];
          const key = skill.id + field.slice(-3);
          if (seen.has(key)) return [];
          seen.add(key);
          return [{...change, skill_id: skill.id}];
        }
        return change.type === 'Stat' && typeof change.old === 'number' && typeof change.new === 'number'
          ? [{...change, old:String(change.old), new:String(change.new)}] : [];
      });
      if (!changes.length) continue;
      const key = edition + ':' + id;
      const previous = history[key] ?? [];
      const record = {...entry, changes};
      if (!previous.some(x => JSON.stringify(x) === JSON.stringify(record))) history[key] = [record, ...previous];
    }
  }
  return history;
}

export function updateSimulacraHistory(root: string, previous: Snapshot) {
  const history = collectHistory(previous, readSimulacraSnapshot(root));
  if (!Object.keys(history).length) return;
  const file = path.join(root, journal);
  fs.mkdirSync(path.dirname(file), {recursive:true});
  fs.writeFileSync(file + '.tmp', JSON.stringify(history, null, 2) + '\n');
  fs.renameSync(file + '.tmp', file);
}
