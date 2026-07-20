import type { GroundingSource } from "@domain/research-ai/source-payload";
import type { ProjectChatSource } from "@web/components/project-chat-sources-context";
import { extractSessionTitleFromSourceLabel } from "@web/lib/chat-source-display";

/** Client-side map from API-grounded sources to existing chat source cards. */
export function groundingSourceToProjectChatSourceUi(
  projectId: string,
  g: GroundingSource
): ProjectChatSource {
  const verbatim =
    g.verbatimText?.trim() ||
    g.previewText?.trim() ||
    g.label ||
    "";

  const cid = g.metadata.chunkId ?? (g.sourceType === "chunk" ? g.sourceId : undefined);
  let fetchUri: string | undefined;
  if (cid && !cid.startsWith("embedding:")) {
    fetchUri = `/api/v1/projects/${projectId}/evidence-chain?chunkId=${encodeURIComponent(cid)}`;
  } else if (g.metadata.observationId) {
    fetchUri = `/api/v1/projects/${projectId}/evidence-chain?observationId=${encodeURIComponent(g.metadata.observationId)}`;
  } else if (g.metadata.recommendationId) {
    fetchUri = `/api/v1/projects/${projectId}/evidence-chain?recommendationId=${encodeURIComponent(g.metadata.recommendationId)}`;
  }

  const links =
    g.recordUrl && g.sourceType === "chunk"
      ? { chunkPath: g.recordUrl }
      : g.recordUrl && g.sourceType === "observation"
        ? { chunksPath: g.recordUrl }
        : g.recordUrl && g.sourceType === "recommendation"
          ? { recommendationPath: g.recordUrl }
          : undefined;

  const sessionTitle =
    extractSessionTitleFromSourceLabel(g.label, null, g.sourceType) || g.label;

  return {
    uri: `grounding://${g.sourceType}/${g.sourceId}`,
    label: g.label,
    title: sessionTitle,
    score: null,
    snippet: verbatim,
    previewSnippet: verbatim.slice(0, 140),
    fetchUri,
    links,
    sourceMeta: {
      stableQuoteId: null,
      pipelineType: null,
      sourceRecordId: g.sourceId,
      participantId: g.metadata.participantId ?? null,
      capturedAt: g.metadata.capturedAt ?? null,
      speakerSummary: null
    }
  };
}
