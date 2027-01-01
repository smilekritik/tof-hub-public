import { MultiplierShareSchema } from "@tof-hub/contracts";
import { base64UrlToBytes, TinyZlib } from "../comp/codecs";
import type { SavedBoard } from "./saved-squad";

// Fragments stay in the browser. Version the payload independently of Comp.
export const calculationPrefix = "#calc=1.";
const maxEncoded = 32_768;
const maxDecoded = 192 * 1024;

export function calculationHash(board: SavedBoard) {
  const clean = MultiplierShareSchema.parse(board);
  const bytes = new TextEncoder().encode(JSON.stringify(clean));
  if (bytes.length > maxDecoded) throw new RangeError("Calculation too large");
  const compressed = TinyZlib.rawDeflate(bytes);
  if (compressed.length > maxEncoded * 3 / 4) throw new RangeError("Calculation too large");
  const code = btoa(String.fromCharCode(...compressed)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
  return calculationPrefix + code;
}

export function readCalculation(hash: string): SavedBoard | undefined {
  if (!hash.startsWith(calculationPrefix) || hash.length > calculationPrefix.length + maxEncoded) return;
  try {
    const bytes = TinyZlib.rawInflate(base64UrlToBytes(hash.slice(calculationPrefix.length)), maxDecoded);
    const data = MultiplierShareSchema.parse(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)));
    const { players, target } = data.squad;
    const ids = new Set(players.map(p => p.id));
    if (ids.size !== players.length || !ids.has(target)) return;
    return data;
  } catch {
    return;
  }
}
