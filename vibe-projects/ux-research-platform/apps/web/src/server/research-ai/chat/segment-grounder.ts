import type { ChatAnswerSegment } from "@domain/research-ai/chat-segments";
import type { GroundingSource } from "@domain/research-ai/source-payload";
import type { LlmGroundedAnswerDraft } from "@domain/research-ai/chat-segments";

export function resolveDraftToSegments(
  draft: LlmGroundedAnswerDraft,
  byRefId: Map<string, GroundingSource>
): ChatAnswerSegment[] {
  return draft.segments.map(seg => {
    const sources: GroundingSource[] = [];
    const refs = seg.sourceRefIds ?? [];
    for (const ref of refs) {
      const g = byRefId.get(ref);
      if (g) sources.push(g);
    }
    return {
      id: seg.id,
      type: seg.type,
      content: seg.content,
      sources,
      confidence: seg.confidence,
      claimType: seg.claimType
    };
  });
}

/** Fallback when structured decoding fails: single segment + deduped bundle sources. */
export function singleSegmentFallback(
  answerText: string,
  bundleSources: GroundingSource[]
): ChatAnswerSegment[] {
  const sources = bundleSources.slice(0, 24);
  return [
    {
      id: "seg-fallback-1",
      type: "text",
      content: answerText,
      sources
    }
  ];
}
