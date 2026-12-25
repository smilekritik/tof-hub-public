"use client";

import { useEffect, useState, type SyntheticEvent } from "react";
import { gameAsset } from "@tof-hub/game-assets";
import Link from "next/link";
import { useI18n } from "@/lib/i18n";
import { localeText } from "@/lib/i18n/text";
import { getArtsStrings } from "@/features/info-sections/arts/copy";
import {
  cleanArtTitle,
  getArtCategoryBadge,
} from "@/features/info-sections/arts/constants";
import type { ArtworkItem } from "@/features/info-sections/arts/types";
import type { CosmeticCategory } from "@/features/info-sections/cosmetics/types";
import { getCosmeticsStrings } from "@/features/info-sections/cosmetics/copy";
import {
  getCosmeticCategoryTone,
  normalizeQuality,
} from "@/features/info-sections/cosmetics/constants";
import native from "@/features/info-sections/cosmetics/cosmetics.module.css";
import badges from "@/features/info-sections/common/catalog-badges.module.css";
import { href, InfoPanel, Pic, Pending } from "./preview-parts";
import type { PreviewGroup } from "./preview-data";
import { prepareInfoImages, usePreparedChoice } from "./prepare-preview";
import styles from "./showcase-previews.module.css";

export type CosmeticPreviewRow = {
  id: string;
  category: CosmeticCategory;
  name?: string;
  name_en?: string;
  name_ru?: string;
  rarity?: string;
  quality?: string;
  image: string;
  version: string | null;
};
export type CosmeticsPreview = {
  records: CosmeticPreviewRow[];
  total: number;
  newCount: number;
  versions: string[];
};
/** Crop transparent texture padding for the small gallery tiles. Only the six visible images are sampled. */
type CropBounds = { view: string; w: number; h: number };
const cropCache = new Map<string, CropBounds>();
function CosmeticArtwork({ src, name }: { src: string; name: string }) {
  const url = gameAsset(src);
  const [measured, setMeasured] = useState<{ url: string; bounds: CropBounds } | null>(null);
  const bounds = cropCache.get(url) ?? (measured?.url === url ? measured.bounds : null);
  function measure(event: SyntheticEvent<HTMLImageElement>) {
    const image = event.currentTarget,
      w = image.naturalWidth,
      h = image.naturalHeight;
    if (!w || !h) return;
    try {
      const canvas = document.createElement("canvas"),
        ratio = Math.min(1, 192 / Math.max(w, h));
      canvas.width = Math.max(1, Math.round(w * ratio));
      canvas.height = Math.max(1, Math.round(h * ratio));
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) return;
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const data = context.getImageData(0, 0, canvas.width, canvas.height).data;
      let left = canvas.width,
        top = canvas.height,
        right = -1,
        bottom = -1;
      for (let y = 0; y < canvas.height; y++)
        for (let x = 0; x < canvas.width; x++)
          if (data[(y * canvas.width + x) * 4 + 3]! > 0) {
            left = Math.min(left, x);
            right = Math.max(right, x);
            top = Math.min(top, y);
            bottom = Math.max(bottom, y);
          }
      if (right < left || bottom < top) return;
      const x = (left * w) / canvas.width,
        y = (top * h) / canvas.height,
        boxW = ((right - left + 1) * w) / canvas.width,
        boxH = ((bottom - top + 1) * h) / canvas.height;
      const value = { view: [x, y, boxW, boxH].join(" "), w, h };
      cropCache.set(url, value);
      while (cropCache.size > 48) cropCache.delete(cropCache.keys().next().value!);
      setMeasured({ url, bounds: value });
    } catch {
      /* Unreadable external texture: keep the unmodified native image. */
    }
  }
  return bounds ? (
    <svg role="img" aria-label={name} viewBox={bounds.view} preserveAspectRatio="xMidYMid meet">
      <image href={url} width={bounds.w} height={bounds.h} />
    </svg>
  ) : (
    <img src={url} alt={name} decoding="async" onLoad={measure} />
  );
}
export function CosmeticsShowcase({ data, loading, retry }: { data: CosmeticsPreview | null; loading: boolean; retry: () => void }) {
  const { locale } = useI18n(),
    t = localeText(locale),
    strings = getCosmeticsStrings(locale);
  const [size, setSize] = useState(6),
    [start, setStart] = useState(0);
  useEffect(() => {
    const mq = window.matchMedia("(max-width:600px)");
    const update = () => setSize(mq.matches ? 4 : 6);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  const records = data?.records ?? [],
    pages = Math.max(1, Math.ceil(records.length / size)),
    page = Math.min(Math.floor(start / size), pages - 1),
    items = records.slice(page * size, (page + 1) * size);
  const categories: Record<string, string> = {
    SimulacrumHauteCouture: t("Haute couture", "Высокая мода"),
    Dress: t("Outfit", "Наряд"),
    Headwear: t("Headwear", "Головной убор"),
    Glider: t("Glider", "Планер"),
    GuideNPC: t("Servant", "Спутник"),
    Medal: t("Medal", "Медаль"),
    CutePet: t("Pet", "Питомец"),
    Mount: t("Mount", "Транспорт"),
    Enemies: t("Enemy", "Противник"),
    Title: t("Title", "Титул"),
    Avatar: t("Avatar", "Аватар"),
    AvatarFrame: t("Frame", "Рамка"),
    ChatBubble: t("Chat bubble", "Облачко чата"),
    ChatBox: t("Chat box", "Оформление чата"),
    ChatSticker: t("Sticker", "Стикер"),
    Badge: t("Badge", "Значок"),
  };
  const versions = data?.versions.join(" / ");
  return (
    <InfoPanel
      id="cosmetics"
      title={t("Cosmetics", "Косметика")}
      description={
        versions
          ? t(
              `Recent gallery additions: ${versions}.`,
              `Последние пополнения галереи: ${versions}.`,
            )
          : t("Recent additions to the gallery.", "Последние пополнения галереи.")
      }
      href={href("cosmetics")}
      action={t("Open gallery", "Открыть галерею")}
      note={
        <span className={styles.catalog}>
          {t("In the catalog", "В каталоге")}
          {data ? ` · ${data.total.toLocaleString(locale)}` : ""}
        </span>
      }
    >
      <div className={styles.cosmeticsBody}>
        <div className={styles.cosmeticsLine}>
          <strong>
            {t("New to the catalog", "Новое в каталоге")} <small>· {data?.newCount ?? "—"}</small>
          </strong>
          <div
            className={styles.pager}
            role="group"
            aria-label={t("Cosmetics pages", "Страницы косметики")}
          >
            <button
              type="button"
              aria-label={t("Previous items", "Предыдущие предметы")}
              disabled={page === 0}
              onClick={() => setStart((page - 1) * size)}
            >
              ‹
            </button>
            <span aria-live="polite">
              {page + 1} / {pages}
            </span>
            <button
              type="button"
              aria-label={t("Next items", "Следующие предметы")}
              disabled={page + 1 >= pages}
              onClick={() => setStart((page + 1) * size)}
            >
              ›
            </button>
          </div>
        </div>
        {!data ? <Pending loading={loading} retry={retry} /> : items.length ? (
          <div className={styles.cosmeticsGrid} data-cosmetics-grid="">
            {items.map((row) => {
              const tone = getCosmeticCategoryTone(row.category),
                label = categories[row.category] || row.category,
                quality = normalizeQuality(row.quality || row.rarity),
                raw =
                  (locale === "ru" ? row.name_ru || row.name_en : row.name || row.name_en) ||
                  row.name_ru,
                missing = !raw || raw === row.id || raw === "DNT";
              const name = missing
                ? row.category === "Dress"
                  ? t("Untranslated outfit", "Наряд без перевода")
                  : t("Untranslated name", "Название без перевода")
                : raw;
              return (
                <Link
                  key={`${row.category}:${row.id}`}
                  href={href("cosmetics", { outfit: row.id })}
                  prefetch={false}
                  title={missing ? `${name} · ${row.id}` : name}
                  data-cosmetic-id={row.id}
                  className={`${native.cosmeticCard} ${native[`cosmeticCard--category-${tone}`] ?? ""} ${styles.cosmeticCard}`}
                >
                  <div className={`${native.previewWrap} ${styles.cosmeticStage}`}>
                    <header>
                      <span className={`${native.typeTag} ${native[`typeTag--${tone}`] ?? ""}`}>
                        {label}
                      </span>
                      {quality ? <small>{quality}</small> : null}
                    </header>
                    <CosmeticArtwork src={row.image} name={name} />
                  </div>
                  <div className={styles.cosmeticMeta}>
                    <span>{name}</span>
                    <span className={badges.newBadge}>{strings.newBadge}</span>
                  </div>
                </Link>
              );
            })}
          </div>
        ) : (
          <p className={styles.pending}>
            {t(
              "No verified recent additions in this snapshot.",
              "Нет подтверждённых новых предметов в этой выгрузке.",
            )}
          </p>
        )}
      </div>
    </InfoPanel>
  );
}
function thumbTitle(value: string) {
  const version = value.match(/^(?:Version|Версия)\s+([\d.]+)\s*(?:[—–-]|$)/i);
  return version ? version[1] : value.replace(/\s+Wallpaper$/i, "").replace(/^Фон\s+/i, "");
}
export function ArtsShowcase({ data, loading, retry }: { data: PreviewGroup<ArtworkItem> | null; loading: boolean; retry: () => void }) {
  const { locale } = useI18n(),
    t = localeText(locale),
    strings = getArtsStrings(locale),
    [index, setIndex] = useState(0);
  const records = data?.rows ?? [], item = records[index] ?? records[0];
  const selection = usePreparedChoice<number>(setIndex, (i: number) => prepareInfoImages([records[i]?.webpUrl || records[i]?.url]), locale);
  const title = (row: ArtworkItem) => cleanArtTitle(row.title, locale === "ru", locale) || row.id;
  const open = href("arts", item ? { art: item.id } : {});
  return (
    <InfoPanel
      id="arts"
      title={t("Artworks & wallpapers", "Арты и обои")}
      description={t(
        "Latest additions to the gallery: artwork and backgrounds from the game client.",
        "Последние добавления в галерее: иллюстрации и фоны из игрового клиента.",
      )}
      href={open}
      count={data?.total}
      action={t("Open artwork", "Открыть арт")}
    >
      {item ? (
        <div className={styles.artBody}>
          <figure className={styles.artFeature}>
            <Link
              href={open}
              prefetch={false}
              className={styles.artFrame}
              aria-label={`${t("Open artwork:", "Открыть арт:")} ${title(item)}`}
            >
              <Pic src={item.webpUrl || item.url} alt={title(item)} />
            </Link>
            <figcaption className={styles.artCaption}>
              <div>
                <h3 title={title(item)}>{title(item)}</h3>
                <div className={styles.artMeta}>
                  {item.isNew ? <b>{strings.tabNew}</b> : null}
                  <span>{getArtCategoryBadge(item, strings).text}</span>
                  {item.addedInVersion ? (
                    <span
                      title={t(
                        "First appearance in the gallery, not necessarily the game release.",
                        "Версия первого появления в галерее, не обязательно релиз игры.",
                      )}
                    >
                      {t("Added in", "Добавлено в")} {item.addedInVersion}
                    </span>
                  ) : null}
                </div>
              </div>
              <span className={styles.resolution}>
                {item.width && item.height ? `${item.width} × ${item.height}` : "—"}
              </span>
            </figcaption>
          </figure>
          <div
            className={styles.artStrip}
            role="group"
            aria-label={t("Latest added artworks", "Последние добавленные арты")}
          >
            {records.map((row, i) => (
              <button
                type="button"
                key={row.id}
                aria-pressed={row.id === item.id}
                onPointerEnter={() => selection.preload(i)}
                onFocus={() => selection.preload(i)}
                onClick={() => selection.choose(i)}
                aria-label={title(row)}
                title={title(row)}
              >
                <span>
                  <Pic src={row.thumbUrl || row.webpUrl || row.url} />
                </span>
                <small>{thumbTitle(title(row))}</small>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <Pending loading={loading} retry={retry} />
      )}
    </InfoPanel>
  );
}
