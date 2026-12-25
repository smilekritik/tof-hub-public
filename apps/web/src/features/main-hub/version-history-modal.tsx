'use client';

import {Fragment, useId} from 'react';
import {localizedUi, type Locale} from '@tof-hub/i18n';
import type {TrackedBranch} from '@tof-hub/contracts';
import {Modal, ModalHeader, ModalTitle, ModalClose, ModalBody, ModalFooter} from '@tof-hub/ui';
import {MAIN_COPY} from './copy';
import {HISTORY_COPY} from './version-history-copy';
import styles from './version-history-modal.module.css';

const SOURCE_HOSTS = new Set(['htkrydpatch1.wmupd.com', 'patchht1.iwplay.com.tw', 'htcdn1.wmupd.com', 'htcdn2.wmupd.com']);

/** Current public XML only; historic or arbitrary URLs cannot masquerade as this branch's source. */
export function currentVersionSource(value: unknown, branch: string): string | null {
  if (typeof value !== 'string') return null;
  const match = /^https:\/\/([a-z0-9.-]+)\/clientRes\/([A-Za-z0-9_-]+)\/Version\/Windows\/config\.xml$/.exec(value);
  return match && match[0] === value && match[2] === branch && SOURCE_HOSTS.has(match[1]) ? value : null;
}

function day(value: string, locale: Locale) {
  // The date shown without the time is the recorded UTC day, not a local inferred timestamp.
  return new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : locale, {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
  }).format(new Date(value));
}

function time(value: string, locale: Locale) {
  return new Intl.DateTimeFormat(locale, {
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'UTC',
  }).format(new Date(value));
}

export function VersionHistoryModal({branch, locale, onClose}: {
  branch: TrackedBranch | null | undefined; locale: Locale; onClose: () => void;
}) {
  const descriptionId = useId();
  const copy = localizedUi(MAIN_COPY, locale);
  const text = HISTORY_COPY[locale];
  const source = branch ? currentVersionSource(branch.sourceUrl, branch.branch) : null;
  const count = branch?.history.length ?? 0;
  const countLabel = (count === 1 ? text.countOne : text.count).replace('{n}', new Intl.NumberFormat(locale).format(count));

  return <Modal isOpen={Boolean(branch)} onClose={onClose} appearance="table" size="lg"
    className={styles.modal} overlayClassName={styles.overlay} aria-describedby={descriptionId}>
    <ModalHeader className={styles.header} showCloseButton={false}
      actions={<ModalClose aria-label={text.close} className={styles.close}/>}>
      <div className={styles.eyebrow}>{copy.history}</div>
      <ModalTitle className={styles.title}>{branch?.label ?? copy.history}{branch?.version && <span className={styles.currentVersion}>{branch.version}</span>}</ModalTitle>
      <p id={descriptionId} className={styles.intro}>{text.observed} · {text.utc}</p>
    </ModalHeader>
    {branch && <>
      <ModalBody className={styles.body} tabIndex={0} role="region" aria-label={copy.history}>
        <div className={styles.metadata}>
          <dl><div><dt>{text.branch}</dt><dd><code>{branch.branch}</code>{branch.launcherVersion && <span className={styles.launcher}> · {text.launcher} {branch.launcherVersion}</span>}</dd></div></dl>
          {source ? <a className={styles.source} href={source} target="_blank" rel="noopener noreferrer">{text.source}<span aria-hidden="true">↗</span></a>
            : <span className={styles.unavailable}>{text.sourceUnavailable}</span>}
        </div>
        {source && <p className={styles.note}>{text.sourceNote}</p>}
        {count ? <table className={styles.table} aria-label={copy.history}>
          <thead><tr><th scope="col">{text.version}</th><th scope="col">{text.detected}</th><th scope="col">{text.time}</th></tr></thead>
          <tbody>{branch.history.map((event, i) => {
            const previousBranch = i === 0 ? branch.branch : branch.history[i - 1].resourceBranch ?? null;
            const previousLauncher = i === 0 ? branch.launcherVersion ?? null : branch.history[i - 1].launcherVersion ?? null;
            const eventBranch = event.resourceBranch ?? null;
            const eventLauncher = event.launcherVersion ?? null;
            const changedBranch = eventBranch !== previousBranch;
            const changedLauncher = eventLauncher !== previousLauncher;
            const dateOnly = event.precision === 'day';
            const recordedDate = dateOnly ? event.observedAt.slice(0, 10) : event.observedAt;
            const current = i === 0 && branch.version === event.version;
            return <Fragment key={event.id}>
              {(changedBranch || changedLauncher) && <tr className={styles.change}><td colSpan={3}>
                {changedBranch && (eventBranch ? <>{text.branch} <code>{eventBranch}</code></> : text.branchUnknown)}
                {changedBranch && changedLauncher && ' · '}
                {changedLauncher && (eventLauncher ? <>{text.launcher} <code>{eventLauncher}</code></> : text.launcherUnknown)}
              </td></tr>}
              <tr data-history-entry data-current-version={current ? 'true' : undefined}
                className={current ? styles.current : undefined}>
                <td><strong>{event.version}</strong></td>
                <td><time dateTime={recordedDate}>{day(event.observedAt, locale)}</time></td>
                <td>{dateOnly ? <span className={styles.dateOnly}>{copy.dayOnly}</span> : <time dateTime={recordedDate}>{time(recordedDate, locale)}</time>}</td>
              </tr>
            </Fragment>;
          })}</tbody>
        </table> : <p>{copy.noHistory}</p>}
      </ModalBody>
      <ModalFooter className={styles.footer}>
        <span>{countLabel}</span>
        <span>{copy.checked} <strong>{branch.checkedAt ? <time dateTime={branch.checkedAt}>{day(branch.checkedAt, locale)}, {time(branch.checkedAt, locale)}</time> : copy.pending}</strong></span>
      </ModalFooter>
    </>}
  </Modal>;
}
