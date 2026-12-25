"use client";

import { localizedUi } from '@tof-hub/i18n';
import { createLocaleCopies, translateUiText } from '@tof-hub/i18n';
import Link from 'next/link';
import React, { useState, useMemo } from "react";
import { useI18n } from "@/lib/i18n";
import type {ChangelogChange, ChangelogRelease} from "./changelog-data";
import {SECTION_FILTERS} from "./public-release-notes";
import styles from "./changelog.module.css";

const UI_COPY = createLocaleCopies({
  en: {
    filterAll: "All Updates",
    filtersAria: "Filter by section",
    tagUi: "UI",
    tagFeature: "Feature",
    tagData: "Data",
    tagFix: "Fix",
    releasesTitle: "Update history",
    emptyNotice: "No changelog entries match the selected filter.",
  },
  ru: {
    filterAll: "Все обновления",
    filtersAria: "Фильтр по разделам",
    tagUi: "Интерфейс",
    tagFeature: "Нововведение",
    tagData: "Данные",
    tagFix: "Исправление",
    releasesTitle: "История обновлений",
    emptyNotice: "Нет записей, соответствующих выбранному фильтру.",
  },
});

const TAG_LABEL_KEYS: Record<ChangelogChange["tag"], "tagUi" | "tagFeature" | "tagData" | "tagFix"> = {
  UI: "tagUi",
  FEATURE: "tagFeature",
  DATA: "tagData",
  FIX: "tagFix",
};

export function ChangelogView({releases}: {releases: ChangelogRelease[]}) {
  const { locale: lang } = useI18n();
  const t = UI_COPY[lang];
  const [selectedSection, setSelectedSection] = useState<string>("all");

  const filteredReleases = useMemo(() => {
    if (selectedSection === "all") return releases;
    return releases.map((rel) => {
      const matchingChanges = rel.changes.filter((ch) => SECTION_FILTERS.find(filter => filter.label === selectedSection)?.sections.includes(ch.section));
      if (matchingChanges.length === 0) return null;
      return { ...rel, changes: matchingChanges };
    }).filter(Boolean) as typeof releases;
  }, [releases, selectedSection]);

  return (
    <div className={`editorial-page editorial-layout ${styles.page}`}>
      <section className={styles.releases} aria-labelledby="changelog-releases">
        <div className="editorial-section__head">
          <h1 id="changelog-releases" className={styles.title}>{t.releasesTitle}</h1>
        </div>
        <div className={`editorial-filters ${styles.filters}`} role="group" aria-label={t.filtersAria}>
          <button
            type="button"
            onClick={() => setSelectedSection("all")}
            aria-pressed={selectedSection === "all"}
            className="editorial-filter"
          >
            {t.filterAll}
          </button>
          {SECTION_FILTERS.map(({label: sec}) => (
            <button
              key={sec}
              type="button"
              onClick={() => setSelectedSection(sec)}
              aria-pressed={selectedSection === sec}
              className="editorial-filter"
            >
              {translateUiText(sec, lang)}
            </button>
          ))}
        </div>

        {filteredReleases.length === 0 ? (
          <div className="editorial-panel mt-8 p-8 text-center text-sm text-text-muted">
            {t.emptyNotice}
          </div>
        ) : (
          <ol className={styles.timeline}>
            {filteredReleases.map((release, index) => {
              const changes = release.version.startsWith('site-notes-')
                ? [...release.changes].sort((a, b) => Number(b.tag === 'DATA') - Number(a.tag === 'DATA'))
                : release.changes;
              const entries = changes.map((item, idx) => (
                <li key={idx} data-changelog-section={item.section} className={styles.change}>
                  <div className={styles.changeMeta}>
                    {item.href
                      ? <Link href={item.href} className={styles.section}>{translateUiText(item.section, lang)}</Link>
                      : <span className={styles.section}>{translateUiText(item.section, lang)}</span>}
                    <span className={styles.tag}>{t[TAG_LABEL_KEYS[item.tag]]}</span>
                  </div>
                  <p className={styles.changeText}>{localizedUi(item.text, lang) || item.text.en}</p>
                </li>
              ));
              return (
                <li key={release.version} className={styles.release} data-latest={index === 0 || undefined} data-history={release.history}>
                  <div className={styles.releaseMeta}>
                    <span className={styles.version}>{release.label ? localizedUi(release.label, lang) : `v${release.version}`}</span>
                    <time className={styles.date}>{release.date}</time>
                    <span className={styles.client}>{localizedUi({en: release.client, ru: release.clientRu}, lang)}</span>
                  </div>
                  <article className={`editorial-panel ${styles.releaseBody}`}>
                    {release.summary && <p className={styles.summary}>{localizedUi(release.summary, lang) || release.summary.en}</p>}
                    <ul className={styles.changes}>{entries.slice(0, 5)}</ul>
                    {entries.length > 5 && (
                      <details className={styles.moreChanges}>
                        <summary>{translateUiText('Show more', lang)} (+{entries.length - 5})</summary>
                        <ul className={styles.changes}>{entries.slice(5)}</ul>
                      </details>
                    )}
                  </article>
                </li>
              );
            })}
          </ol>
        )}
      </section>
    </div>
  );
}
