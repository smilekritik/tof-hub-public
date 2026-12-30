import {describe, expect, it} from 'vitest';
import {CHANGELOG_DATA} from './changelog-data';
import {collectReleases} from './public-release-notes';

const heading = {en: 'Boss portraits', ru: 'Портреты боссов'};
const note = {section: 'Info', tag: 'DATA', topic: heading, text: {en: 'New portrait.', ru: 'Новый портрет.'}};
const file = (data: unknown, name = '2026-12-23.json') => ({name, data});
const release = {heading, changes: [{...note, href: '/info/'}, note]};

describe('public release notes', () => {
  it('orders dates without changing editorial priority or dropping same-day game releases', () => {
    const input = [file(release, '2026-12-12.json'), file(release)];
    const releases = collectReleases(input, CHANGELOG_DATA);
    expect(collectReleases([...input].reverse(), CHANGELOG_DATA)).toEqual(releases);
    expect(releases.slice(0, 3).map(x => x.version)).toEqual(['site-notes-2026-12-23', '6.6.1', 'site-notes-2026-12-12']);
    expect(releases[0].changes.map(x => x.href)).toEqual(['/info/', undefined]);
    expect(releases.filter(x => !x.version.startsWith('site-notes-'))).toEqual(CHANGELOG_DATA);
  });

  it.each([
    file(release, '2026-02-30.json'), file(release, 'undated.json'),
    file({...release, heading: {en: 'English only'}}), file({heading, changes: []}),
    file({heading, changes: Array(6).fill(note)}), file({...release, draft: true}),
    ...[{text: {en: 'English only'}}, {topic: {en: '', ru: 'Тема'}}, {tag: 'INTERNAL'},
      {section: 'No such filter'}, {href: '//other.site/path'}, {privateDescription: 'not public'}]
      .map(fields => file({heading, changes: [{...note, ...fields}]})),
  ])('rejects invalid or incomplete releases: %j', input => {
    expect(() => collectReleases([input], [])).toThrow('Public changelog');
  });
});
