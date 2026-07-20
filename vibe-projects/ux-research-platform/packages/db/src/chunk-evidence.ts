import type { PrismaClient } from "@prisma/client";

/** Interactive transaction client or full Prisma client (both expose model delegates). */
export type PrismaModelDelegate = Omit<
  PrismaClient,
  "$connect" | "$disconnect" | "$on" | "$transaction" | "$use" | "$extends"
>;

/** Min length for quote↔chunk text match (avoids trivial substring hits). */
const MIN_HIGHLIGHT_MATCH_LEN = 4;

function normalizeEvidenceMatch(s: string): string {
  return s.trim().replace(/\s+/g, " ").toLowerCase();
}

/**
 * When evidence references interview highlights, map those quotes to analysis chunks
 * (same interview) so codebook codes on chunks apply to the observation.
 */
export async function findChunkIdsForHighlights(
  prisma: PrismaModelDelegate,
  projectId: string,
  highlightIds: string[]
): Promise<string[]> {
  if (highlightIds.length === 0) return [];
  const highlights = await prisma.highlight.findMany({
    where: { projectId, id: { in: highlightIds } },
    select: {
      id: true,
      interviewId: true,
      feedbackItemId: true,
      quoteText: true,
      normalizedText: true
    }
  });
  const byInterview = new Map<string, typeof highlights>();
  const byFeedback = new Map<string, typeof highlights>();
  for (const h of highlights) {
    if (h.interviewId) {
      const list = byInterview.get(h.interviewId) ?? [];
      list.push(h);
      byInterview.set(h.interviewId, list);
    } else if (h.feedbackItemId) {
      const list = byFeedback.get(h.feedbackItemId) ?? [];
      list.push(h);
      byFeedback.set(h.feedbackItemId, list);
    }
  }
  const out = new Set<string>();
  for (const [interviewId, list] of byInterview) {
    const chunks = await prisma.analysisChunk.findMany({
      where: { projectId, interviewId },
      select: { id: true, text: true }
    });
    for (const h of list) {
      const needles: string[] = [];
      for (const raw of [h.normalizedText, h.quoteText]) {
        const t = typeof raw === "string" ? raw.trim() : "";
        if (t.length >= MIN_HIGHLIGHT_MATCH_LEN) needles.push(t);
      }
      const dedupNeedles = [...new Set(needles.map(normalizeEvidenceMatch))].filter(
        n => n.length >= MIN_HIGHLIGHT_MATCH_LEN
      );
      let best: { id: string; textLen: number } | null = null;
      for (const nNeedle of dedupNeedles) {
        for (const ch of chunks) {
          const hay = normalizeEvidenceMatch(ch.text);
          const contained =
            hay.includes(nNeedle) ||
            (nNeedle.length >= MIN_HIGHLIGHT_MATCH_LEN && nNeedle.includes(hay));
          if (!contained) continue;
          if (!best || ch.text.length < best.textLen) {
            best = { id: ch.id, textLen: ch.text.length };
          }
        }
        if (best) break;
      }
      if (best) out.add(best.id);
    }
  }
  for (const [feedbackItemId, list] of byFeedback) {
    const chunks = await prisma.analysisChunk.findMany({
      where: { projectId, feedbackItemId },
      select: { id: true, text: true }
    });
    for (const h of list) {
      const needles: string[] = [];
      for (const raw of [h.normalizedText, h.quoteText]) {
        const t = typeof raw === "string" ? raw.trim() : "";
        if (t.length >= MIN_HIGHLIGHT_MATCH_LEN) needles.push(t);
      }
      const dedupNeedles = [...new Set(needles.map(normalizeEvidenceMatch))].filter(
        n => n.length >= MIN_HIGHLIGHT_MATCH_LEN
      );
      let best: { id: string; textLen: number } | null = null;
      for (const nNeedle of dedupNeedles) {
        for (const ch of chunks) {
          const hay = normalizeEvidenceMatch(ch.text);
          const contained =
            hay.includes(nNeedle) ||
            (nNeedle.length >= MIN_HIGHLIGHT_MATCH_LEN && nNeedle.includes(hay));
          if (!contained) continue;
          if (!best || ch.text.length < best.textLen) {
            best = { id: ch.id, textLen: ch.text.length };
          }
        }
        if (best) break;
      }
      if (best) out.add(best.id);
    }
  }
  return [...out];
}
