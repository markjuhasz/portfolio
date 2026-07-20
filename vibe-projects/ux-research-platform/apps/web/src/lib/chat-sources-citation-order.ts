import type { ChatAnswerSegment } from "@domain/research-ai/chat-segments";
import {
  buildGlobalSourceOrder,
  groundingSourceStableKey
} from "@domain/research-ai/global-segment-citations";
import { chatSourceStableKey } from "@web/lib/chat-source-stable-key";

type Row = { uri: string; fetchUri?: string };

type ScoredRow = Row & { score?: number | null };

/**
 * Stable total order for evidence rows: stronger scores first, then `uri`, then `fetchUri`.
 * Rows without a finite score sort after scored rows (same as score = -Infinity).
 */
export function compareChatEvidenceSourcesStable<T extends ScoredRow>(a: T, b: T): number {
  const na =
    typeof a.score === "number" && Number.isFinite(a.score) ? a.score : Number.NEGATIVE_INFINITY;
  const nb =
    typeof b.score === "number" && Number.isFinite(b.score) ? b.score : Number.NEGATIVE_INFINITY;
  if (na !== nb) return nb - na;
  const uc = a.uri.localeCompare(b.uri);
  if (uc !== 0) return uc;
  return (a.fetchUri ?? "").localeCompare(b.fetchUri ?? "");
}

/**
 * Returns only sources that appear on segments (global [1]..[G] order).
 * Omits retrieval/bundle rows the model did not attach to any segment so the drawer matches the answer.
 */
export function orderChatSourcesForSegmentCitations<T extends Row>(
  segments: ChatAnswerSegment[],
  merged: T[]
): T[] {
  const globalG = buildGlobalSourceOrder(segments);
  if (globalG.length === 0) return [];

  const firstByKey = new Map<string, T>();
  for (const row of merged) {
    const key = chatSourceStableKey(row.uri, row.fetchUri);
    if (!firstByKey.has(key)) firstByKey.set(key, row);
  }

  const front: T[] = [];
  for (const g of globalG) {
    const gKey = groundingSourceStableKey(g);
    const row =
      firstByKey.get(gKey) ??
      (g.sourceType === "chunk" ? firstByKey.get(`chunk:${g.sourceId}`) : undefined);
    if (row) {
      const rk = chatSourceStableKey(row.uri, row.fetchUri);
      const last = front[front.length - 1];
      const lastKey = last ? chatSourceStableKey(last.uri, last.fetchUri) : null;
      if (lastKey !== rk) front.push(row);
    }
  }
  return front;
}

/**
 * Deterministic merge for API `sources`: segment citation order first (when the model attached refs),
 * then every other pool row exactly once, sorted by {@link compareChatEvidenceSourcesStable}.
 * Avoids “forgotten” retrieval rows when the drawer should still list uncited evidence.
 */
export function mergeChatSourcesForCitationResponse<T extends ScoredRow>(
  segments: ChatAnswerSegment[],
  pool: T[]
): T[] {
  const segmentOrdered = orderChatSourcesForSegmentCitations(segments, pool);
  const used = new Set<string>();
  for (const r of segmentOrdered) {
    used.add(chatSourceStableKey(r.uri, r.fetchUri));
  }
  const remainder: T[] = [];
  for (const r of pool) {
    const k = chatSourceStableKey(r.uri, r.fetchUri);
    if (used.has(k)) continue;
    remainder.push(r);
  }
  remainder.sort(compareChatEvidenceSourcesStable);
  return [...segmentOrdered, ...remainder];
}
