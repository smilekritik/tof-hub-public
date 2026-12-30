'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Tooltip } from '@tof-hub/ui';
import { localized, type Locale } from '@tof-hub/i18n';
import { MULTYPE_COPY } from './multype-copy';
import styles from './guide-link.module.css';

const STORAGE_GUIDE_KEY = 'tof_multype_guide_clicked';

export function MultypeGuideLink({locale, newTab = false}: {locale: Locale; newTab?: boolean}) {
  const copy = localized(MULTYPE_COPY, locale);
  const [guideClicked, setGuideClicked] = useState(false);
  useEffect(() => {
    // Check guide click status
    try {
      const hasClicked =
        localStorage.getItem(STORAGE_GUIDE_KEY) === 'true' ||
        document.cookie.includes(`${STORAGE_GUIDE_KEY}=1`);
      setGuideClicked(hasClicked);
    } catch {}
  }, []);

  // Handle Guide Click
  const handleGuideClick = () => {
    setGuideClicked(true);
    try {
      localStorage.setItem(STORAGE_GUIDE_KEY, 'true');
      document.cookie = `${STORAGE_GUIDE_KEY}=1; path=/; max-age=31536000; SameSite=Lax`;
    } catch {}
  };

  return (
    <Tooltip portal dismissOnAction placement="bottom" content={
      <span className={styles.guideTip}>
        {newTab ? copy.guideCalc : copy.guideTitle}
        {newTab && <small>{copy.openTab} ↗</small>}
      </span>
    }>
      <Link
        href="/datamine/multype/guide/"
        target={newTab ? '_blank' : undefined}
        rel={newTab ? 'noreferrer' : undefined}
        onClick={handleGuideClick}
        className={`${styles.guideLink} ${guideClicked ? styles.guideLinkRegular : styles.guideLinkRainbow}`}
      >
        <span className={styles.guideLinkInner}>
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="16" x2="12" y2="12" />
            <line x1="12" y1="8" x2="12.01" y2="8" />
          </svg>
          <span>{copy.guideButton}</span>
        </span>
      </Link>
    </Tooltip>
  );
}
