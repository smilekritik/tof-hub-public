/**
 * Formats rich text descriptions from game data for display.
 * Reproduces formatRichText from legacy simulacra-core.js.
 */

import type { SimulacraKeywordMatcher } from "./keyword-links";

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function decodeHtmlEntities(value: string): string {
  let decoded = value;

  for (let pass = 0; pass < 3; pass += 1) {
    const next = decoded.replace(
      /&#x([0-9a-f]+);|&#(\d+);|&(amp|lt|gt|quot|apos);/gi,
      (match, hex, decimal, named) => {
        if (named) {
          const entities: Record<string, string> = {
            amp: "&",
            apos: "'",
            gt: ">",
            lt: "<",
            quot: '"',
          };
          return entities[String(named).toLowerCase()] || match;
        }

        const codePoint = Number.parseInt(hex || decimal, hex ? 16 : 10);
        const isUnicodeScalar =
          Number.isFinite(codePoint) &&
          codePoint >= 0 &&
          codePoint <= 0x10ffff &&
          (codePoint < 0xd800 || codePoint > 0xdfff);
        return isUnicodeScalar ? String.fromCodePoint(codePoint) : match;
      },
    );

    if (next === decoded) break;
    decoded = next;
  }

  return decoded;
}

export function normalizeSkillFormulaSpacing(text: string): string {
  if (!text) return "";
  return decodeHtmlEntities(text)
    .replace(/(\d+(?:\.\d+)?%?)\s*\+\s*(\d+(?:\.\d+)?)/g, "$1 + $2")
    .replace(/(\b(?:plus|плюс)\b)/gi, "+")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function applyKeywordMatcher(
  html: string,
  keywordMatcher: SimulacraKeywordMatcher | null | undefined,
): string {
  if (!html || !keywordMatcher) return html;

  const tokens = html.split(/(<[^>]+>)/g);
  let inAnchor = false;
  let inKeywordSpan = false;

  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (token.startsWith("<")) {
      if (/^<a\b/i.test(token)) inAnchor = true;
      else if (/^<\/a>/i.test(token)) inAnchor = false;
      else if (/^<span\b[^>]*class="[^"]*sim-keyword-hl/i.test(token)) {
        inKeywordSpan = true;
      } else if (/^<\/span>/i.test(token) && inKeywordSpan) {
        inKeywordSpan = false;
      }
      continue;
    }

    if (inAnchor) continue;
    tokens[index] = token.replace(keywordMatcher.regex, (matched) => {
      const replacement = keywordMatcher.replace(matched);
      if (inKeywordSpan && replacement.startsWith("<span")) return matched;
      return replacement;
    });
  }

  return tokens
    .join("")
    .replace(
      /<span\b[^>]*class="[^"]*sim-keyword-hl[^"]*"[^>]*>(<a class="sim-keyword-link"[^>]*>[\s\S]*?<\/a>)<\/span>/g,
      "$1",
    );
}

export function formatRichText(
  text: string | null | undefined,
  keywordMatcher?: SimulacraKeywordMatcher | null,
): string {
  if (!text) return "";

  const normalized = decodeHtmlEntities(String(text));
  const spaced = normalizeSkillFormulaSpacing(normalized);
  const sanitized = spaced.replace(/\{[0-9]+\}/g, "—");

  const tagged = /<(shuzhi|blue|red|orange|purple|green)>([^<]*?)<\/(?:\1)?>/gi;
  const plain = (value: string) => escapeHtml(value).replace(
    /(\b\d+(?:[.,]\d+)?%?(?:\/\d+(?:[.,]\d+)?%*)*(?:s(?![a-zA-Z])|\u0441(?![\u0430-\u044f\u0410-\u042f]))?)/gi,
    '<span class="sim-num-hl">$1</span>',
  );
  let result = "";
  let offset = 0;
  for (const match of sanitized.matchAll(tagged)) {
    result += plain(sanitized.slice(offset, match.index));
    const tag = match[1].toLowerCase();
    if (tag === "shuzhi") {
      const value = match[2].trim();
      const prefix = /^\+\s*/.test(value) ? "+ " : "";
      const content = value.replace(/^\+\s*/, "");
      const numeric = /^[\s\d+\-.,/%{}()s\u0441\u0435\u043ax×]+$/i.test(content) && /\d/.test(content);
      result += prefix + '<span class="' + (numeric ? "sim-num-hl" : "sim-keyword-hl") + '">' + escapeHtml(content) + "</span>";
    } else {
      result += '<span data-game-color="' + tag + '">' + escapeHtml(match[2]) + "</span>";
    }
    offset = match.index! + match[0].length;
  }
  result += plain(sanitized.slice(offset));
  return applyKeywordMatcher(result, keywordMatcher);
}

