"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { Lightbox, Modal, ModalBody, ModalHeader, ModalTitle } from "@tof-hub/ui";
import { useI18n } from "@/lib/i18n";
import { localeText } from "@/lib/i18n/text";
import { SimulacraHeroCard } from "@/features/simulacra/components/simulacra-hero-card";
import { isFillerAdvancement } from "@/features/simulacra/components/simulacra-advancements-section";
import { formatRichText } from "@/features/simulacra/utils/format-rich-text";
import { getSimulacraStrings } from "@/features/simulacra/copy";
import { availableItem, type InfoHubPreview } from "./preview-data";
import { prepareInfoImages, simulacrumHeroArt } from "./prepare-preview";
import type { InfoHubStrings } from "./types";
import { Arrow, href, InfoPanel, ModeChoice, Picker, Pending, type Mode } from "./preview-parts";
import styles from "./showcase-previews.module.css";

/** Clone a prefix of sanitized native rich text, preserving its markup. */
function prefixHtml(root: HTMLElement, limit: number) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let count = 0,
    current = walker.nextNode();
  const range = document.createRange();
  range.selectNodeContents(root);
  while (current) {
    const length = current.textContent?.length ?? 0;
    if (count + length >= limit) {
      range.setEnd(current, limit - count);
      break;
    }
    count += length;
    current = walker.nextNode();
  }
  const fragment = document.createElement("span");
  fragment.append(range.cloneContents());
  return fragment.innerHTML;
}
function RichExcerpt({
  html,
  budget,
  onExcerpt,
}: {
  html: string;
  budget: number;
  onExcerpt: (value: boolean) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    function measure() {
      if (!el || !el.clientWidth) return;
      const root = document.createElement("div");
      root.innerHTML = html;
      const text = root.textContent ?? "";
      const cap = 4096;
      const fits = () => el.scrollHeight <= budget + 1 && el.scrollWidth <= el.clientWidth + 1;
      if (text.length <= cap) {
        el.innerHTML = html;
        if (fits()) {
          onExcerpt(false);
          return;
        }
      }
      const slice = text.slice(0, cap);
      const ends = Array.from(
        new Intl.Segmenter(undefined, { granularity: "sentence" }).segment(slice),
      )
        .map((v) => v.index + v.segment.trimEnd().length)
        .filter((v) => v > 0 && v < text.length);
      const tryPrefix = (length: number) => {
        el.innerHTML = prefixHtml(root, length) + "…";
        return fits();
      };
      function best(candidates: number[]) {
        let lo = 0,
          hi = candidates.length - 1,
          found = -1;
        while (lo <= hi) {
          const mid = (lo + hi) >> 1;
          if (tryPrefix(candidates[mid]!)) {
            found = mid;
            lo = mid + 1;
          } else hi = mid - 1;
        }
        if (found < 0) return false;
        tryPrefix(candidates[found]!);
        return true;
      }
      if (
        !best(ends) &&
        !best(
          Array.from(slice.matchAll(/\S+/gu))
            .map((m) => m.index! + m[0].length)
            .filter((v) => v < text.length),
        )
      )
        el.textContent = "…";
      onExcerpt(true);
    }
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [html, budget, onExcerpt]);
  return <div ref={ref} className={styles.advText} style={{ maxHeight: budget }} dangerouslySetInnerHTML={{ __html: html }} />;
}

