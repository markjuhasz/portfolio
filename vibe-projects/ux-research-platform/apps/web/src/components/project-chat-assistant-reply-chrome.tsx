"use client";

import { useCallback, useState } from "react";
import { Copy, Download } from "lucide-react";
import { useProjectChatSources } from "@web/components/project-chat-sources-context";
import type { ProjectChatSource } from "@web/components/project-chat-sources-context";
import { stripNumericCitationMarkers } from "@web/lib/chat-answer-plain-text";

function SourceAvatarStack({ sources }: { sources: ProjectChatSource[] }) {
  const shown = sources.slice(0, 4);
  return (
    <span className="flex -space-x-1.5">
      {shown.map((s, i) => {
        const index1Based = i + 1;
        return (
          <span
            key={`${s.uri}-${i}`}
            className="flex h-5 w-5 items-center justify-center rounded-full border border-border/50 bg-muted text-[9px] font-semibold tabular-nums text-foreground/90"
            title={`Source ${index1Based}: ${s.label}`}
          >
            {String(index1Based)}
          </span>
        );
      })}
    </span>
  );
}

function dedupeSources(sources: ProjectChatSource[]): ProjectChatSource[] {
  return sources.filter((source, index, arr) => {
    const key = `${source.uri}|${source.fetchUri ?? ""}`;
    return index === arr.findIndex(other => `${other.uri}|${other.fetchUri ?? ""}` === key);
  });
}

type Props = {
  answerPlain: string;
  sources: ProjectChatSource[];
  contextLine: string;
};

export function ProjectChatAssistantReplyChrome({
  answerPlain,
  sources,
  contextLine
}: Props) {
  const { openSourcesPanel } = useProjectChatSources();
  const [copyState, setCopyState] = useState<"idle" | "copied" | "err">("idle");
  const deduped = dedupeSources(sources);

  const textToCopy = stripNumericCitationMarkers(answerPlain);

  const onCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopyState("copied");
      window.setTimeout(() => setCopyState("idle"), 2000);
    } catch {
      setCopyState("err");
      window.setTimeout(() => setCopyState("idle"), 2500);
    }
  }, [textToCopy]);

  return (
    <div className="mr-auto max-w-[95%]">
      <div className="flex flex-wrap items-center gap-2 border-t border-border/30 pt-2">
        <button
          type="button"
          onClick={() => void onCopy()}
          title="Copy answer text without citation markers"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border/50 bg-muted/80 text-muted-foreground hover:border-border/55 hover:bg-muted hover:text-foreground"
          aria-label="Copy answer"
        >
          <Copy className="h-4 w-4" />
        </button>
        <button
          type="button"
          disabled
          title="Download (coming soon)"
          className="inline-flex h-8 w-8 cursor-not-allowed items-center justify-center rounded-lg border border-border/35 bg-muted/40 text-muted-foreground/45 opacity-50"
          aria-label="Download (coming soon)"
        >
          <Download className="h-4 w-4" />
        </button>
        {deduped.length > 0 ? (
          <button
            type="button"
            onClick={() => openSourcesPanel(deduped, contextLine, "list", 0)}
            className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-border/55 bg-muted/50 px-3 py-1.5 text-xs font-medium text-foreground/95 shadow-sm transition-colors hover:border-border/70 hover:bg-muted hover:text-foreground dark:bg-muted/35 dark:hover:bg-muted/55"
          >
            <SourceAvatarStack sources={deduped} />
            <span>
              {deduped.length} source{deduped.length === 1 ? "" : "s"}
            </span>
          </button>
        ) : null}
        {copyState === "copied" ? (
          <span className="text-[11px] text-muted-foreground">Copied</span>
        ) : copyState === "err" ? (
          <span className="text-[11px] text-amber-700 dark:text-amber-300">Copy blocked</span>
        ) : null}
      </div>
    </div>
  );
}
