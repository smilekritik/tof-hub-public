import type { BuildCapture } from "@tof-hub/contracts";
import type { BuildImportResult } from "./import-handoff";
import type { BuildDraft } from "./types";
import { DRAFT_KEY } from "./draft-key";

export const RANKING_BUILD_KEY = "tof-ranking-build-v1";

type RankingBuild = { data: BuildCapture; digest: string; updatedAt: string };

// Keep the latest own equipped set separate from the editable Build and the Optimizer backpack.
export function rememberRankingBuild(result: Partial<BuildImportResult> & { data: BuildCapture }): boolean {
  const { data, source, publication } = result;
  if (data.mmo || data.capture.mode !== "self" || result.serverRefusal || result.outdatedExporter ||
      (publication && publication.status !== "ranked")) return true;
  if (!source?.digest) return false;
  const equipped = { ...data };
  delete equipped.account;
  delete equipped.pwg;
  delete equipped.inventory;
  try {
    const saved: RankingBuild = { data: equipped, digest: source.digest, updatedAt: new Date().toISOString() };
    localStorage.setItem(RANKING_BUILD_KEY, JSON.stringify(saved));
    return true;
  } catch {
    return false;
  }
}

function read<T>(key: string): T | undefined {
  try { return JSON.parse(localStorage.getItem(key) ?? "null") ?? undefined; }
  catch { return undefined; }
}

export function latestBrowserBuild() {
  const draft = read<BuildDraft>(DRAFT_KEY);
  const saved = read<RankingBuild>(RANKING_BUILD_KEY);
  const personal = draft && !draft.demo ? draft : undefined;
  if (saved?.data?.capture?.mode === "self" && !saved.data.mmo && saved.digest &&
      (!personal || Date.parse(saved.updatedAt) >= (Date.parse(personal.updatedAt ?? "") || 0))) {
    return { ranking: saved, revision: JSON.stringify(["ranking", saved.updatedAt, saved.digest]) };
  }
  if (personal) return {
    draft: personal, revision: JSON.stringify([personal.updatedAt, personal.captureSource?.digest]),
  };
}
