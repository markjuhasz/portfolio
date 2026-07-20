import type { PrismaClient } from "@prisma/client";
import {
  findChunkIdsForHighlights,
  type PrismaModelDelegate
} from "@db/chunk-evidence";
import type {
  GroundingSource,
  ProvenanceStep
} from "@domain/research-ai/source-payload";

export async function getSpaceIdForProject(
  prisma: PrismaClient,
  projectId: string
): Promise<string | null> {
  const p = await prisma.project.findUnique({
    where: { id: projectId },
    select: { organization: { select: { slug: true } } }
  });
  return p?.organization.slug ?? null;
}

export function chunkRecordPath(
  spaceId: string,
  projectId: string,
  chunkId: string
): string {
  return `/spaces/${spaceId}/projects/${projectId}/processing/coding/chunks/${chunkId}`;
}

export function observationRecordPath(
  spaceId: string,
  projectId: string,
  observationId: string
): string {
  return `/spaces/${spaceId}/projects/${projectId}/observations/${observationId}`;
}

export function recommendationRecordPath(
  spaceId: string,
  projectId: string,
  recommendationId: string
): string {
  return `/spaces/${spaceId}/projects/${projectId}/outcomes/recommendations/${recommendationId}`;
}

export function codeRecordPath(
  spaceId: string,
  projectId: string,
  codeId: string
): string {
  return `/spaces/${spaceId}/projects/${projectId}/processing/coding/codes/${codeId}`;
}

/**
 * Resolve transcript segment id from embedding sourceId (`${segmentId}:c:${chunkIndex}`).
 */
export function parseTranscriptSegmentIdFromEmbeddingSourceId(
  sourceId: string
): string | null {
  const m = sourceId.match(/^([^:]+):c:\d+$/);
  return m?.[1] ?? null;
}

export async function resolveAnalysisChunkIdForEmbedding(
  prisma: PrismaModelDelegate,
  projectId: string,
  sourceType: string,
  sourceId: string
): Promise<string | null> {
  if (sourceType === "highlight") {
    const ids = await findChunkIdsForHighlights(prisma, projectId, [sourceId]);
    return ids[0] ?? null;
  }
  if (sourceType === "transcript_segment") {
    const segId = parseTranscriptSegmentIdFromEmbeddingSourceId(sourceId);
    if (!segId) return null;
    const ch = await prisma.analysisChunk.findFirst({
      where: { projectId, transcriptSegmentId: segId },
      select: { id: true }
    });
    return ch?.id ?? null;
  }
  return null;
}

export async function loadChunkCodes(
  prisma: PrismaModelDelegate,
  chunkId: string
): Promise<{ id: string; label: string }[]> {
  const rows = await prisma.chunkCodeAssignment.findMany({
    where: { chunkId },
    select: { code: { select: { id: true, label: true } } }
  });
  return rows.map(r => r.code);
}

export function provenanceChunkCodeObservation(
  chunkId: string,
  codeIds: string[],
  observationIds: string[]
): ProvenanceStep[] {
  const steps: ProvenanceStep[] = [
    { entityType: "chunk", entityId: chunkId, relationship: "anchor" }
  ];
  for (const cid of codeIds) {
    steps.push({
      entityType: "code",
      entityId: cid,
      relationship: "assigned_to_chunk"
    });
  }
  for (const oid of observationIds) {
    steps.push({
      entityType: "observation",
      entityId: oid,
      relationship: "linked_via_observation_analysis_chunk"
    });
  }
  return steps;
}

export type SerializedProvenance = Record<string, unknown>;
