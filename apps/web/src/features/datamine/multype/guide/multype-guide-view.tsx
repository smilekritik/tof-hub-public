"use client";
import { localized } from "@tof-hub/i18n";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useI18n } from "@/lib/i18n";
import { MULTYPE_COPY } from "../multype-copy";
import { categoryLabel } from "../multype-labels";
import { localeText } from "@/lib/i18n/text";
import { GUIDE_COPY, type GuideCopy } from "./guide-copy";
import { StackingExample, GuideCategoryBoard } from "./guide-examples";
import styles from "./guide.module.css";

function GuideBackLink({ label }: { label: string }) {
  return (
    <Link className={"guide-back-link"} href="/datamine/multype/">
      <svg
        width={"14"}
        height={"14"}
        viewBox={"0 0 24 24"}
        fill={"none"}
        stroke={"currentColor"}
        strokeWidth={"2.2"}
        strokeLinecap={"round"}
        strokeLinejoin={"round"}
        aria-hidden={"true"}
      >
        <line x1={"19"} y1={"12"} x2={"5"} y2={"12"}></line>
        <polyline points={"12 19 5 12 12 5"}></polyline>
      </svg>
      <span>{label}</span>
    </Link>
  );
}

const SECTION_IDS = ["overview", "tables", "simplified", "calculator", "renaming", "disclaimer"] as const;
function GuideToc({ t, active }: { t: GuideCopy; active: string }) {
  const labels = [t.tocOverview, t.tocTables, t.tocSimplified, t.calculatorTitle, t.tocRenaming, t.tocDisclaimer];
  return (
    <>
      {SECTION_IDS.map((id, index) => (
        <a
          key={id}
          className={"guide-toc__link" + (active === id ? " guide-toc__link--active" : "")}
          aria-current={active === id ? "location" : undefined}
          href={"#" + id}
        >
          {labels[index]}
        </a>
      ))}
    </>
  );
}
export function MultypeGuideView() {
  const { locale } = useI18n();
  const t = GUIDE_COPY[locale];
  const [active, setActive] = useState<string>("overview");
  useEffect(() => {
    let frame = 0;
    const update = () => {
      // The final section can be too short to reach the sticky header.
      if (window.scrollY > 0 && window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2) {
        setActive(SECTION_IDS[SECTION_IDS.length - 1]);
        return;
      }
      const top =
        (document.querySelector("[data-site-header]")?.getBoundingClientRect().bottom ?? 80) + 45;
      let current: string = "overview";
      for (const id of SECTION_IDS) {
        const section = document.getElementById(id);
        if (section && section.getBoundingClientRect().top <= top) current = id;
      }
      setActive(current);
    };
    const scroll = () => {
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = 0;
          update();
        });
    };
    update();
    window.addEventListener("scroll", scroll, { passive: true });
    window.addEventListener("resize", scroll);
    const observer = new ResizeObserver(scroll);
    observer.observe(document.body);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", scroll);
      window.removeEventListener("scroll", scroll);
      cancelAnimationFrame(frame);
    };
  }, []);
  const table = localized(MULTYPE_COPY, locale);
  const label = localeText(locale);
  const calc = label("Damage multiplier", "Множитель урона");
  const toc = <GuideToc t={t} active={active} />;
  return (
    <div className={styles.root}>
      <article>
        <header id="overview">
          <div className={styles.links}>
            <GuideBackLink label={t.backToTool} />
            <Link href="/tools/multiplier/">{calc} →</Link>
          </div>
          <p className={styles.kicker}>{t.heroEyebrow}</p>
          <h1>{t.heroTitle}</h1>
          <p>{t.heroSubtitle}</p>
        </header>
        <nav className="guide-inline-toc" aria-label={t.tocTitle}>{toc}</nav>
        <section id="tables">
          <h2>{t.secTablesTitle}</h2>
          <p>{t.rule}</p>
          <StackingExample t={t} locale={locale} />
          <h3>{t.simplifiedCrossMultiTitle}</h3>
          <p>{t.simplifiedCrossMultiText}</p>
          <div className={styles.formula}>100 × (1 + 20%) × (1 + 10%) = <strong>132</strong></div>
        </section>
        <section id="simplified">
          <h2>{t.secSimplifiedTitle}</h2>
          <p>{t.simplifiedIntro}</p>
          <dl className={styles.list}>
            <div><dt>{t.simplifiedRuleWeaponsTitle}</dt><dd>{t.simplifiedRuleWeaponsText}</dd></div>
            <div><dt>{t.groupMatrixTitle}</dt><dd>{t.simplifiedRuleNoCrossText}</dd></div>
            <div><dt>{t.simplifiedRuleTraitsTitle}</dt><dd>{t.simplifiedRuleTraitsText}</dd></div>
            <div><dt>{t.simplifiedRuleRelicsTitle}</dt><dd>{t.simplifiedRuleRelicsText}</dd></div>
            <div><dt>{categoryLabel("ModuleExtraType_ProfessionPassive", locale)}</dt><dd>{t.simplifiedRuleClass}</dd></div>
            <div><dt>{label("Damage taken by enemy", "Урон по цели")}</dt><dd>{t.simplifiedRuleCharge}</dd></div>
          </dl>
          <details>
            <summary>{t.simplifiedExceptionTitle} · {t.tablesExampleBadge}</summary>
            <p>{t.simplifiedExceptionText}</p>
          </details>
        </section>
        <section id="calculator">
          <h2>{t.calculatorTitle}</h2>
          <p>{t.headline}</p>
          <h3>{label("Team over solo", "Вклад команды")}</h3>
          <p>{t.comparison}</p>
          <h3>{label("Average hit vs. target", "Средний удар по цели")}</h3>
          <p>{t.average}</p>
          <div className={styles.formula}>
            <strong>{label("With team before RES", "С командой до RES")}</strong>
            <span>{label("Total ATK", "Итоговая ATK")} × {label("Crit", "Крит")} × (1 + {label("Build DMG%", "Урон из Build")}) × {label("Final damage", "Финальный урон")} × {label("Elemental damage", "Стихийный урон")} × {label("Damage taken by enemy", "Урон по цели")}</span>
          </div>
          <h3>{t.simplifiedElementalAlertTitle}</h3>
          <p>{t.mitigation}</p>
          <div className={styles.formula}>
            <span>100 × (1 − 80%) = 20</span>
            <span>100 × (1 − 70%) = 30</span>
            <strong>30 ÷ 20 = ×{new Intl.NumberFormat(locale).format(1.5)}</strong>
          </div>
          <details>
            <summary>{label("Personal ignore", "Личный игнор")} · {label("Enemy RES reduction", "Снижение RES цели")}</summary>
            <p>{t.simplifiedElementalAlertP1}</p>
            <p>{t.simplifiedElementalAlertP2}</p>
          </details>
        </section>
        <section id="renaming">
          <h2>{t.secRenamingTitle}</h2>
          <p>{t.renamingP1}</p>
          <dl className={styles.list}>
            <div><dt>{table.calculator}</dt><dd>{t.modeHint}</dd></div>
            <div><dt>{table.scanResults}</dt><dd>{table.scanHint}</dd></div>
            <div><dt>{table.datamined}</dt><dd>{table.rawSearch}</dd></div>
          </dl>
          <h3>{table.main} → {table.sub} → {table.sources}</h3>
          <p>{t.renamingP2}</p>
          <p><strong>{t.column}</strong></p>
          <p>{t.renamingP3}</p>
          <p className={styles.note}>{t.disclaimerIntro}</p>
          <GuideCategoryBoard t={t} locale={locale} />
          <details>
            <summary>{t.simplifiedRuleWeaponsTitle} · {table.datamined}</summary>
            <p>{t.simplifiedRuleWeaponsActive}</p>
            <p>{t.simplifiedRuleWeaponsPassive}</p>
          </details>
        </section>
        <section id="disclaimer">
          <h2>{t.secDisclaimerTitle}</h2>
          <p>{t.disclaimerBeDesc}</p>
          <p>{t.tablesExampleDesc}</p>
          <p className={styles.note}>{t.disclaimerConclusion}</p>
          <div className={styles.links}>
            <GuideBackLink label={t.backToTool} />
            <Link href="/tools/multiplier/">{calc} →</Link>
          </div>
        </section>
      </article>
      <aside className="guide-sidebar">
        <nav aria-label={t.tocTitle}>
          <div className={styles.kicker}>{t.tocTitle}</div>
          {toc}
        </nav>
      </aside>
    </div>
  );
}
