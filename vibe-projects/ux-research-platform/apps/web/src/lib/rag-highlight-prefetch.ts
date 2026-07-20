import { prisma } from "@web/lib/prisma";
import {
  searchSimilarEmbeddings,
  RESEARCH_EMBEDDING_DIMENSION
} from "@db/rag";
import { isOpenVikingEnabled, narrowHighlightsWithOpenViking } from "@web/lib/openviking-web";
import { embedTextsForRag, isRagEmbeddingConfigured } from "@ai/embeddings-rag";

function normalizeVec(vec: number[]): number[] {
  if (vec.length === RESEARCH_EMBEDDING_DIMENSION) return vec;
  if (vec.length > RESEARCH_EMBEDDING_DIMENSION) {
    return vec.slice(0, RESEARCH_EMBEDDING_DIMENSION);
  }
  const p = [...vec];
  while (p.length < RESEARCH_EMBEDDING_DIMENSION) p.push(0);
  return p;
}

async function embedQueryForPrefetch(text: string): Promise<number[] | null> {
  if (!isRagEmbeddingConfigured()) return null;
  try {
    const rows = await embedTextsForRag([text.slice(0, 8000)]);
    const v = rows[0];
    if (!v?.length) return null;
    return normalizeVec(v);
  } catch (e) {
    console.warn("[rag] embeddings failed:", e);
    return null;
  }
}

/**
 * Prefer top-k highlights by vector similarity to the query; fall back to all project highlights.
 */
export async function loadHighlightsForEvidenceLinking(
  projectId: string,
  queryText: string
): Promise<{ id: string; quoteText: string }[]> {
  const all = await prisma.highlight.findMany({
    where: { projectId },
    orderBy: { createdAt: "desc" },
    select: { id: true, quoteText: true }
  });

  if (all.length === 0) return all;

  try {
    const qv = await embedQueryForPrefetch(queryText);
    if (!qv) return all;
    const rows = await searchSimilarEmbeddings(prisma, {
      projectId,
      queryVector: qv,
      limit: 40,
      sourceTypes: ["highlight"]
    });
    const ids = new Set(rows.map(r => r.sourceId));
    const filtered = all.filter(h => ids.has(h.id));
    if (filtered.length > 0) {
      const allowed = new Set(all.map(h => h.id));
      if (isOpenVikingEnabled()) {
        const narrowed = await narrowHighlightsWithOpenViking(
          projectId,
          queryText,
          filtered,
          allowed
        );
        if (narrowed && narrowed.length > 0) return narrowed;
      }
      return filtered;
    }
  } catch (e) {
    console.warn("[rag] highlight prefetch failed:", e);
  }

  if (isOpenVikingEnabled() && all.length > 0) {
    const allowed = new Set(all.map(h => h.id));
    const narrowed = await narrowHighlightsWithOpenViking(
      projectId,
      queryText,
      all.slice(0, 200),
      allowed
    );
    if (narrowed && narrowed.length > 0) return narrowed;
  }

  return all;
}
