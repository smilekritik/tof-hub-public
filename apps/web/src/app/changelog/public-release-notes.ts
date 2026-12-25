import type {ChangelogChange, ChangelogRelease} from './changelog-data';

export const SECTION_FILTERS = [
  {label: 'Live Capture', sections: ['Live Capture']},
  {label: 'Tools', sections: ['Tools', 'Ranking', 'Titan Calculator']},
  {label: 'Info', sections: ['Info']},
  {label: 'Datamine', sections: ['Datamine', 'Bestiary & FCE', 'FCE', 'Bygone', 'Items', 'Multype', 'OOW', 'Raids', 'Sequential', 'Data pipeline']},
  {label: 'Hub & Site', sections: ['Hub & Site', 'Site']},
];
const sections = new Set(SECTION_FILTERS.flatMap(group => group.sections));
const tags: ReadonlySet<string> = new Set(['UI', 'FEATURE', 'DATA', 'FIX']);
type Fragment = {name: string; data: unknown};

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseNote({name, data}: Fragment) {
  const fail = (reason: string): never => { throw new Error(`Public changelog: ${name}: ${reason}`); };
  const parts = /^(\d{4}-\d{2}-\d{2})\.([a-z0-9]+(?:-[a-z0-9]+)*)\.json$/.exec(name);
  if (!parts) return fail('expected YYYY-MM-DD.unique-note-id.json');
  const [, date, id] = parts;
  const timestamp = Date.parse(date + 'T00:00:00Z');
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== date) return fail('invalid calendar date');
  if (!record(data) || Object.keys(data).some(k => !['section', 'tag', 'text', 'href'].includes(k))) return fail('expected only section, tag, text and optional href');
  const {section, tag, href, text} = data;
  if (typeof section !== 'string' || !sections.has(section)) return fail('unknown section');
  if (typeof tag !== 'string' || !tags.has(tag)) return fail('unknown tag');
  if (!record(text) || Object.keys(text).length !== 2 || typeof text.en !== 'string' || !text.en.trim() || typeof text.ru !== 'string' || !text.ru.trim()) return fail('both en and ru descriptions are required');
  if (href !== undefined && (typeof href !== 'string' || !/^\/(?!\/)/.test(href) || /[\\\s]/.test(href))) return fail('href must be a site-relative link');
  const change: ChangelogChange = {section, tag: tag as ChangelogChange['tag'], text: {en: text.en.trim(), ru: text.ru.trim()}, ...(href ? {href} : {})};
  return {id, date, change};
}

export function collectReleases(fragments: Fragment[], archive: ChangelogRelease[]): ChangelogRelease[] {
  const ids = new Set<string>();
  const days = new Map<string, ChangelogChange[]>();
  for (const fragment of [...fragments].sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0)) {
    const {id, date, change} = parseNote(fragment);
    if (ids.has(id)) throw new Error(`Duplicate public changelog note ID: ${id}`);
    ids.add(id);
    const changes = days.get(date) ?? [];
    changes.push(change);
    days.set(date, changes);
  }
  const additions: ChangelogRelease[] = Array.from(days, ([date, changes]) => ({
    version: `site-notes-${date}`, label: {en: 'Site updates', ru: 'Обновления сайта'},
    client: 'ToF Hub', clientRu: 'ToF Hub', date: date.split('-').reverse().join('.'), changes,
  }));
  const dateKey = (r: ChangelogRelease) => r.history ? '' : r.date.split('.').reverse().join('-');
  return [...additions, ...archive].sort((a, b) => dateKey(b).localeCompare(dateKey(a)));
}
