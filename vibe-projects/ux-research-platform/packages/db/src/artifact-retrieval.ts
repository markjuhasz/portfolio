import type { PrismaClient } from "@prisma/client";
import { randomUUID } from "crypto";
import {
  RESEARCH_EMBEDDING_DIMENSION,
  vectorLiteral,
  type SimilarEmbeddingRow
} from "./rag";

export type ArtifactSourceKind =
  | "project_document"
  | "recommendation"
  | "journey_step"
  | "ia_tree_node"
  | "roadmap_item"
  | "workflow_node"
  /** One logical embedding source per synthesis job: digest text + ids + sample excerpts (workflow RAG). */
  | "synthesis_job"
  | "usability_task"
  | "research_plan"
  | "persona";

export type ArtifactChunkRow = SimilarEmbeddingRow & {
  layer: "artifact";
  /** 0-based index within the logical source (sourceKind + sourceId). */
  chunkIndex: number;
  title: string | null;
  synthesisJobId: string | null;
  workflowNodeId: string | null;
};

export async function deleteArtifactChunksBySource(
  prisma: PrismaClient,
  args: {
    projectId: string;
    sourceKind: string;
    sourceId: string;
  }
): Promise<void> {
  await prisma.$executeRawUnsafe(
    `DELETE FROM "ArtifactRetrievalChunk" WHERE "projectId" = $1 AND "sourceKind" = $2 AND "sourceId" = $3`,
    args.projectId,
    args.sourceKind,
    args.sourceId
  );
}

export async function deleteArtifactChunksBySynthesisJobId(
  prisma: PrismaClient,
  synthesisJobId: string
): Promise<void> {
  await prisma.$executeRawUnsafe(
    `DELETE FROM "ArtifactRetrievalChunk" WHERE "synthesisJobId" = $1`,
    synthesisJobId
  );
}

/**
 * Replace all chunks for a logical source (e.g. one document or one recommendation).
 */
export async function replaceArtifactSourceChunks(
  prisma: PrismaClient,
  args: {
    projectId: string;
    sourceKind: ArtifactSourceKind | string;
    sourceId: string;
    synthesisJobId?: string | null;
    workflowNodeId?: string | null;
    chunks: { title?: string | null; content: string; embedding: number[] }[];
  }
): Promise<void> {
  await deleteArtifactChunksBySource(prisma, {
    projectId: args.projectId,
    sourceKind: args.sourceKind,
    sourceId: args.sourceId
  });

  let idx = 0;
  for (const ch of args.chunks) {
    if (!ch.content.trim()) continue;
    if (ch.embedding.length !== RESEARCH_EMBEDDING_DIMENSION) {
      throw new Error(
        `artifact chunk embedding dim ${ch.embedding.length} != ${RESEARCH_EMBEDDING_DIMENSION}`
      );
    }
    const vec = vectorLiteral(ch.embedding);
    const id = randomUUID();
    await prisma.$executeRawUnsafe(
      `
      INSERT INTO "ArtifactRetrievalChunk" (
        id, "createdAt", "updatedAt", "projectId", "sourceKind", "sourceId", "chunkIndex",
        "synthesisJobId", "workflowNodeId", title, content, embedding
      ) VALUES (
        $1, NOW(), NOW(), $2, $3, $4, $5, $6, $7, $8, $9, $10::vector
      )
      `,
      id,
      args.projectId,
      args.sourceKind,
      args.sourceId,
      idx,
      args.synthesisJobId ?? null,
      args.workflowNodeId ?? null,
      ch.title ?? null,
      ch.content.slice(0, 120_000),
      vec
    );
    idx += 1;
  }
}

export async function searchSimilarArtifactChunks(
  prisma: PrismaClient,
  args: {
    projectId: string;
    queryVector: number[];
    limit: number;
  }
): Promise<ArtifactChunkRow[]> {
  if (args.queryVector.length !== RESEARCH_EMBEDDING_DIMENSION) {
    throw new Error(
      `queryVector must have length ${RESEARCH_EMBEDDING_DIMENSION}, got ${args.queryVector.length}`
    );
  }
  const vec = vectorLiteral(args.queryVector);
  const lim = Math.max(1, Math.min(100, args.limit));

  const rows = await prisma.$queryRawUnsafe<
    {
      id: string;
      sourceType: string;
      sourceId: string;
      content: string;
      distance: number;
      chunkIndex: number;
      title: string | null;
      synthesisJobId: string | null;
      workflowNodeId: string | null;
    }[]
  >(
    `
    SELECT id, "sourceKind" AS "sourceType", "sourceId", content,
           ("embedding" <=> $1::vector) AS distance,
           "chunkIndex", title, "synthesisJobId", "workflowNodeId"
    FROM "ArtifactRetrievalChunk"
    WHERE "projectId" = $2
    ORDER BY "embedding" <=> $1::vector
    LIMIT $3
    `,
    vec,
    args.projectId,
    lim
  );

  return rows.map(r => ({
    layer: "artifact",
    id: r.id,
    sourceType: r.sourceType,
    sourceId: r.sourceId,
    content: r.content,
    distance: r.distance,
    chunkIndex: r.chunkIndex,
    title: r.title,
    synthesisJobId: r.synthesisJobId,
    workflowNodeId: r.workflowNodeId
  }));
}

/** Keyword search on artifact chunks (English FTS). */
export async function searchArtifactChunksFullText(
  prisma: PrismaClient,
  args: {
    projectId: string;
    queryText: string;
    limit: number;
  }
): Promise<ArtifactChunkRow[]> {
  const q = args.queryText.trim();
  if (!q) return [];
  const lim = Math.max(1, Math.min(50, args.limit));

  const rows = await prisma.$queryRawUnsafe<
    {
      id: string;
      sourceType: string;
      sourceId: string;
      content: string;
      rank: number;
      chunkIndex: number;
      title: string | null;
      synthesisJobId: string | null;
      workflowNodeId: string | null;
    }[]
  >(
    `
    SELECT id, "sourceKind" AS "sourceType", "sourceId", content,
           ts_rank(to_tsvector('english', content), websearch_to_tsquery('english', $2)) AS rank,
           "chunkIndex", title, "synthesisJobId", "workflowNodeId"
    FROM "ArtifactRetrievalChunk"
    WHERE "projectId" = $1
      AND to_tsvector('english', content) @@ websearch_to_tsquery('english', $2)
    ORDER BY rank DESC
    LIMIT $3
    `,
    args.projectId,
    q,
    lim
  );

  return rows.map(r => ({
    layer: "artifact",
    id: r.id,
    sourceType: r.sourceType,
    sourceId: r.sourceId,
    content: r.content,
    distance: 1 - Math.min(1, r.rank),
    chunkIndex: r.chunkIndex,
    title: r.title,
    synthesisJobId: r.synthesisJobId,
    workflowNodeId: r.workflowNodeId
  }));
}
