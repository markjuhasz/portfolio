import type { PrismaClient } from "@prisma/client";
import type { SimilarEmbeddingRow } from "@db/rag";
import type { UnifiedRetrievalRow } from "@db/unified-project-retrieval";
import type { ProjectChatSource } from "@web/components/project-chat-sources-context";
import { extractTranscriptAndCodeLabelsFromArtifactBlob } from "@web/lib/artifact-source-display";
import { groundingSourceToProjectChatSource } from "@web/server/research-ai/grounding-sources-to-chat";
import {
  embeddingRowToGroundingSource,
  formatChunkGroundingSource,
  loadChunkWithMeta
} from "@web/server/research-ai/source-formatters";
import { loadChunkCodes } from "@web/server/research-ai/provenance";

/**
 * Chat cards for the same Postgres evidence paths that feed the retrieval prompt:
 * `ResearchEmbedding` rows (resolved to `AnalysisChunk` when possible, else verbatim embedding text).
 */
export type RetrievalEvidenceChatSource = {
  uri: string;
  label: string;
  title: string | null;
  score: number | null;
  snippet: string;
  previewSnippet: string;
  chain?: { kind: string; id: string; title: string; quoteId?: string }[];
  links?: {
    chunkPath?: string;
    interviewPath?: string;
    recommendationPath?: string;
  };
  fetchUri?: string;
  sourceMeta?: ProjectChatSource["sourceMeta"];
};

export async function buildRetrievalEvidenceChatSources(
  prisma: PrismaClient,
  args: {
    projectId: string;
    spaceId: string;
    embeddingHits: SimilarEmbeddingRow[];
    unifiedHits: UnifiedRetrievalRow[];
    maxRows?: number;
  }
): Promise<RetrievalEvidenceChatSource[]> {
  const max = Math.min(48, Math.max(1, args.maxRows ?? 24));
  const seen = new Set<string>();
  const rows: RetrievalEvidenceChatSource[] = [];

  async function pushRow(row: SimilarEmbeddingRow) {
    const k = `${row.sourceType}:${row.sourceId}`;
    if (seen.has(k)) return;
    seen.add(k);
    if (rows.length >= max) return;

    const gs = await embeddingRowToGroundingSource(prisma, {
      projectId: args.projectId,
      spaceId: args.spaceId,
      row
    });
    const score =
      typeof row.distance === "number" ? 1 - row.distance : null;
    const pc = groundingSourceToProjectChatSource(args.projectId, gs, {
      score
    });
    rows.push({
      uri: pc.uri,
      label: pc.label,
      title: pc.title,
      score: pc.score,
      snippet: pc.snippet,
      previewSnippet: pc.previewSnippet ?? pc.snippet.slice(0, 140),
      ...(pc.links ? { links: pc.links } : {}),
      ...(pc.fetchUri ? { fetchUri: pc.fetchUri } : {}),
      ...(pc.sourceMeta ? { sourceMeta: pc.sourceMeta } : {})
    });
  }

  async function pushArtifactRow(row: Extract<UnifiedRetrievalRow, { layer: "artifact" }>) {
    const transcript = extractTranscriptAndCodeLabelsFromArtifactBlob(row.content).transcript.trim();
    if (!transcript) return;
    const needle = transcript.slice(0, 240);
    if (!needle) return;

    const byWorkflow =
      row.workflowNodeId && row.synthesisJobId
        ? await prisma.analysisChunk.findFirst({
            where: {
              projectId: args.projectId,
              sourceSynthesisJobId: row.synthesisJobId,
              workflowNodeId: row.workflowNodeId,
              OR: [
                { text: transcript },
                { text: { contains: needle, mode: "insensitive" } }
              ]
            },
            select: { id: true }
          })
        : null;
    const byJob =
      !byWorkflow && row.synthesisJobId
        ? await prisma.analysisChunk.findFirst({
            where: {
              projectId: args.projectId,
              sourceSynthesisJobId: row.synthesisJobId,
              OR: [
                { text: transcript },
                { text: { contains: needle, mode: "insensitive" } }
              ]
            },
            select: { id: true }
          })
        : null;
    const byText =
      !byWorkflow && !byJob
        ? await prisma.analysisChunk.findFirst({
            where: {
              projectId: args.projectId,
              OR: [
                { text: transcript },
                { text: { contains: needle, mode: "insensitive" } }
              ]
            },
            select: { id: true }
          })
        : null;

    const chunkId = byWorkflow?.id ?? byJob?.id ?? byText?.id ?? null;
    if (!chunkId) return;
    if (seen.has(`chunk:${chunkId}`)) return;
    if (rows.length >= max) return;

    const chunk = await loadChunkWithMeta(prisma, args.projectId, chunkId);
    if (!chunk) return;
    const codes = await loadChunkCodes(prisma, chunkId);
    const obs = await prisma.observationAnalysisChunk.findMany({
      where: { chunkId },
      select: { observationId: true }
    });
    const gs = formatChunkGroundingSource({
      projectId: args.projectId,
      spaceId: args.spaceId,
      chunk,
      codeIds: codes.map(c => c.id),
      linkedObservationIds: obs.map(o => o.observationId)
    });
    const pc = groundingSourceToProjectChatSource(args.projectId, gs, {
      score: typeof row.distance === "number" ? 1 - row.distance : null
    });
    seen.add(`chunk:${chunkId}`);
    rows.push({
      uri: pc.uri,
      label: pc.label,
      title: pc.title,
      score: pc.score,
      snippet: pc.snippet,
      previewSnippet: pc.previewSnippet ?? pc.snippet.slice(0, 140),
      ...(pc.links ? { links: pc.links } : {}),
      ...(pc.fetchUri ? { fetchUri: pc.fetchUri } : {}),
      ...(pc.sourceMeta ? { sourceMeta: pc.sourceMeta } : {})
    });
  }

  for (const row of args.embeddingHits) {
    await pushRow(row);
    if (rows.length >= max) return rows;
  }

  for (const u of args.unifiedHits) {
    if (u.layer !== "evidence") continue;
    await pushRow({
      id: u.id,
      sourceType: u.sourceType,
      sourceId: u.sourceId,
      content: u.content,
      distance: u.distance
    });
    if (rows.length >= max) break;
  }

  for (const u of args.unifiedHits) {
    if (u.layer !== "artifact") continue;
    await pushArtifactRow(u);
    if (rows.length >= max) break;
  }

  return rows;
}
