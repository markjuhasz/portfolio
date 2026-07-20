"use client";

const TrashIcon = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className="text-red-400 hover:text-red-300"
  >
    <path d="M3 6h18" />
    <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
    <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
    <line x1="10" x2="10" y1="11" y2="17" />
    <line x1="14" x2="14" y1="11" y2="17" />
  </svg>
);

type HighlightItem = {
  id: string;
  quoteText: string;
  createdAt: Date | string;
};

type Props = {
  highlights: HighlightItem[];
  spaceId: string;
  projectId: string;
  interviewId?: string;
  /** When set, delete forms post `feedbackItemId` instead of `interviewId` (feedback sessions). */
  feedbackItemId?: string;
  deleteHighlight: (formData: FormData) => Promise<void>;
  onHoverHighlight: (id: string | null) => void;
  onClickHighlight: (id: string) => void;
  activeHighlightId: string | null;
  hoveredHighlightId: string | null;
  isEditMode: boolean;
};

export function InterviewHighlightsList({
  highlights,
  spaceId,
  projectId,
  interviewId,
  feedbackItemId,
  deleteHighlight,
  onHoverHighlight,
  onClickHighlight,
  activeHighlightId,
  hoveredHighlightId,
  isEditMode
}: Props) {
  const sourceLabel = feedbackItemId ? "feedback text" : "transcript";
  return (
    <div className="rounded-md border border-border/40 bg-card/40 text-xs">
      {highlights.map((h) => {
        const isActive = activeHighlightId === h.id;
        const isHoverPreview = hoveredHighlightId === h.id && !isActive;
        return (
        <div
          key={h.id}
          id={`highlight-${h.id}`}
          className={`flex items-start justify-between gap-2 border-b border-border/40 px-3 py-2 last:border-b-0 scroll-mt-24 hover:bg-muted/60 ${
            isActive ? "bg-muted" : ""
          } ${isHoverPreview ? "bg-violet-950/15 ring-1 ring-inset ring-violet-500/35" : ""}`}
          onMouseEnter={() => onHoverHighlight(h.id)}
          onMouseLeave={() => onHoverHighlight(null)}
          onClick={() => onClickHighlight(h.id)}
        >
          <div className="min-w-0 flex-1">
            <div className="text-foreground">{h.quoteText}</div>
            <div className="mt-1 text-muted-foreground">
              {typeof h.createdAt === "string"
                ? h.createdAt.slice(0, 16)
                : h.createdAt.toISOString().slice(0, 16)}
            </div>
          </div>
          {isEditMode && (
            <form
              action={deleteHighlight}
              className="shrink-0"
              onClick={(e) => e.stopPropagation()}
            >
              <input type="hidden" name="highlightId" value={h.id} />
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
                title="Remove highlight"
                aria-label="Remove highlight"
              >
                <TrashIcon />
              </button>
            </form>
          )}
        </div>
        );
      })}
      {highlights.length === 0 && (
        <div className="px-3 py-4 text-muted-foreground">
          No highlights yet. Select text in the {sourceLabel} and click “Add highlight from selection”.
        </div>
      )}
    </div>
  );
}
