"use client";

import { useMemo, useState } from "react";
import type { WorkflowRecommendationRow } from "@web/lib/workflow-recommendations";

type Props = {
  projectId: string;
  spaceId: string;
  synthesisJobId: string;
  workflowOutputNodeId: string;
  rows: WorkflowRecommendationRow[];
};

export function ApplyRecommendationsForm({
  projectId,
  spaceId,
  synthesisJobId,
  workflowOutputNodeId,
  rows
}: Props) {
  const [on, setOn] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(rows.map(r => [r.indexKey, true]))
  );

  const count = useMemo(() => rows.filter(r => on[r.indexKey]).length, [rows, on]);

  if (rows.length === 0) return null;

  return (
    <form
      action={`/api/v1/projects/${projectId}/synthesis/apply-recommendations`}
      method="post"
      className="space-y-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
          Save recommendations
        </h3>
        <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
          <span>
            Will save {count} of {rows.length}
          </span>
          <button
            type="submit"
            disabled={count === 0}
            className="rounded bg-emerald-500 px-2 py-1 text-[11px] font-medium text-white hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Save to project
          </button>
        </div>
      </div>
      <p className="text-[11px] text-muted-foreground">
        Persist draft recommendations to Outcomes. Uncheck any row to skip it. When the workflow used
        observation evidence, each saved row must include model-chosen{" "}
        <span className="font-mono text-foreground/80">observationIds</span> in the JSON (see raw
        output)—only those observations are linked.
      </p>
      <input type="hidden" name="spaceId" value={spaceId} />
      <input type="hidden" name="synthesisJobId" value={synthesisJobId} />
      <input type="hidden" name="workflowOutputNodeId" value={workflowOutputNodeId} />
      <div className="max-h-[min(40vh,360px)] space-y-2 overflow-y-auto rounded border border-border/40 bg-background/60 p-2">
        {rows.map(r => (
          <label
            key={r.indexKey}
            className="flex cursor-pointer items-start gap-2 rounded border border-border/40 bg-background/40 p-2 hover:bg-card/60"
          >
            <input
              type="checkbox"
              name="recommendationIndices"
              value={r.indexKey}
              checked={on[r.indexKey] ?? false}
              onChange={e =>
                setOn(prev => ({ ...prev, [r.indexKey]: e.target.checked }))
              }
              className="mt-0.5 h-3 w-3 rounded border-border/55 bg-background text-foreground"
            />
            <div className="min-w-0">
              <div className="text-xs font-medium text-foreground">{r.title}</div>
              {r.description && (
                <div className="mt-0.5 line-clamp-3 text-[11px] text-muted-foreground">{r.description}</div>
              )}
              {r.observationIds != null && r.observationIds.length > 0 ? (
                <div className="mt-1 text-[10px] text-muted-foreground">
                  Links to {r.observationIds.length} observation
                  {r.observationIds.length === 1 ? "" : "s"} (from model output)
                </div>
              ) : null}
            </div>
          </label>
        ))}
      </div>
    </form>
  );
}
