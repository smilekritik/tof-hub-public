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

function bilingual(value: unknown): value is ChangelogChange['text'] {
  return record(value) && Object.keys(value).length === 2 &&
    typeof value.en === 'string' && !!value.en.trim() &&
    typeof value.ru === 'string' && !!value.ru.trim();
}

function parseRelease({name, data}: Fragment): ChangelogRelease {
  const fail = (reason: string): never => { throw new Error('Public changelog: ' + name + ': ' + reason); };
  const date = /^(\d{4}-\d{2}-\d{2})\.json$/.exec(name)?.[1];
  if (!date) return fail('expected YYYY-MM-DD.json');
  const timestamp = Date.parse(date + 'T00:00:00Z');
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== date) return fail('invalid calendar date');
  if (!record(data) || Object.keys(data).length !== 2 || !bilingual(data.heading)) return fail('expected an EN/RU heading and changes');
  if (!Array.isArray(data.changes) || data.changes.length < 1 || data.changes.length > 5) return fail('group the release into one to five highlights');
  const changes = data.changes.map((item: unknown, index: number): ChangelogChange => {
    if (!record(item) || Object.keys(item).some(k => !['section', 'tag', 'topic', 'text', 'href'].includes(k))) return fail('unexpected fields in change ' + (index + 1));
    const {section, tag, href, topic, text} = item;
    if (typeof section !== 'string' || !sections.has(section)) return fail('unknown section');
    if (typeof tag !== 'string' || !tags.has(tag)) return fail('unknown tag');
    if (!bilingual(topic) || !bilingual(text)) return fail('expected an EN/RU topic and description');
    if (href !== undefined && (typeof href !== 'string' || !/^\/(?!\/)/.test(href) || /[\\\s]/.test(href))) return fail('href must be a site-relative link');
    return {section, tag: tag as ChangelogChange['tag'], topic, text, ...(href ? {href} : {})};
  });
  return {
    version: 'site-notes-' + date, label: {en: 'Site updates', ru: 'Обновления сайта'},
    client: 'ToF Hub', clientRu: 'ToF Hub', date: date.split('-').reverse().join('.'),
    heading: data.heading, changes,
  };
}

export function collectReleases(fragments: Fragment[], archive: ChangelogRelease[]): ChangelogRelease[] {
  const additions = fragments.map(parseRelease);
  const dateKey = (r: ChangelogRelease) => r.history ? '' : r.date.split('.').reverse().join('-');
  return [...additions, ...archive].sort((a, b) => dateKey(b).localeCompare(dateKey(a)));
}
