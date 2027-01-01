import { carryOverInheritedCustomProperties, loadDomSnapshot, waitForDomSnapshotAssets } from '@/lib/dom-snapshot';
import { downloadPng } from '@/lib/download';
import { serializeSquadState } from './codecs';
import type { SquadMode, SquadState } from './types';
import styles from './comp.module.css';

/**
 * Copies shareable link to clipboard and returns URL string.
 */
export async function copyShareLink(state: SquadState): Promise<string> {
  const code = serializeSquadState(state);
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const pathname = typeof window !== 'undefined' ? window.location.pathname : '/tools/comp';
  const url = `${origin}${pathname}?c=${code}`;

  if (typeof navigator !== 'undefined' && navigator.clipboard) {
    await navigator.clipboard.writeText(url);
  }
  return url;
}

export const PNG_WIDTHS = [3840, 2560, 1920, 1280] as const;

// A PNG's weight depends mostly on the artwork. Count occupied slots rather
// than treating an empty roster as a fully equipped preset.
export function estimatedPngBytes(state: SquadState, width: number) {
  const count = state.players.slice(0, state.mode).reduce((total, p) =>
    total + Number(state.server !== 'mmo' && !!p.trait) + p.relics.filter(r => r.id).length +
    p.weapons.reduce((n, w) => n + Number(!!(w.id || w.id2)) +
      Number(state.server !== 'mmo' && !!(w.matrix?.id || w.matrix?.id2)), 0), 0);
  // Calibrated against the four PNG widths of the Standard and MMO presets.
  const bytesAtMax = 60000 + 32000 * state.mode + (state.server === 'mmo' ? 48000 : 56000) * count;
  return bytesAtMax * (width / PNG_WIDTHS[0]) ** 1.65;
}

/** Capture the same component, including user photos and badges, without changing the live editor. */
export async function exportCompToPng(table: HTMLElement, mode: SquadMode, width: number): Promise<string> {
  const card = table.cloneNode(true) as HTMLElement;
  card.classList.add(styles.snapshot);
  carryOverInheritedCustomProperties(table, card);
  for (const img of card.querySelectorAll('img')) img.loading = 'eager';
  for (const input of card.querySelectorAll<HTMLInputElement>('input.' + styles.playerNameInput)) {
    const name = document.createElement('span');
    name.className = input.className;
    name.textContent = input.value || input.placeholder;
    input.replaceWith(name);
  }
  for (const input of card.querySelectorAll<HTMLInputElement>('input.' + styles.slotCustomInput)) {
    if (!input.value.trim()) continue;
    const slot = input.closest('.' + styles.traitEmpty + ', .' + styles.slotEmpty);
    if (slot) slot.textContent = input.value;
  }
  const stage = document.createElement('div');
  stage.inert = true;
  stage.style.cssText = 'position:fixed;top:0;left:-10000px;pointer-events:none';
  stage.appendChild(card);
  document.body.appendChild(stage);
  try {
    const [library] = await Promise.all([loadDomSnapshot(), waitForDomSnapshotAssets(card, {freezeAnimations: true})]);
    const box = card.getBoundingClientRect();
    const png = await library.toPng(card, {
      width: box.width, height: box.height, pixelRatio: 1,
      canvasWidth: width, canvasHeight: Math.round(width * box.height / box.width),
    });
    const filename = 'squad-comp-' + mode + 'p.png';
    downloadPng(png, filename);
    return filename;
  } finally {
    stage.remove();
  }
}
