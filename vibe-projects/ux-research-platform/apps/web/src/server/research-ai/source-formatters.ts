import type { PrismaClient } from "@prisma/client";
import type { AnalysisChunk, Code, Observation, Recommendation } from "@prisma/client";
import type { GroundingSource } from "@domain/research-ai/source-payload";
import type { SimilarEmbeddingRow } from "@db/rag";
import {
  chunkRecordPath,
  codeRecordPath,
  getSpaceIdForProject,
  loadChunkCodes,
  observationRecordPath,
  parseTranscriptSegmentIdFromEmbeddingSourceId,
  recommendationRecordPath,
  resolveAnalysisChunkIdForEmbedding
} from "@web/server/research-ai/provenance";
import { prisma } from "@web/lib/prisma";

type ChunkWithJoins = AnalysisChunk & {
  interview?: { id: string; title: string | null } | null;
  transcriptSegment?: {
    id: string;
    transcript: { id: string };
  } | null;
  assignments?: { code: Code }[];
};

function interviewLabel(c: ChunkWithJoins): string {
  if (c.interview?.title?.trim()) return c.interview.title.trim();
  if (c.interviewId) return `Session ${c.interviewId.slice(0, 8)}…`;
  if (c.feedbackItemId) return "Feedback session";
  return "Evidence";
}

export function formatChunkGroundingSource(args: {
  projectId: string;
  spaceId: string;
  chunk: ChunkWithJoins;
  codeIds: string[];
  linkedObservationIds: string[];
}): GroundingSource {
  const { projectId, spaceId, chunk, codeIds, linkedObservationIds } = args;
  const text = chunk.text?.trim() ?? "";
  const labelBase = interviewLabel(chunk);
  const shortId = chunk.stableQuoteId
    ? `Quote ${chunk.stableQuoteId}`
    : `Chunk ${chunk.id.slice(0, 8)}…`;
  const label = `${labelBase}, ${shortId}`;

  return {
    sourceType: "chunk",
    sourceId: chunk.id,
    label,
    verbatimText: text,
    previewText: text.length > 220 ? `${text.slice(0, 217)}…` : text,
    recordUrl: chunkRecordPath(spaceId, projectId, chunk.id),
    linkedEntityIds: [...codeIds, ...linkedObservationIds],
    metadata: {
      projectId,
      transcriptId: chunk.transcriptSegment?.transcript.id ?? null,
      participantId: chunk.participantId ?? null,
      capturedAt: chunk.capturedAt?.toISOString() ?? null,
      codeIds: codeIds.length > 0 ? codeIds : undefined,
      chunkId: chunk.id
    },
    provenancePath: [
      { entityType: "chunk", entityId: chunk.id, relationship: "anchor" },
      ...codeIds.map(id => ({
        entityType: "code" as const,
        entityId: id,
        relationship: "chunk_code_assignment"
      })),
      ...linkedObservationIds.map(id => ({
        entityType: "observation" as const,
        entityId: id,
        relationship: "observation_analysis_chunk"
      }))
    ]
  };
}

export function formatObservationGroundingSource(args: {
  projectId: string;
  spaceId: string;
  observation: Pick<Observation, "id" | "name" | "summary">;
  linkedChunkIds: string[];
}): GroundingSource {
  const { projectId, spaceId, observation, linkedChunkIds } = args;
  const summary = observation.summary?.trim() ?? "";
  return {
    sourceType: "observation",
    sourceId: observation.id,
    label: observation.name || "Observation",
    previewText: summary || observation.name,
    recordUrl: observationRecordPath(spaceId, projectId, observation.id),
    linkedEntityIds: linkedChunkIds,
    metadata: {
      projectId,
      observationId: observation.id
    },
    provenancePath: [
      {
        entityType: "observation",
        entityId: observation.id,
        relationship: "insight"
      }
    ]
  };
}

export function formatRecommendationGroundingSource(args: {
  projectId: string;
  spaceId: string;
  recommendation: Pick<
    Recommendation,
    "id" | "title" | "description"
  >;
  linkedObservationIds: string[];
}): GroundingSource {
  const { projectId, spaceId, recommendation, linkedObservationIds } = args;
  const desc = recommendation.description?.trim() ?? "";
  return {
    sourceType: "recommendation",
    sourceId: recommendation.id,
    label: recommendation.title || "Recommendation",
    previewText: desc || recommendation.title,
    recordUrl: recommendationRecordPath(spaceId, projectId, recommendation.id),
    linkedEntityIds: linkedObservationIds,
    metadata: {
      projectId,
      recommendationId: recommendation.id
    },
    provenancePath: [
      {
        entityType: "recommendation",
        entityId: recommendation.id,
        relationship: "recommendation"
      }
    ]
  };
}

export function formatCodeGroundingSource(args: {
  projectId: string;
  spaceId: string;
  code: Pick<Code, "id" | "label" | "description">;
}): GroundingSource {
  const { projectId, spaceId, code } = args;
  return {
    sourceType: "code",
    sourceId: code.id,
    label: code.label,
    previewText: code.description?.trim() || code.label,
    recordUrl: codeRecordPath(spaceId, projectId, code.id),
    linkedEntityIds: [],
    metadata: { projectId },
    provenancePath: [
      { entityType: "code", entityId: code.id, relationship: "codebook_entry" }
    ]
  };
}

