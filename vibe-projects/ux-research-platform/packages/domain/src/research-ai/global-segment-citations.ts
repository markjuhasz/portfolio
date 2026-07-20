import type { ChatAnswerSegment } from "./chat-segments";
import type { GroundingSource } from "./source-payload";

const SUPPORTING_TYPES = new Set<ChatAnswerSegment["type"]>([
  "text",
  "quote",
  "bullets"
]);

export function groundingSourceStableKey(g: GroundingSource): string {
  return `${g.sourceType}:${g.sourceId}`;
}

/**
 * Unique grounding sources in first-seen order across segments (top to bottom, left to right per segment).
 */
export function buildGlobalSourceOrder(
  segments: ChatAnswerSegment[]
): GroundingSource[] {
  const out: GroundingSource[] = [];
  const seen = new Set<string>();
  for (const seg of segments) {
    for (const src of seg.sources ?? []) {
      const k = groundingSourceStableKey(src);
      if (!seen.has(k)) {
        seen.add(k);
        out.push(src);
      }
    }
  }
  return out;
}

/**
 * True when every `[n]` in each supporting segment is in 1..len(segment.sources).
 * Used to detect legacy per-segment numbering so the client can remap once.
 */
export function segmentsUsePerSegmentLocalCitationNumbers(
  segments: ChatAnswerSegment[]
): boolean {
  for (const seg of segments) {
    if (!SUPPORTING_TYPES.has(seg.type)) continue;
    const content = seg.content ?? "";
    const cap = seg.sources?.length ?? 0;
    if (cap === 0) {
      if (/\[\d+\]/.test(content)) return false;
      continue;
    }
    const re = /\[(\d+)\]/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(content)) !== null) {
      const num = Number.parseInt(m[1]!, 10);
      if (!Number.isFinite(num) || num < 1 || num > cap) return false;
    }
  }
  return true;
}

function ensureLocalNumericCitations(content: string, sourceCount: number): string {
  if (sourceCount === 0) return content;
  if (/\[\d+\]/.test(content)) return content;
  const markers = Array.from({ length: sourceCount }, (_, i) => `[${i + 1}]`).join("");
  const t = content.trimEnd();
  if (!t) return markers;
  const needsSpace = !/\s$/.test(t);
  return `${t}${needsSpace ? " " : ""}${markers}`;
}

function stripNumericCitations(content: string): string {
  return content
    .replace(/\[\d+\]/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Collapse stray spaces left after stripping invalid `[n]` (e.g. before `.`). */
function collapseSpacesBeforeClosingPunctuation(content: string): string {
  return content.replace(/ +([.,;:!?])/g, "$1");
}

/**
 * Rewrite `[n]` in segment content:
 * - If `1 <= n <= len(sources)`, treat as **local** index → global number for that source key.
 * - Else if `1 <= n <= G` (global max), treat as **already global** → keep.
 * - Otherwise strip (invalid).
 */
function rewriteSegmentCitationMarkers(
  content: string,
  sources: GroundingSource[],
  keyToGlobal: Map<string, number>,
  globalMax: number
): string {
  const keys = sources.map(s => groundingSourceStableKey(s));
  const k = sources.length;
  const out = content.replace(/\[(\d+)\]/g, (_, d: string) => {
    const num = Number.parseInt(d, 10);
    if (!Number.isFinite(num) || num < 1) return "";
    if (k > 0 && num <= k) {
      const key = keys[num - 1];
      if (!key) return "";
      const g = keyToGlobal.get(key);
      return g != null ? `[${g}]` : "";
    }
    if (globalMax > 0 && num <= globalMax) return `[${num}]`;
    return "";
  });
  return collapseSpacesBeforeClosingPunctuation(out);
}

/** When a segment has sources but no numeric markers remain, append each source’s global index. */
function appendGlobalMarkersIfNone(
  content: string,
  sources: GroundingSource[],
  keyToGlobal: Map<string, number>
): string {
  if (sources.length === 0) return content;
  if (/\[\d+\]/.test(content)) return content;
  const parts: string[] = [];
  for (const s of sources) {
    const g = keyToGlobal.get(groundingSourceStableKey(s));
    if (g != null) parts.push(`[${g}]`);
  }
  if (parts.length === 0) return content;
  const markers = parts.join("");
  const t = content.trimEnd();
  if (!t) return markers;
  const needsSpace = !/\s$/.test(t);
  return `${t}${needsSpace ? " " : ""}${markers}`;
}

/**
 * Normalize citation markers to a single global 1..G scheme (one number per distinct source key).
 *
 * Policy per supporting segment with `sources.length > 0`:
 * 1. If the segment has no `[digits]` markers yet, append local `[1]..[k]` (same as legacy) then rewrite.
 * 2. Rewrite every `[n]`: local index when `n <= k`, else keep if `n <= G`, else remove and tighten spaces before punctuation.
 * 3. If still no markers, append one `[g]` per attached source in order (global indices).
 */
export function finalizeChatSegmentsForGlobalCitations(
  segments: ChatAnswerSegment[]
): ChatAnswerSegment[] {
  const keyToGlobal1Based = new Map<string, number>();
  for (const seg of segments) {
    for (const src of seg.sources ?? []) {
      const k = groundingSourceStableKey(src);
      if (!keyToGlobal1Based.has(k)) {
        keyToGlobal1Based.set(k, keyToGlobal1Based.size + 1);
      }
    }
  }
  const G = keyToGlobal1Based.size;

  return segments.map(seg => {
    if (!SUPPORTING_TYPES.has(seg.type)) return seg;
    const sources = seg.sources ?? [];
    const n = sources.length;
    if (n === 0) {
      return { ...seg, content: stripNumericCitations(seg.content) };
    }
    let content = seg.content;
    if (!/\[\d+\]/.test(content)) {
      content = ensureLocalNumericCitations(content, n);
    }
    content = rewriteSegmentCitationMarkers(
      content,
      sources,
      keyToGlobal1Based,
      G
    );
    content = appendGlobalMarkersIfNone(content, sources, keyToGlobal1Based);
    return { ...seg, content };
  });
}
