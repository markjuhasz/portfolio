"use client";

import * as React from "react";

import { cn } from "@web/lib/utils";
import { sourceHref, type SourceRef } from "@web/lib/source-links";

import { SourceLink } from "./source-link";

function refKey(r: SourceRef): string {
  if (r.kind === "highlight") {
    const i = r.interviewId ?? "";
    const f = r.feedbackItemId ?? "";
    return `${r.kind}:${r.id}:${i}:${f}`;
  }
  return `${r.kind}:${r.id}`;
}

function dedupeRefs(refs: SourceRef[]): SourceRef[] {
  const seen = new Set<string>();
  const out: SourceRef[] = [];
  for (const r of refs) {
    const k = refKey(r);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(r);
  }
  return out;
}

export type SourceListProps = {
  spaceId: string;
  projectId: string;
  refs: SourceRef[];
  /** Max chips before "+N more" */
  max?: number;
  className?: string;
  emptyMessage?: string;
};

export function SourceList({
  spaceId,
  projectId,
  refs,
  max = 12,
  className,
  emptyMessage = "No linked evidence"
}: SourceListProps) {
  const resolved = React.useMemo(() => {
    return dedupeRefs(refs).filter((r) => sourceHref(spaceId, projectId, r) != null);
  }, [refs, spaceId, projectId]);

  const [expanded, setExpanded] = React.useState(false);
  const visible = expanded ? resolved : resolved.slice(0, max);
  const hiddenCount = expanded ? 0 : Math.max(0, resolved.length - max);

  if (resolved.length === 0) {
    return (
      <p className={cn("text-xs text-muted-foreground", className)} data-testid="source-list-empty">
        {emptyMessage}
      </p>
    );
  }

  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)}>
      {visible.map((r) => (
        <SourceLink key={refKey(r)} spaceId={spaceId} projectId={projectId} sourceRef={r} />
      ))}
      {hiddenCount > 0 && !expanded ? (
        <button
          type="button"
          className="rounded-md bg-muted/30 px-2 py-1 text-[11px] text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          onClick={() => setExpanded(true)}
        >
          +{hiddenCount} more
        </button>
      ) : null}
    </div>
  );
}