/**
 * Formats the matrix-specific markup emitted by the legacy exporter.
 * Matrix values are kept as slash-separated tiers so the selected star is
 * blue while the other tiers remain visible but subdued.
 */
export function formatMatrixEffectHtml(
  text: string | null | undefined,
  starIdx: number | null = 3,
  keywordMatcher?: SimulacraKeywordMatcher | null,
): string {
  if (!text) return "—";

  const source = String(text)
    .replace(/\{[0-9]+\}%?/g, "—")
    .replace(/\{[^{}]*\}/g, "—")
    .trim();
  if (!source) return "—";

  const renderRange = (range: string) => {
    const parts = range.split("/").map((part) => part.trim());
    const rendered = parts
      .map((part, index) => {
        const isActive =
          starIdx === null ||
          index === starIdx ||
          (starIdx >= parts.length && index === parts.length - 1);
        const className = isActive
          ? "sim-num-hl sim-matrix-num sim-matrix-num--lit"
          : "sim-num-hl sim-matrix-num sim-matrix-num--dim";
        return `<span class="${className}">${escapeHtml(part)}</span>`;
      })
      .join('<span class="sim-matrix-num--dim sim-matrix-num--slash">/</span>');
    const safeRange = escapeHtml(parts.join("/"));
    return `<span class="sim-matrix-tier-range" data-range="${safeRange}" title="${safeRange}">${rendered}</span>`;
  };

  const number = (value: string) => value.includes("/")
    ? renderRange(value)
    : '<span class="sim-num-hl sim-matrix-num sim-matrix-num--lit">' + escapeHtml(value) + "</span>";
  // Older exports put each rank in a separate span. Preserve the selected star.
  const normalized = source.replace(
    /(?:<span class="mx-num">([^<]+)<\/span>\s*\/\s*)+<span class="mx-num">([^<]+)<\/span>/g,
    (range) => '<span class="mx-num">' +
      Array.from(range.matchAll(/<span class="mx-num">([^<]+)<\/span>/g), m => m[1]).join("/") +
      "</span>",
  );
  const tokens = /<span class="mx-(num|kw|red|blue|orange|green|purple)">([^<]*)<\/span>/g;
  const plain = (value: string) => escapeHtml(decodeHtmlEntities(value));
  let output = "";
  let offset = 0;
  for (const token of normalized.matchAll(tokens)) {
    output += plain(normalized.slice(offset, token.index));
    const [, kind, content] = token;
    if (kind === "num") output += number(decodeHtmlEntities(content));
    else if (kind === "kw") output += '<span class="sim-keyword-hl sim-matrix-keyword">' + plain(content) + "</span>";
    else output += '<span data-game-color="' + kind + '">' + plain(content) + "</span>";
    offset = token.index! + token[0].length;
  }
  if (!offset) {
    output = plain(source).replace(/(?<![a-zA-Z0-9_\-/])\d+(?:[.,]\d+)?%?(?:\/\d+(?:[.,]\d+)?%?)*(?![a-zA-Z0-9_\-/])/g, number);
  } else {
    output += plain(normalized.slice(offset));
  }
  return applyKeywordMatcher(output, keywordMatcher);
}
