"use client";

import { cleanEvidenceSurfaceText } from "@web/lib/evidence-text";

export type ChunkRow = {
  id: string;
  text: string;
  createdAt: Date | string;
  startCharIndex: number | null;
  endCharIndex: number | null;
  assignments: { codeId: string; label: string; confidence: number | null }[];
};

type Props = {
  chunks: ChunkRow[];
  spaceId: string;
  projectId: string;
  interviewId?: string;
  feedbackItemId?: string;
  deleteAnalysisChunk: (formData: FormData) => Promise<void>;
  onHoverChunk: (id: string | null) => void;
  onClickChunk: (id: string) => void;
  onEditChunkCodes?: (chunkId: string) => void;
  activeChunkId: string | null;
  hoveredChunkId: string | null;
  /** Same filter as transcript code chips; highlights badges that match the filter on each row. */
  selectedCodeIds: Set<string> | null;
  emptyDueToCodeFilter?: boolean;
  isEditMode: boolean;
};

function TrashIcon() {
  return (
    <svg className="size-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M3 6h18M8 6V4h8v2M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
    </svg>
  );
}

function PencilIcon() {
  return (
    <svg className="size-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z" />
    </svg>
  );
}

/** Compact display for assignment confidence (stored weight / score). */
function formatAssignmentConfidence(c: number): string {
  if (!Number.isFinite(c)) return "";
  if (Math.abs(c - Math.round(c)) < 1e-9) return String(Math.round(c));
  return c.toFixed(3).replace(/\.?0+$/, "") || "0";
}

export function InterviewChunksList({
  chunks,
  spaceId,
  projectId,
  interviewId,
  feedbackItemId,
  deleteAnalysisChunk,
  onHoverChunk,
  onClickChunk,
  onEditChunkCodes,
  activeChunkId,
  hoveredChunkId,
  selectedCodeIds,
  emptyDueToCodeFilter = false,
  isEditMode
}: Props) {
  const sourceLabel = feedbackItemId ? "feedback text" : "transcript";
  return (
    <div className="rounded-md border border-border/40 bg-card/40 text-xs">
      {chunks.map((ch) => {
        const cleaned = cleanEvidenceSurfaceText(ch.text);
        const preview = cleaned.slice(0, 200) + (cleaned.length > 200 ? "…" : "");
        const isActive = activeChunkId === ch.id;
        const isHoverPreview = hoveredChunkId === ch.id && !isActive;
        const codeFilterOn = selectedCodeIds !== null && selectedCodeIds.size > 0;

        return (
          <div
            key={ch.id}
            id={`chunk-${ch.id}`}
            className={`group relative flex scroll-mt-24 items-start justify-between gap-2 border-b border-border/40 px-3 py-2 last:border-b-0 hover:bg-muted/60 ${
              isActive ? "bg-muted" : ""
            } ${isHoverPreview ? "bg-violet-950/15 ring-1 ring-inset ring-violet-500/35" : ""}`}
            onMouseEnter={() => onHoverChunk(ch.id)}
            onMouseLeave={() => onHoverChunk(null)}
            onClick={() => onClickChunk(ch.id)}
          >
            <div className="min-w-0 flex-1">
              <div className="text-foreground line-clamp-3">{preview}</div>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <span className="shrink-0 text-[11px] text-muted-foreground">Codes:</span>
                {ch.assignments.length === 0 ? (
                  <span className="text-muted-foreground">—</span>
                ) : (
                  [...ch.assignments]
                    .sort((a, b) =>
                      a.label.localeCompare(b.label, undefined, { sensitivity: "base" })
                    )
                    .map((a) => {
                      const matchesFilter =
                        codeFilterOn && selectedCodeIds !== null && selectedCodeIds.has(a.codeId);
                      const dimmed = codeFilterOn && !matchesFilter;
                      return (
                        <span
                          key={a.codeId}
                          aria-label={
                            a.confidence != null
                              ? `${a.label}, confidence ${formatAssignmentConfidence(a.confidence)}`
                              : a.label
                          }
                          className={[
                            "inline-flex max-w-[min(100%,14rem)] items-baseline gap-0.5 rounded-full border px-2 py-0.5 text-xs transition-colors",
                            matchesFilter
                              ? "border-violet-500/80 bg-violet-950/50 text-violet-100"
                              : dimmed
                                ? "border-border/40 text-muted-foreground"
                                : "border-border/55 text-foreground/90"
                          ].join(" ")}
                        >
                          <span className="min-w-0 truncate">{a.label}</span>
                          {a.confidence != null ? (
                            <span className="shrink-0 tabular-nums opacity-90">
                              · {formatAssignmentConfidence(a.confidence)}
                            </span>
                          ) : null}
                        </span>
                      );
                    })
                )}
              </div>
            </div>

            {onEditChunkCodes && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onEditChunkCodes(ch.id);
                }}
                className="absolute bottom-2 right-2 inline-flex rounded border border-border/50 bg-background/70 p-1 text-muted-foreground opacity-0 shadow-sm backdrop-blur transition-opacity hover:bg-background hover:text-foreground group-hover:opacity-100"
                title="Edit codes"
                aria-label="Edit codes"
              >
                <PencilIcon />
              </button>
            )}

            {isEditMode && (
              <form
                action={deleteAnalysisChunk}
                className="shrink-0"
                onClick={e => e.stopPropagation()}
              >
                <input type="hidden" name="chunkId" value={ch.id} />
                <input type="hidden" name="spaceId" value={spaceId} />
                <input type="hidden" name="projectId" value={projectId} />
                {interviewId ? (
                  <input type="hidden" name="interviewId" value={interviewId} />
                ) : feedbackItemId ? (
                  <input type="hidden" name="feedbackItemId" value={feedbackItemId} />
                ) : null}
                <button
                  type="submit"
                  className="inline-flex rounded p-1 hover:bg-red-500/10"
                  title="Remove chunk"
                  aria-label="Remove chunk"
                >
                  <TrashIcon />
                </button>
              </form>
            )}
          </div>
        );
      })}
      {chunks.length === 0 && (
        <div className="px-3 py-4 text-muted-foreground">
          {emptyDueToCodeFilter ? (
            <p>
              No chunks match the selected code filter. Use “Show all codes” above the {sourceLabel} to see every chunk.
            </p>
          ) : (
            <p>
              No chunks yet. Select text in the {sourceLabel}, click “Add coded chunk from selection”, then type or search codes (unknown labels become new codes in the chosen codebook when you save).
            </p>
          )}
        </div>
      )}
    </div>
  );
}
