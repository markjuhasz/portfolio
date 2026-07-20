import type { PrismaClient } from "@prisma/client";
import {
  RESEARCH_EMBEDDING_DIMENSION,
  searchSimilarEmbeddings,
  type SimilarEmbeddingRow
} from "@db/rag";
import { embedTextsForRag, isRagEmbeddingConfigured, normalizeEmbeddingForRag } from "@ai/embeddings-rag";
import type { GroundingSource } from "@domain/research-ai/source-payload";
import {
  embeddingRowToGroundingSource,
  formatChunkGroundingSource,
  loadChunkWithMeta
} from "@web/server/research-ai/source-formatters";
import { getSpaceIdForProject, loadChunkCodes } from "@web/server/research-ai/provenance";

export type SearchChunksInput = {
  projectId: string;
  query: string;
  limit?: number;
  interviewId?: string;
  participantId?: string;
  transcriptId?: string;
  codeIds?: string[];
};

export type SearchChunksEntityRow = {
  chunkId: string | null;
  embeddingId?: string;
  sourceType: string;
  sourceId: string;
  score?: number;
  text: string;
};

export async function searchChunks(
  prisma: PrismaClient,
  input: SearchChunksInput
): Promise<{
  entity: SearchChunksEntityRow[];
  linkedSources: GroundingSource[];
  warnings: string[];
}> {
  const warnings: string[] = [];
  const limit = Math.min(50, Math.max(1, input.limit ?? 20));
  const spaceId = await getSpaceIdForProject(prisma, input.projectId);
  if (!spaceId) {
    return { entity: [], linkedSources: [], warnings: ["project_not_found"] };
  }

  const q = input.query.trim();
  const linkedSources: GroundingSource[] = [];
  const entity: SearchChunksEntityRow[] = [];
  const seenChunk = new Set<string>();

  /** Keyword search on AnalysisChunk.text */
  const kwChunks =
    q.length > 1
      ? await prisma.analysisChunk.findMany({
          where: {
            projectId: input.projectId,
            ...(input.interviewId ? { interviewId: input.interviewId } : {}),
            ...(input.participantId ? { participantId: input.participantId } : {}),
            ...(input.transcriptId
              ? {
                  transcriptSegment: {
                    transcriptId: input.transcriptId
                  }
                }
              : {}),
            ...(input.codeIds && input.codeIds.length > 0
              ? {
                  assignments: {
                    some: { codeId: { in: input.codeIds } }
                  }
                }
              : {}),
            text: { contains: q, mode: "insensitive" as const }
          },
          take: limit,
          orderBy: { createdAt: "desc" },
          include: {
            interview: { select: { id: true, title: true } },
            transcriptSegment: {
              select: { id: true, transcript: { select: { id: true } } }
            },
            assignments: { include: { code: true } }
          }
        })
      : [];

  for (const ch of kwChunks) {
    if (seenChunk.has(ch.id)) continue;
    seenChunk.add(ch.id);
    const codes = ch.assignments?.map(a => a.code) ?? [];
    const obs = await prisma.observationAnalysisChunk.findMany({
      where: { chunkId: ch.id },
      select: { observationId: true }
    });
    linkedSources.push(
      formatChunkGroundingSource({
        projectId: input.projectId,
        spaceId,
        chunk: ch,
        codeIds: codes.map(c => c.id),
        linkedObservationIds: obs.map(o => o.observationId)
      })
    );
    entity.push({
      chunkId: ch.id,
      sourceType: "analysis_chunk",
      sourceId: ch.id,
      text: ch.text
    });
  }

  if (isRagEmbeddingConfigured() && q.length > 0) {
    try {
      const [qvRaw] = await embedTextsForRag([q.slice(0, 8000)]);
      const qv = normalizeEmbeddingForRag(qvRaw ?? []);
      if (qv.length === RESEARCH_EMBEDDING_DIMENSION) {
        const hits = await searchSimilarEmbeddings(prisma, {
          projectId: input.projectId,
          queryVector: qv,
          limit: Math.max(limit, 14)
        });
        for (const row of hits) {
          const src = await embeddingRowToGroundingSource(prisma, {
            projectId: input.projectId,
            spaceId,
            row
          });
          linkedSources.push(src);
          const cid = src.metadata.chunkId ?? null;
          if (cid && !seenChunk.has(cid)) {
            seenChunk.add(cid);
          }
          entity.push({
            chunkId: cid,
            embeddingId: row.id,
            sourceType: row.sourceType,
            sourceId: row.sourceId,
            score: typeof row.distance === "number" ? 1 - row.distance : undefined,
            text: row.content
          });
        }
      } else {
        warnings.push("embedding_dimension_mismatch");
      }
    } catch {
      warnings.push("semantic_search_failed");
    }
  } else if (entity.length === 0) {
    warnings.push("rag_embeddings_not_configured_no_keyword_hits");
  }

  /* Dedupe linkedSources by sourceType+sourceId */
  const dedup = new Map<string, GroundingSource>();
  for (const s of linkedSources) {
    const k = `${s.sourceType}:${s.sourceId}`;
    if (!dedup.has(k)) dedup.set(k, s);
  }

  return {
    entity: entity.slice(0, limit),
    linkedSources: [...dedup.values()],
    warnings
  };
}

