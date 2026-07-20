import type { PrismaClient } from "@prisma/client";
import { buildEvidenceChainForChunk } from "@web/lib/evidence-chain-chat";
import type { ProjectChatSource } from "@web/components/project-chat-sources-context";
import { resolveAnalysisChunkIdForEmbedding } from "@web/server/research-ai/provenance";

/** Matches project chat `ChatSourceRow` (route handler). */
export type HydratableChatSource = {
  uri: string;
  label: string;
  title: string | null;
  score: number | null;
  snippet: string;
  previewSnippet: string;
  chain?: { kind: string; id: string; title: string; quoteId?: string }[];
  chainPromptQuote?: string;
  links?: {
    chunkPath?: string;
    interviewPath?: string;
    recommendationPath?: string;
  };
  fetchUri?: string;
  sourceMeta?: ProjectChatSource["sourceMeta"];
};

/**
 * Drop RAG artifact windows (`artifact://…`) from user-visible sources and map
 * `evidence://sourceType/sourceId` rows to AnalysisChunk-backed cards when resolvable.
 */
export async function hydrateEvidenceSourcesToChunks(
  prisma: PrismaClient,
  projectId: string,
  spaceId: string,
  sources: HydratableChatSource[]
): Promise<HydratableChatSource[]> {
  const out: HydratableChatSource[] = [];
  for (const r of sources) {
    if (r.uri.startsWith("artifact://")) {
      continue;
    }
    const ev = r.uri.match(/^evidence:\/\/([^/]+)\/(.+)$/);
    if (ev) {
      const sourceType = ev[1] ?? "";
      let sourceId = ev[2] ?? "";
      try {
        sourceId = decodeURIComponent(sourceId);
      } catch {
        /* keep raw */
      }
      const chunkId = await resolveAnalysisChunkIdForEmbedding(
        prisma,
        projectId,
        sourceType,
        sourceId
      );
      if (chunkId) {
        const [b, chunkUi] = await Promise.all([
          buildEvidenceChainForChunk(prisma, projectId, chunkId, spaceId),
          prisma.analysisChunk.findFirst({
            where: { id: chunkId, projectId },
            select: {
              stableQuoteId: true,
              interview: { select: { title: true } }
            }
          })
        ]);
        const quote = (b.fullText || r.snippet).replace(/\s+/g, " ").trim();
        const interviewTitle = chunkUi?.interview?.title?.trim();
        const shortId = chunkUi?.stableQuoteId
          ? `Quote ${chunkUi.stableQuoteId}`
          : `Chunk ${chunkId.slice(0, 8)}…`;
        const label =
          interviewTitle && interviewTitle.length > 0
            ? `${interviewTitle}, ${shortId}`
            : (b.chain[0]?.title ?? shortId);
        const title = interviewTitle ?? b.chain[0]?.title ?? null;
        out.push({
          uri: `grounding://chunk/${chunkId}`,
          label,
          title,
          score: r.score,
          snippet: quote.slice(0, 280),
          previewSnippet: quote.slice(0, 140),
          chain: b.chain,
          chainPromptQuote: b.fullText.slice(0, 8000),
          links: b.links,
          fetchUri: `/api/v1/projects/${projectId}/evidence-chain?chunkId=${encodeURIComponent(chunkId)}`,
          ...(b.sourceMeta ? { sourceMeta: b.sourceMeta } : {})
        });
        continue;
      }
    }
    out.push(r);
  }
  return out;
}