/** Build a grounding source for a semantic embedding row (verbatim text from ResearchEmbedding). */
export async function embeddingRowToGroundingSource(
  db: PrismaClient,
  args: {
    projectId: string;
    spaceId: string;
    row: SimilarEmbeddingRow;
  }
): Promise<GroundingSource> {
  const { projectId, spaceId, row } = args;
  const chunkId = await resolveAnalysisChunkIdForEmbedding(
    db,
    projectId,
    row.sourceType,
    row.sourceId
  );

  if (chunkId) {
    const ch = await loadChunkWithMeta(db, projectId, chunkId);
    if (ch) {
      const codes = await loadChunkCodes(db, chunkId);
      const obs = await db.observationAnalysisChunk.findMany({
        where: { chunkId },
        select: { observationId: true }
      });
      return formatChunkGroundingSource({
        projectId,
        spaceId,
        chunk: ch,
        codeIds: codes.map(c => c.id),
        linkedObservationIds: obs.map(o => o.observationId)
      });
    }
  }

  const verbatim = row.content?.trim() ?? "";
  const segId = parseTranscriptSegmentIdFromEmbeddingSourceId(row.sourceId);
  const label =
    row.sourceType === "highlight"
      ? `Highlight · ${row.sourceId.slice(0, 8)}…`
      : row.sourceType === "transcript_segment"
        ? `Transcript segment${segId ? "" : ""} · excerpt`
        : `Transcript window · excerpt`;

  const meta: GroundingSource["metadata"] = {
    projectId,
    chunkId: chunkId ?? null
  };

  const prov: GroundingSource["provenancePath"] = [
    {
      entityType: "chunk",
      entityId: chunkId ?? `embedding:${row.id}`,
      relationship: chunkId ? "resolved_chunk" : "embedding_only"
    }
  ];

  return {
    sourceType: "chunk",
    sourceId: chunkId ?? `embedding:${row.id}`,
    label,
    verbatimText: verbatim,
    previewText: verbatim.length > 220 ? `${verbatim.slice(0, 217)}…` : verbatim,
    recordUrl: chunkId
      ? chunkRecordPath(spaceId, projectId, chunkId)
      : `/spaces/${spaceId}/projects/${projectId}/collecting/evidence/sessions`,
    linkedEntityIds: [],
    metadata: meta,
    provenancePath: prov
  };
}

export async function loadChunkWithMeta(
  db: PrismaClient,
  projectId: string,
  chunkId: string
): Promise<ChunkWithJoins | null> {
  return db.analysisChunk.findFirst({
    where: { id: chunkId, projectId },
    include: {
      interview: { select: { id: true, title: true } },
      transcriptSegment: { select: { id: true, transcript: { select: { id: true } } } },
      assignments: { include: { code: true } }
    }
  });
}

export async function ensureSpaceId(
  db: PrismaClient,
  projectId: string
): Promise<string> {
  const spaceId = await getSpaceIdForProject(db, projectId);
  if (!spaceId) throw new Error(`Project not found: ${projectId}`);
  return spaceId;
}

/** Registry of stable ref ids for chat grounding (maps to full GroundingSource). */
export async function buildSourceRefRegistry(args: {
  projectId: string;
  embeddingHits: SimilarEmbeddingRow[];
  extraChunks?: string[];
}): Promise<{ byRefId: Map<string, GroundingSource>; orderedSources: GroundingSource[] }> {
  const spaceId = await ensureSpaceId(prisma, args.projectId);
  const byRefId = new Map<string, GroundingSource>();
  const orderedSources: GroundingSource[] = [];

  const push = (refId: string, src: GroundingSource) => {
    if (!byRefId.has(refId)) {
      byRefId.set(refId, src);
      orderedSources.push(src);
    }
  };

  for (const row of args.embeddingHits) {
    const src = await embeddingRowToGroundingSource(prisma, {
      projectId: args.projectId,
      spaceId,
      row
    });
    const embRef = `embedding:${row.id}`;
    push(embRef, src);
    if (src.metadata.chunkId) {
      push(`chunk:${src.metadata.chunkId}`, src);
    }
  }

  for (const cid of args.extraChunks ?? []) {
    const ch = await loadChunkWithMeta(prisma, args.projectId, cid);
    if (!ch) continue;
    const codes = await loadChunkCodes(prisma, cid);
    const obsLinks = await prisma.observationAnalysisChunk.findMany({
      where: { chunkId: cid },
      select: { observationId: true }
    });
    const src = formatChunkGroundingSource({
      projectId: args.projectId,
      spaceId,
      chunk: ch,
      codeIds: codes.map(c => c.id),
      linkedObservationIds: obsLinks.map(o => o.observationId)
    });
    push(`chunk:${cid}`, src);
  }

  return { byRefId, orderedSources };
}
