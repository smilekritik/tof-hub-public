import {describe, expect, it} from 'vitest';
import {CHANGELOG_DATA} from './changelog-data';
import {collectReleases} from './public-release-notes';

const note = {section: 'Info', tag: 'DATA', text: {en: 'New portrait.', ru: 'Новый портрет.'}};
const fragment = (name: string, data: unknown = note) => ({name, data});

describe('public release notes', () => {
  it('groups notes once per day, with stable ID order, and keeps the existing timeline', () => {
    const input = [fragment('2026-12-23.b.json'), fragment('2026-12-12.z.json'), fragment('2026-12-23.a.json', {...note, href: '/info/'})];
    const releases = collectReleases(input, CHANGELOG_DATA);
    expect(collectReleases([...input].reverse(), CHANGELOG_DATA)).toEqual(releases);
    expect(releases.slice(0, 3).map(x => x.version)).toEqual(['site-notes-2026-12-23', '6.6.1', 'site-notes-2026-12-12']);
    expect(releases[0].changes.map(x => x.href)).toEqual(['/info/', undefined]);
    expect(releases.filter(x => !x.version.startsWith('site-notes-'))).toEqual(CHANGELOG_DATA);
    expect(collectReleases([], CHANGELOG_DATA)).toEqual(CHANGELOG_DATA);
  });

  it('rejects a note ID reused under another date', () => {
    expect(() => collectReleases([fragment('2026-12-23.a.json'), fragment('2026-12-24.a.json')], [])).toThrow('Duplicate');
  });

  it.each([
    fragment('2026-02-30.a.json'), fragment('undated.json'),
    fragment('2026-12-23.a.json', {...note, text: {en: 'English only'}}),
    fragment('2026-12-23.a.json', {...note, tag: 'INTERNAL'}),
    fragment('2026-12-23.a.json', {...note, section: 'No such filter'}),
    fragment('2026-12-23.a.json', {...note, href: '//other.site/path'}),
    fragment('2026-12-23.a.json', {...note, privateDescription: 'not public'}),
  ])('rejects an invalid, unfilterable or non-public note: %j', input => {
    expect(() => collectReleases([input], [])).toThrow('Public changelog');
  });
});
