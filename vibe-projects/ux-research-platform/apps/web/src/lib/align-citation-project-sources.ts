import type { ChatAnswerSegment } from "@domain/research-ai/chat-segments";
import type { GroundingSource } from "@domain/research-ai/source-payload";
import {
  buildGlobalSourceOrder,
  groundingSourceStableKey
} from "@domain/research-ai/global-segment-citations";
import type { ProjectChatSource } from "@web/components/project-chat-sources-context";
import { compareChatEvidenceSourcesStable } from "@web/lib/chat-sources-citation-order";
import { chatSourceStableKey } from "@web/lib/chat-source-stable-key";

/**
 * Builds the citation list for [1]..[G] in the same order as segment grounding, preferring rows from the API `sources` payload when keys match.
 * When every segment has empty `sources` (no global citation order) but `messageSources` is non-empty, returns those rows deduped by stable key (retrieval pool fallback).
 * When segments do cite sources, any extra `messageSources` rows (uncited pool evidence) are appended in stable score/uri order so the client drawer can still list them.
 */
export function alignProjectSourcesToGlobalGroundingOrder(
  segments: ChatAnswerSegment[],
  messageSources: ProjectChatSource[] | undefined,
  fallback: (g: GroundingSource) => ProjectChatSource
): ProjectChatSource[] {
  const globalOrder = buildGlobalSourceOrder(segments);
  if (!messageSources?.length) {
    return globalOrder.map(fallback);
  }
  const byKey = new Map<string, ProjectChatSource>();
  for (const s of messageSources) {
    const k = chatSourceStableKey(s.uri, s.fetchUri);
    if (!byKey.has(k)) byKey.set(k, s);
  }
  if (globalOrder.length === 0) {
    const all = [...byKey.values()];
    all.sort(compareChatEvidenceSourcesStable);
    return all;
  }
  const core = globalOrder.map(g => {
    const gKey = groundingSourceStableKey(g);
    return (
      byKey.get(gKey) ??
      (g.sourceType === "chunk" ? byKey.get(`chunk:${g.sourceId}`) : undefined) ??
      fallback(g)
    );
  });
  const usedInCore = new Set(
    core.map(s => chatSourceStableKey(s.uri, s.fetchUri))
  );
  const extras = [...byKey.keys()]
    .filter(k => !usedInCore.has(k))
    .map(k => byKey.get(k)!)
    .sort(compareChatEvidenceSourcesStable);
  return [...core, ...extras];
}
