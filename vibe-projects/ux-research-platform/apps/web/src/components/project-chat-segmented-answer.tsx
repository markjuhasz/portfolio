"use client";

import { useMemo } from "react";
import type { ChatAnswerSegment } from "@domain/research-ai/chat-segments";
import { ChatMarkdown } from "@web/components/chat-markdown";
import type { ProjectChatSource } from "@web/components/project-chat-sources-context";
import { alignProjectSourcesToGlobalGroundingOrder } from "@web/lib/align-citation-project-sources";
import { groundingSourceToProjectChatSourceUi } from "@web/lib/grounding-source-ui";

type Props = {
  projectId: string;
  segments: ChatAnswerSegment[];
  /** API `sources` (same ordering as drawer / action row); aligned to segment citation [1]..[G]. */
  messageSources?: ProjectChatSource[];
  userPrompt: string;
};

export function ProjectChatSegmentedAnswer({
  projectId,
  segments,
  messageSources,
  userPrompt
}: Props) {
  /** API already runs {@link finalizeChatSegmentsForGlobalCitations}; avoid remapping here (double-finalize breaks [n]). */
  const { displaySegments, citationSources } = useMemo(() => {
    const citationSources = alignProjectSourcesToGlobalGroundingOrder(
      segments,
      messageSources,
      g => groundingSourceToProjectChatSourceUi(projectId, g)
    );
    return { displaySegments: segments, citationSources };
  }, [segments, messageSources, projectId]);

  const list =
    citationSources.length > 0 ? citationSources : undefined;

  return (
    <div className="space-y-4">
      {displaySegments.map(seg => (
        <div
          key={seg.id}
          className="rounded-lg border border-border/20 bg-muted/10 px-0 py-2 dark:bg-muted/5"
        >
          {seg.type === "warning" ? (
            <p className="text-sm text-amber-800 dark:text-amber-200">{seg.content}</p>
          ) : seg.type === "empty_state" ? (
            <p className="text-sm text-muted-foreground">{seg.content}</p>
          ) : (
            <ChatMarkdown
              content={seg.content}
              citationSources={list}
              contextLine={userPrompt}
            />
          )}
        </div>
      ))}
    </div>
  );
}
