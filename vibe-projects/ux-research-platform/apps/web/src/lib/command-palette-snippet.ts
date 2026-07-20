/** Normalized single-line text for palette matching snippets. */
export function normalizePaletteText(s: string): string {
  return s.trim().replace(/\s+/g, " ");
}

function wordStart(text: string, index: number): number {
  let s = Math.max(0, Math.min(index, text.length));
  while (s > 0 && text[s - 1] !== " ") {
    s--;
  }
  return s;
}

/**
 * From the start of a word, step back `wordCount` word boundaries (spaces),
 * then return the start index of that word.
 */
function moveBackWords(text: string, fromWordStart: number, wordCount: number): number {
  if (fromWordStart <= 0 || wordCount <= 0) {
    return 0;
  }
  let i = fromWordStart;
  let words = 0;
  while (i > 0 && words < wordCount) {
    i--;
    if (text[i] === " ") {
      words++;
      while (i > 0 && text[i - 1] === " ") {
        i--;
      }
    }
  }
  return wordStart(text, i);
}

function findEarliestTokenMatch(
  textLower: string,
  tokens: string[]
): { start: number; len: number } | null {
  let best: { start: number; len: number } | null = null;
  for (const t of tokens) {
    if (!t) {
      continue;
    }
    const i = textLower.indexOf(t);
    if (i < 0) {
      continue;
    }
    if (!best || i < best.start || (i === best.start && t.length > best.len)) {
      best = { start: i, len: t.length };
    }
  }
  return best;
}

const ELL = "…";

function plainTruncate(text: string, maxLen: number): string {
  if (text.length <= maxLen) {
    return text;
  }
  return text.slice(0, Math.max(0, maxLen - ELL.length)) + ELL;
}

type TextWindow = { absStart: number; absEnd: number; str: string };

function excerptWindow(text: string, start: number, maxLen: number): TextWindow {
  const lead = start > 0;
  const b0 = maxLen - (lead ? ELL.length : 0);
  if (b0 < 1) {
    const s = plainTruncate(text, maxLen);
    return { absStart: 0, absEnd: Math.min(text.length, maxLen), str: s };
  }
  if (text.length - start <= b0) {
    return {
      absStart: start,
      absEnd: text.length,
      str: (lead ? ELL : "") + text.slice(start)
    };
  }
  const innerLen = b0 - ELL.length;
  if (innerLen < 1) {
    const end = Math.min(text.length, start + b0);
    return {
      absStart: start,
      absEnd: end,
      str:
        (lead ? ELL : "") +
        text.slice(start, end) +
        (end < text.length ? ELL : "")
    };
  }
  const absEnd = Math.min(text.length, start + innerLen);
  return {
    absStart: start,
    absEnd,
    str: (lead ? ELL : "") + text.slice(start, absEnd) + ELL
  };
}

function matchInWindow(ms: number, me: number, w: TextWindow): boolean {
  return ms >= w.absStart && me <= w.absEnd;
}

/**
 * Single-line excerpt of `raw` up to `maxLen` characters (including ellipsis),
 * keeping the earliest query token match visible when possible, with ~3 words
 * of context before the matched word.
 */
export function buildKeywordSnippet(
  raw: string,
  tokens: string[],
  maxLen: number
): string {
  const text = normalizePaletteText(raw);
  if (!text) {
    return "";
  }
  if (maxLen < 4) {
    return plainTruncate(text, maxLen);
  }
  if (tokens.length === 0) {
    return plainTruncate(text, maxLen);
  }
  const lower = text.toLowerCase();
  const match = findEarliestTokenMatch(lower, tokens);
  if (!match) {
    return plainTruncate(text, maxLen);
  }
  const ms = match.start;
  const me = ms + match.len;
  const mws = wordStart(text, ms);
  const idealStart = moveBackWords(text, mws, 3);

  let w = excerptWindow(text, idealStart, maxLen);
  if (matchInWindow(ms, me, w)) {
    return w.str;
  }

  const lead = idealStart > 0 ? ELL.length : 0;
  const tail = text.length > idealStart + (maxLen - lead) ? ELL.length : 0;
  const innerMax = maxLen - lead - tail;
  const shifted =
    innerMax >= me - ms
      ? wordStart(text, Math.max(0, me - innerMax))
      : Math.max(0, ms);

  w = excerptWindow(text, shifted, maxLen);
  if (matchInWindow(ms, me, w)) {
    return w.str;
  }

  const innerBudget = maxLen - ELL.length - (shifted > 0 ? ELL.length : 0);
  if (innerBudget >= 1) {
    const s = Math.max(0, Math.min(ms, text.length - innerBudget));
    w = excerptWindow(text, s, maxLen);
    if (matchInWindow(ms, me, w)) {
      return w.str;
    }
  }

  return plainTruncate(text, maxLen);
}

/**
 * Preview pane: show as much of `raw` as fits in `maxLen` (including ellipsis
 * characters), while keeping the earliest token match visible. No multi-word
 * lead-in buffer — only minimal shifting so the match is not clipped.
 */
export function buildKeywordPreviewExcerpt(
  raw: string,
  tokens: string[],
  maxLen: number
): string {
  const text = normalizePaletteText(raw);
  if (!text) {
    return "";
  }
  if (maxLen < 4) {
    return plainTruncate(text, maxLen);
  }
  if (tokens.length === 0) {
    return text.length <= maxLen ? text : plainTruncate(text, maxLen);
  }
  const lower = text.toLowerCase();
  const match = findEarliestTokenMatch(lower, tokens);
  if (!match) {
    return text.length <= maxLen ? text : plainTruncate(text, maxLen);
  }
  const ms = match.start;
  const me = match.start + match.len;

  if (text.length <= maxLen) {
    return text;
  }

  const matchLen = me - ms;
  if (matchLen > maxLen - 2) {
    return plainTruncate(text, maxLen);
  }

  for (let i = Math.min(text.length, maxLen); i >= matchLen; i--) {
    const minStart = Math.max(0, me - i);
    const maxStart = Math.min(ms, text.length - i);
    if (minStart > maxStart) {
      continue;
    }
    const start = minStart;
    const end = start + i;
    const lead = start > 0;
    const trail = end < text.length;
    const cost = i + (lead ? ELL.length : 0) + (trail ? ELL.length : 0);
    if (cost > maxLen) {
      continue;
    }
    if (ms < start || me > end) {
      continue;
    }
    return (
      (lead ? ELL : "") + text.slice(start, end) + (trail ? ELL : "")
    );
  }

  return plainTruncate(text, maxLen);
}
