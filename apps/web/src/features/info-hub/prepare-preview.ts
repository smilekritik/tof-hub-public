"use client";

import { useEffect, useRef } from "react";
import { gameAsset } from "@tof-hub/game-assets";
import type { SimulacraDatasetItemRaw } from "@tof-hub/contracts";

type Images = readonly (string | null | undefined)[];
const warmed = new Map<string, { at: number; ready: Promise<void> }>();
const MAX_IMAGES = 24;
const MAX_WAIT = 750;

function warm(url: string) {
  const cached = warmed.get(url);
  if (cached && Date.now() - cached.at < 120_000) {
    warmed.delete(url); warmed.set(url, cached);
    return cached.ready;
  }
  warmed.delete(url);
  const ready = new Promise<void>(resolve => {
    const image = new Image();
    let done = false;
    const finish = () => {
      if (done) return;
      done = true; clearTimeout(timer);
      image.onload = null; image.onerror = null;
      resolve();
    };
    const timer = window.setTimeout(finish, MAX_WAIT);
    image.onload = () => { void image.decode().catch(() => undefined).then(finish); };
    image.onerror = finish;
    image.src = url;
    if (image.complete) void image.decode().catch(() => undefined).then(finish);
  });
  warmed.set(url,{ at: Date.now(), ready });
  while (warmed.size > MAX_IMAGES) warmed.delete(warmed.keys().next().value!);
  return ready;
}

/** Warm a bounded foreground thumbnail/hero only; no catalog or entire gallery preload. */
export async function prepareInfoImages(images: Images) {
  if (typeof window === "undefined" || document.hidden ||
      (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return;
  const urls = [...new Set(images.filter((v): v is string => Boolean(v)).map(src =>
    src.startsWith("/datamine/shared/assets/") ? src : gameAsset(src),
  ))].slice(0, 2);
  await Promise.all(urls.map(warm));
}

/** Same candidate order the native SimulacraHeroCard uses for its actual artwork. */
export function simulacrumHeroArt(character?: SimulacraDatasetItemRaw | null) {
  if (!character) return null;
  const path = [character.portrait, character.detail_art, character.portrait_thumb, character.detail_art_thumb]
    .find(src => typeof src === "string" && src.toLowerCase().includes("xiangqing"));
  if (path) return path;
  const id = String(character.imitation_id || "").match(/\d+/);
  return id ? "Hotta/Content/Resources/UI/shizhuang/nitai/xiangqing/imitation_" + id[0] + ".webp"
    : character.portrait || character.detail_art || character.card || character.avatar || null;
}

export type ChoiceEpoch = { current: number };

/** Keep the displayed entity while its primary picture warms; the newest intent always wins. */
export function usePreparedChoice<T>(onChange: (value: T) => void, prepare?: (value: T) => Promise<void>, scope = "", epoch?: ChoiceEpoch) {
  const token = useRef(0);
  const scopeRef = useRef(scope);
  scopeRef.current = scope;
  useEffect(() => () => { token.current++; }, []);
  return {
    preload: (value: T) => { if (prepare) void prepare(value).catch(() => undefined); },
    choose: (value: T) => {
      const current = ++token.current;
      const intent = epoch ? ++epoch.current : undefined;
      if (!prepare) { onChange(value); return; }
      void prepare(value).catch(() => undefined).then(() => {
        if (current === token.current && scope === scopeRef.current && (!epoch || intent === epoch.current)) onChange(value);
      });
    },
  };
}
