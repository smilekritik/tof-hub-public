import {cleanup, fireEvent, render, screen, within} from '@testing-library/react';
import {afterEach, expect, it, vi} from 'vitest';
import {SUPPORTED_LOCALES} from '@tof-hub/i18n';
import {VersionTracker} from './version-tracker';
import {VersionHistoryModal, currentVersionSource} from './version-history-modal';
import {HISTORY_COPY} from './version-history-copy';
import {historyFixtures} from './version-history-fixtures';

afterEach(()=>cleanup());

it.each(historyFixtures)('opens the supplied tracker history for $label without altering observations', branch => {
  const capturedAt=Date.parse(branch.checkedAt!);
  render(<VersionTracker locale="en" initial={{capturedAt,data:{schemaVersion:1,mode:'live',branches:[branch]}}}/>);
  fireEvent.click(screen.getByRole('button',{name:new RegExp('^'+branch.label)}));
  const dialog=screen.getByRole('dialog');
  const records=Array.from(dialog.querySelectorAll('[data-history-entry]'));
  expect(records).toHaveLength(branch.history.length);
  for(const [index,event] of branch.history.entries()){
    const td=records[index].querySelectorAll('td');
    expect(td[0].textContent).toBe(event.version);
    expect(td[1].querySelector('time')?.dateTime).toBe(event.precision==='day'?event.observedAt.slice(0,10):event.observedAt);
    expect(td[2].querySelector('time')?.dateTime).toBe(event.precision==='day'?undefined:event.observedAt);
    if(event.precision==='day')expect(td[2].textContent).toBe('Date only');
  }
  expect(dialog.querySelectorAll('[data-current-version="true"]')).toHaveLength(1);
  expect(dialog.textContent?.split('UTC')).toHaveLength(2);
  expect(dialog.textContent?.split(branch.branch)).toHaveLength(2);
  expect(within(dialog).getAllByRole('button')).toHaveLength(1);
  const source=within(dialog).getByRole('link',{name:'Open current source'});
  expect(source.getAttribute('href')).toBe(branch.sourceUrl);
  expect(source.getAttribute('target')).toBe('_blank');
  expect(source.getAttribute('rel')).toBe('noopener noreferrer');
  if(branch.id==='cn'){
    expect(within(dialog).getByText('QA_ARCHIVE')).toBeTruthy();
    expect(dialog.textContent?.split('0.0.0.0001')).toHaveLength(2);
    expect(dialog.textContent).toContain('Launcher not recorded');
  }
  fireEvent.keyDown(window,{key:'Escape'});
  expect(screen.queryByRole('dialog')).toBeNull();
});

it.each(SUPPORTED_LOCALES)('uses culture-specific history labels with %s', locale=>{
  render(<VersionHistoryModal branch={historyFixtures[0]} locale={locale} onClose={vi.fn()}/>);
  const dialog=screen.getByRole('dialog');
  expect(within(dialog).getByRole('columnheader',{name:HISTORY_COPY[locale].detected})).toBeTruthy();
  expect(within(dialog).getByRole('link',{name:HISTORY_COPY[locale].source})).toBeTruthy();
  expect(within(dialog).getByRole('button',{name:HISTORY_COPY[locale].close})).toBeTruthy();
  if(locale!=='en')expect(dialog.textContent).not.toContain('Open current source');
});

const valid=historyFixtures[0].sourceUrl;
it.each([
  valid.replace('https://','http://'),
  valid+'?x=1', valid+'#part', valid+'\n',
  valid.replace('https://','https://user:pass@'),
  valid.replace('wmupd.com/','wmupd.com:443/'),
  valid.replace('wmupd.com/','wmupd.com.attacker.test/'),
  valid.replace('QA_LIVE','QA%5FLIVE'),
  valid.replace('QA_LIVE','other'),
  'javascript:alert(1)', null, '', {}, 'https://example.test/version',
])('does not link an invalid or mismatched source %j', value=>{
  expect(currentVersionSource(value, historyFixtures[0].branch)).toBeNull();
});
it('requires a verified public host/path and the current branch; never links a historical source',()=>{
  for(const b of historyFixtures)expect(currentVersionSource(b.sourceUrl,b.branch)).toBe(b.sourceUrl);
  render(<VersionHistoryModal branch={{...historyFixtures[0],sourceUrl:'https://example.test/version'}} locale="en" onClose={vi.fn()}/>);
  const dialog=screen.getByRole('dialog');
  expect(within(dialog).queryByRole('link')).toBeNull();
  expect(within(dialog).getByText('Source file unavailable')).toBeTruthy();
});
it('keeps empty and unavailable states honest and closes through one native button',()=>{
  const onClose=vi.fn();
  const {rerender}=render(<VersionHistoryModal branch={{...historyFixtures[0],history:[]}} locale="en" onClose={onClose}/>);
  expect(screen.getByText('No changes recorded yet.')).toBeTruthy();
  expect(screen.queryByRole('table')).toBeNull();
  fireEvent.click(screen.getByRole('button',{name:'Close version history'}));expect(onClose).toHaveBeenCalledTimes(1);
  rerender(<VersionHistoryModal branch={undefined} locale="en" onClose={onClose}/>);
  expect(screen.queryByRole('dialog')).toBeNull();
});
