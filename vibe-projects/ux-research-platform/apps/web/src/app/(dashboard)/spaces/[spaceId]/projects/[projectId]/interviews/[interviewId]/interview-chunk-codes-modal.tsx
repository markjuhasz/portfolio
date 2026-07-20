"use client";

import { useEffect, useMemo, useState } from "react";
import { ChunkCodeAssignmentsPanel, type ChunkAssignmentRow } from "@web/components/chunk-code-assignments-panel";

type ChunkRow = {
  id: string;
  text: string;
  assignments: { codeId: string; label: string; confidence: number | null }[];
};

type Props = {
  open: boolean;
  onClose: () => void;
  projectId: string;
  spaceId: string;
  chunk: ChunkRow | null;
  projectCodes: Array<{ id: string; label: string }>;
  codebookOptions: Array<{ id: string; name: string }>;
};

export function InterviewChunkCodesModal({
  open,
  onClose,
  projectId,
  spaceId,
  chunk,
  projectCodes,
  codebookOptions
}: Props) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [assignments, setAssignments] = useState<ChunkAssignmentRow[] | null>(null);

  const initialFallback = useMemo<ChunkAssignmentRow[]>(() => {
    if (!chunk) return [];
    return chunk.assignments.map((a) => ({
      codeId: a.codeId,
      label: a.label,
      confidence: a.confidence,
      source: "manual"
    }));
  }, [chunk]);

  useEffect(() => {
    if (!open || !chunk) return;
    const chunkId = chunk.id;
    let cancelled = false;

    async function load() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(
          `/api/v1/projects/${encodeURIComponent(projectId)}/chunks/${encodeURIComponent(chunkId)}/assignments`
        );
        const j = (await res.json().catch(() => null)) as
          | { error?: string; assignments?: ChunkAssignmentRow[] }
          | null;
        if (!res.ok) {
          if (!cancelled) setError(j?.error ?? "Could not load assignments");
          return;
        }
        if (!cancelled) setAssignments(j?.assignments ?? []);
      } catch {
        if (!cancelled) setError("Could not load assignments");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    setAssignments(null);
    load();
    return () => {
      cancelled = true;
    };
  }, [open, chunk?.id, projectId]);

  if (!open || !chunk) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto overflow-x-hidden py-4 sm:py-8">
      <button
        type="button"
        aria-label="Close"
        className="fixed inset-0 bg-black/50"
        onClick={() => onClose()}
      />
      <div className="relative z-10 my-auto flex w-full max-w-[min(68rem,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-lg border border-border/60 bg-card shadow-lg">
        <div className="shrink-0 border-b border-border/40 px-6 py-4">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="truncate text-base font-semibold tracking-tight text-foreground">
                Edit chunk codes
              </h2>
              <p className="mt-1 text-xs text-muted-foreground">
                Add, remove, or adjust codes for this chunk.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded border border-border/55 px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
            >
              Close
            </button>
          </div>
        </div>

        <div className="grid min-h-0 grid-cols-1 gap-4 p-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <section className="min-h-0">
            <h3 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Chunk text (select to use “Use selection”)
            </h3>
            <div className="mt-2 max-h-[min(44vh,28rem)] overflow-y-auto rounded-md border border-border/40 bg-muted/15 px-4 py-3 text-sm leading-relaxed text-foreground/90">
              {chunk.text}
            </div>
          </section>

          <section className="min-h-0">
            {error && <p className="mb-2 text-[11px] text-red-400">{error}</p>}
            {loading && (
              <p className="mb-2 text-[11px] text-muted-foreground">Loading assignments…</p>
            )}
            <ChunkCodeAssignmentsPanel
              projectId={projectId}
              spaceId={spaceId}
              chunkId={chunk.id}
              initialAssignments={assignments ?? initialFallback}
              projectCodes={projectCodes}
              codebookOptions={codebookOptions}
            />
          </section>
        </div>
      </div>
    </div>
  );
}

