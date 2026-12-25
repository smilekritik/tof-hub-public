import type { Rarity } from '../common/rarities';
import type { LocalizedText } from '../common/localization';

export type MatrixSlot = 'emotion' | 'mind' | 'faith' | 'memory';

/** Preserve the native ordered set-effect contract for older payloads with repeated counts. */
export function orderedMatrixEffectPieceCount(effect: { piece_count?: number; count?: number }, index: number): number {
  return index === 0 ? 2 : effect.piece_count === 2 ? 4 : effect.piece_count || effect.count || 4;
}

export interface MatrixPiece {
  slot: MatrixSlot | string;
  id: string;
  name: LocalizedText;
  icon: string;
  stats?: Array<{ name: string; value: number }>;
}

export interface MatrixEffectStar {
  star: number;
  text: LocalizedText;
  html?: LocalizedText;
  csScore?: number;
  buffId?: string;
  isGlobal?: boolean;
}

export interface MatrixEffect {
  pieceCount: number; // 2, 3, 4
  name: LocalizedText;
  description: LocalizedText;
  buffId: string | null;
  stars: MatrixEffectStar[];
}

export interface MatrixCarrier {
  id: string;
  name: LocalizedText;
  weaponName?: LocalizedText;
  element?: string;
  role?: string;
}

export interface MatrixSuitCore {
  /**
   * Stable engine matrix suit identifier (e.g. Suit_SSR70)
   */
  stableId: string;
  /**
   * URL-safe slug (e.g. child-of-lockhart)
   */
  slug: string;
  name: LocalizedText;
  quality: Rarity;
  icon: string;
  suitPortrait: string;
  remouldIcon: string | null;
}

export interface MatrixSuitDetail extends MatrixSuitCore {
  pieces: MatrixPiece[];
  effects: MatrixEffect[];
  carriers: MatrixCarrier[];
  isOpened?: boolean;
  playableCarrier?: boolean;
  hasCarrier?: boolean;
}
