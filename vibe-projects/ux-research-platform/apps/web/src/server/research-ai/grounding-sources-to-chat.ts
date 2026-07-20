import type { GroundingSource } from "@domain/research-ai/source-payload";
import type { ProjectChatSource } from "@web/components/project-chat-sources-context";
import { extractSessionTitleFromSourceLabel } from "@web/lib/chat-source-display";

/**
 * Map canonical grounding sources into the existing project chat source cards (drawer + citation pills).
 */
export function groundingSourceToProjectChatSource(
  projectId: string,
  g: GroundingSource,
  opts?: { score?: number | null }
): ProjectChatSource {
  const verbatim =
    g.verbatimText?.trim() ||
    g.previewText?.trim() ||
    g.label ||
    "";

  let fetchUri: string | undefined;
  const cid = g.metadata.chunkId ?? (g.sourceType === "chunk" ? g.sourceId : undefined);
  if (cid && !cid.startsWith("embedding:")) {
    fetchUri = `/api/v1/projects/${projectId}/evidence-chain?chunkId=${encodeURIComponent(cid)}`;
  } else if (g.sourceType === "observation" && g.metadata.observationId) {
    fetchUri = `/api/v1/projects/${projectId}/evidence-chain?observationId=${encodeURIComponent(g.metadata.observationId)}`;
  } else if (g.sourceType === "recommendation" && g.metadata.recommendationId) {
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
    score: opts?.score ?? null,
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

export function groundingSourcesToChatSources(
  projectId: string,
  sources: GroundingSource[]
): ProjectChatSource[] {
  const seen = new Set<string>();
  const out: ProjectChatSource[] = [];
  for (const g of sources) {
    const k = `${g.sourceType}:${g.sourceId}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(groundingSourceToProjectChatSource(projectId, g));
  }
  return out;
}
