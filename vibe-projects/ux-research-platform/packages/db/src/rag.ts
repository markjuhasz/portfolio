import type { PrismaClient } from "@prisma/client";
import { createHash, randomUUID } from "crypto";

export const RESEARCH_EMBEDDING_DIMENSION = 768;

export type ResearchEmbeddingSourceType =
  | "highlight"
  | "transcript_segment"
  | "transcript_window";

export function hashEmbedText(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

/** Serialize vector for Postgres pgvector literal */
export function vectorLiteral(vec: number[]): string {
  return `[${vec.map(n => (Number.isFinite(n) ? n : 0)).join(",")}]`;
}

export type SimilarEmbeddingRow = {
  id: string;
  sourceType: string;
  sourceId: string;
  content: string;
  distance: number;
};

/**
 * Cosine distance via pgvector `<=>` (lower is more similar).
 */
export async function searchSimilarEmbeddings(
  prisma: PrismaClient,
  args: {
    projectId: string;
    queryVector: number[];
    limit: number;
    sourceTypes?: ResearchEmbeddingSourceType[];
  }
): Promise<SimilarEmbeddingRow[]> {
  if (args.queryVector.length !== RESEARCH_EMBEDDING_DIMENSION) {
    throw new Error(
      `queryVector must have length ${RESEARCH_EMBEDDING_DIMENSION}, got ${args.queryVector.length}`
    );
  }
  const vec = vectorLiteral(args.queryVector);
  const lim = Math.max(1, Math.min(200, args.limit));

  if (args.sourceTypes && args.sourceTypes.length > 0) {
    return prisma.$queryRawUnsafe<SimilarEmbeddingRow[]>(
      `
      SELECT id, "sourceType", "sourceId", content,
             ("embedding" <=> $1::vector) AS distance
      FROM "ResearchEmbedding"
      WHERE "projectId" = $2
        AND "sourceType" = ANY($3::text[])
      ORDER BY "embedding" <=> $1::vector
      LIMIT $4
      `,
      vec,
      args.projectId,
      args.sourceTypes,
      lim
    );
  }

  return prisma.$queryRawUnsafe<SimilarEmbeddingRow[]>(
    `
    SELECT id, "sourceType", "sourceId", content,
           ("embedding" <=> $1::vector) AS distance
    FROM "ResearchEmbedding"
    WHERE "projectId" = $2
    ORDER BY "embedding" <=> $1::vector
    LIMIT $3
    `,
    vec,
    args.projectId,
    lim
  );
}

export async function upsertResearchEmbedding(
  prisma: PrismaClient,
  row: {
    projectId: string;
    sourceType: ResearchEmbeddingSourceType;
    sourceId: string;
    textHash: string;
    content: string;
    interviewId?: string | null;
    transcriptId?: string | null;
    embedding: number[];
  }
): Promise<void> {
  if (row.embedding.length !== RESEARCH_EMBEDDING_DIMENSION) {
    throw new Error(
      `embedding must have length ${RESEARCH_EMBEDDING_DIMENSION}, got ${row.embedding.length}`
    );
  }
  const vec = vectorLiteral(row.embedding);
  const newId = randomUUID();

  await prisma.$executeRawUnsafe(
    `
    INSERT INTO "ResearchEmbedding" (
      id, "createdAt", "updatedAt", "projectId", "sourceType", "sourceId",
      "textHash", content, "interviewId", "transcriptId", embedding
    ) VALUES (
      $1, NOW(), NOW(), $2, $3, $4, $5, $6, $7, $8, $9::vector
    )
    ON CONFLICT ("sourceType", "sourceId") DO UPDATE SET
      "textHash" = EXCLUDED."textHash",
      content = EXCLUDED.content,
      "interviewId" = EXCLUDED."interviewId",
      "transcriptId" = EXCLUDED."transcriptId",
      embedding = EXCLUDED.embedding,
      "updatedAt" = NOW()
    `,
    newId,
    row.projectId,
    row.sourceType,
    row.sourceId,
    row.textHash,
    row.content,
    row.interviewId ?? null,
    row.transcriptId ?? null,
    vec
  );
}

export async function deleteEmbeddingsByInterview(
  prisma: PrismaClient,
  interviewId: string
): Promise<void> {
  await prisma.$executeRawUnsafe(
    `DELETE FROM "ResearchEmbedding" WHERE "interviewId" = $1`,
    interviewId
  );
}

export async function deleteEmbeddingsByHighlightId(
  prisma: PrismaClient,
  highlightId: string
): Promise<void> {
  await prisma.$executeRawUnsafe(
    `DELETE FROM "ResearchEmbedding" WHERE "sourceType" = 'highlight' AND "sourceId" = $1`,
    highlightId
  );
}

export async function deleteEmbeddingsByTranscriptId(
  prisma: PrismaClient,
  transcriptId: string
): Promise<void> {
  await prisma.$executeRawUnsafe(
    `DELETE FROM "ResearchEmbedding" WHERE "transcriptId" = $1`,
    transcriptId
  );
}

export async function deleteEmbeddingsByProjectId(
  prisma: PrismaClient,
  projectId: string
): Promise<void> {
  await prisma.$executeRawUnsafe(
    `DELETE FROM "ResearchEmbedding" WHERE "projectId" = $1`,
    projectId
  );
}
