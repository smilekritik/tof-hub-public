"use client";

import { createLocaleCopies, localizedUi, translateUiText } from '@tof-hub/i18n';
import Link from 'next/link';
import { useState, useMemo } from "react";
import { useI18n } from "@/lib/i18n";
import type {ChangelogRelease} from "./changelog-data";
import {SECTION_FILTERS} from "./public-release-notes";
import styles from "./changelog.module.css";

const UI_COPY = createLocaleCopies({
  en: {
    filterAll: "All Updates",
    filtersAria: "Filter by section",
    releasesTitle: "Update history",
    emptyNotice: "No changelog entries match the selected filter.",
  },
  ru: {
    filterAll: "Все обновления",
    filtersAria: "Фильтр по разделам",
    releasesTitle: "История обновлений",
    emptyNotice: "Нет записей, соответствующих выбранному фильтру.",
  },
});

export function ChangelogView({releases}: {releases: ChangelogRelease[]}) {
  const { locale: lang } = useI18n();
  const t = UI_COPY[lang];
  const [selectedSection, setSelectedSection] = useState<string>("all");

  const filteredReleases = useMemo(() => {
    const filter = SECTION_FILTERS.find(group => group.label === selectedSection);
    if (!filter) return releases;
    return releases.map((rel) => {
      const matchingChanges = rel.changes.filter((ch) => filter.sections.includes(ch.section));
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
              return (
                <li key={release.version} className={styles.release} data-latest={index === 0 || undefined} data-history={release.history}>
                  <div className={styles.releaseMeta}>
                    <span className={styles.version}>{release.label ? localizedUi(release.label, lang) : `v${release.version}`}</span>
                    <time className={styles.date}>{release.date}</time>
                    <span className={styles.client}>{localizedUi({en: release.client, ru: release.clientRu}, lang)}</span>
                  </div>
                  <article className={`editorial-panel ${styles.releaseBody}`}>
                    <h2 className={styles.heading}>{localizedUi(release.heading, lang) || release.heading.en}</h2>
                    <ul className={styles.changes}>
                      {release.changes.map((item, idx) => {
                        const topic = item.topic
                          ? localizedUi(item.topic, lang) || item.topic.en
                          : translateUiText(item.section, lang);
                        return (
                          <li key={idx} data-changelog-section={item.section} className={styles.change}>
                            {item.href
                              ? <Link href={item.href} className={styles.section}>{topic}<span aria-hidden="true"> →</span></Link>
                              : <span className={styles.section}>{topic}</span>}
                            <p className={styles.changeText}>{localizedUi(item.text, lang) || item.text.en}</p>
                          </li>
                        );
                      })}
                    </ul>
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