/** Recent chunks when retrieval yields nothing (widens bundle for registry-backed chat). */
export async function listRecentChunksForProjectGrounding(
  prisma: PrismaClient,
  args: { projectId: string; limit?: number }
): Promise<{ linkedSources: GroundingSource[]; warnings: string[] }> {
  const limit = Math.min(24, Math.max(1, args.limit ?? 12));
  const spaceId = await getSpaceIdForProject(prisma, args.projectId);
  if (!spaceId) {
    return { linkedSources: [], warnings: ["project_not_found"] };
  }

  const rows = await prisma.analysisChunk.findMany({
    where: { projectId: args.projectId },
    take: limit,
    orderBy: { createdAt: "desc" },
    include: {
      interview: { select: { id: true, title: true } },
      transcriptSegment: {
        select: { id: true, transcript: { select: { id: true } } }
      },
      assignments: { include: { code: true } }
    }
  });

  const linkedSources: GroundingSource[] = [];
  for (const ch of rows) {
    const codes = ch.assignments.map(a => a.code);
    const obs = await prisma.observationAnalysisChunk.findMany({
      where: { chunkId: ch.id },
      select: { observationId: true }
    });
    linkedSources.push(
      formatChunkGroundingSource({
        projectId: args.projectId,
        spaceId,
        chunk: ch,
        codeIds: codes.map(c => c.id),
        linkedObservationIds: obs.map(o => o.observationId)
      })
    );
  }

  return {
    linkedSources,
    warnings: linkedSources.length === 0 ? ["no_chunks_in_project"] : []
  };
}

export async function getChunkById(
  prisma: PrismaClient,
  projectId: string,
  chunkId: string
): Promise<{
  entity: Record<string, unknown> | null;
  linkedSources: GroundingSource[];
  warnings: string[];
}> {
  const spaceId = await getSpaceIdForProject(prisma, projectId);
  if (!spaceId)
    return { entity: null, linkedSources: [], warnings: ["project_not_found"] };

  const ch = await loadChunkWithMeta(prisma, projectId, chunkId);
  if (!ch)
    return { entity: null, linkedSources: [], warnings: ["chunk_not_found"] };

  const codes = await loadChunkCodes(prisma, chunkId);
  const obs = await prisma.observationAnalysisChunk.findMany({
    where: { chunkId },
    select: { observationId: true }
  });

  const gs = formatChunkGroundingSource({
    projectId,
    spaceId,
    chunk: ch,
    codeIds: codes.map(c => c.id),
    linkedObservationIds: obs.map(o => o.observationId)
  });

  return {
    entity: {
      id: ch.id,
      text: ch.text,
      interviewId: ch.interviewId,
      participantId: ch.participantId,
      transcriptSegmentId: ch.transcriptSegmentId,
      stableQuoteId: ch.stableQuoteId
    },
    linkedSources: [gs],
    warnings: []
  };
}

export async function getChunksByIds(
  prisma: PrismaClient,
  projectId: string,
  chunkIds: string[]
): Promise<{
  entity: Record<string, unknown>[];
  linkedSources: GroundingSource[];
  warnings: string[];
}> {
  const all: GroundingSource[] = [];
  const rows: Record<string, unknown>[] = [];
  for (const id of chunkIds) {
    const one = await getChunkById(prisma, projectId, id);
    if (one.entity) rows.push(one.entity);
    all.push(...one.linkedSources);
  }
  return { entity: rows, linkedSources: all, warnings: [] };
}