export function SimulacraShowcase({
  data, copy, loading, retry,
}: {
  data: InfoHubPreview;
  copy: InfoHubStrings;
  loading: boolean;
  retry: () => void;
}) {
  const { locale } = useI18n();
  const t = localeText(locale);
  const strings = getSimulacraStrings(locale);
  const [mode, setMode] = useState<Mode>("gacha"),
    [picked, setPicked] = useState(""),
    [star, setStar] = useState(1);
  const [image, setImage] = useState<{ src: string; caption?: string; webpSrc?: string } | null>(
    null,
  );
  const [fullOpen, setFullOpen] = useState(false),
    [excerpt, setExcerpt] = useState(false),
    [budget, setBudget] = useState(180);
  const area = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = area.current;
    if (!el) return;
    const measure = () => {
      const unit = parseFloat(getComputedStyle(document.documentElement).fontSize) / 16;
      const reserve = window.innerWidth <= 600 ? 37 : window.innerHeight <= 780 ? 54 : 69;
      setBudget(Math.max(18 * unit, el.clientHeight - reserve * unit));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const choiceEpoch = useRef(0);
  const group = data.simulacra?.[mode], records = group?.rows ?? [];
  const selected = records.find((item) => item.id === picked) ?? records[0] ?? null;
  const character = availableItem(group, selected?.id);
  const entries = (character?.advancements ?? []).filter(
    (entry): entry is Record<string, unknown> & { star: number } => typeof entry.star === "number",
  );
  const shown =
    mode === "mmo" && entries.some((entry) => !isFillerAdvancement(entry))
      ? entries.filter((entry) => !isFillerAdvancement(entry))
      : entries;
  const effect = shown.find((entry) => entry.star === star) ?? shown[0];
  const text = String(
    effect?.rich || effect?.desc || effect?.description || effect?.desc_en || strings.noAdvDesc,
  );
  const html = formatRichText(text);
  const name = character?.name || character?.name_en || character?.id || "";
  const open =
    href("simulacra", {
      server: mode,
      ...(selected ? { char: String(selected.slug || selected.id) } : {}),
    }) + (effect ? `#advancement-${effect.star}` : "");
  const reset = (next: Mode) => {
    setMode(next);
    setPicked("");
    setStar(next === "mmo" ? 3 : 1);
  };
  return (
    <InfoPanel
      id="simulacra"
      title={copy.simulacraTitle}
      description={t(
        "Character profiles, weapon skills and advancement effects.",
        "Профили персонажей, навыки оружия и эффекты улучшений.",
      )}
      controls={<ModeChoice value={mode} onChange={reset} choiceEpoch={choiceEpoch} prepare={next => prepareInfoImages([simulacrumHeroArt(data.simulacra?.[next].rows[0])])} />}
      href={open}
      catalog={href("simulacra", { server: mode })}
      count={group?.total}
      action={t("Open character", "Открыть персонажа")}
    >
      <div className={styles.stack}>
        <Picker
          records={records}
          selected={selected?.id}
          onChange={(id) => {
            setPicked(id);
          }}
          label={t("Recent character entries", "Последние персонажи")}
          name={(item) => item.name || item.name_en || item.id}
          image={(item) => item.avatar}
          prepare={(item) => prepareInfoImages([simulacrumHeroArt(item)])}
          choiceEpoch={choiceEpoch}
        />
        <div className={styles.simSpot}>
          <div className={styles.simHero}>
            {character ? (
              <SimulacraHeroCard
                key={mode + character.id}
                character={character}
                locale={locale}
                serverMode={mode}
                strings={strings}
                weaponLevel={200}
                onOpenLightbox={(src, caption, webpSrc) => setImage({ src, caption, webpSrc })}
              />
            ) : (
              <Pending loading={loading} retry={retry} />
            )}
          </div>
          <div className={styles.advSection}>
            <div className={styles.advHeading}>
              <h3>{strings.sectionAdvancements}</h3>
              {shown.length !== entries.length ? (
                <small>{t("Combat effects", "Боевые эффекты")}</small>
              ) : null}
            </div>
            <div className={styles.stars} role="group" aria-label={strings.sectionAdvancements}>
              {shown.map((entry) => (
                <button
                  type="button"
                  key={entry.star}
                  aria-pressed={entry.star === effect?.star}
                  aria-label={`${t("Advancement", "Улучшение")} ${entry.star}`}
                  onClick={() => setStar(entry.star)}
                >
                  ★{entry.star}
                </button>
              ))}
            </div>
            <div className={styles.advArea} ref={area}>
              {effect ? (
                <div className={styles.advCard}>
                  <div className={styles.advHead}>
                    <span>★{effect.star}</span>
                    <button
                      type="button"
                      onClick={() => setFullOpen(true)}
                      aria-label={t("Read full advancement", "Прочитать улучшение целиком")}
                    >
                      {excerpt ? t("Full effect", "Полный эффект") : t("Details", "Подробнее")}{" "}
                      <Arrow />
                    </button>
                  </div>
                  <RichExcerpt html={html} budget={budget} onExcerpt={setExcerpt} />
                </div>
              ) : (
                <p>{strings.noAdvDesc}</p>
              )}
            </div>
          </div>
        </div>
      </div>
      <Lightbox
        isOpen={image !== null}
        onClose={() => setImage(null)}
        src={image?.src}
        webpSrc={image?.webpSrc}
        alt={image?.caption}
        title={image?.caption}
        locale={locale}
        zoomable={false}
      />
      <Modal
        isOpen={fullOpen && !!effect}
        onClose={() => setFullOpen(false)}
        size="lg"
        ariaLabel={strings.sectionAdvancements}
      >
        <ModalHeader>
          <ModalTitle>
            {strings.sectionAdvancements} · {name} · ★{effect?.star}
          </ModalTitle>
        </ModalHeader>
        <ModalBody>
          <div className={styles.fullRich} dangerouslySetInnerHTML={{ __html: html }} />
          <Link href={open} prefetch={false} className={styles.gold}>
            {t("Advancement on the page", "Улучшение на странице")}
            <Arrow />
          </Link>
        </ModalBody>
      </Modal>
    </InfoPanel>
  );
}
