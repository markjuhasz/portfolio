import { LinkSidePanel } from "@web/components/link-side-panel";
import { SourceLink } from "@web/components/source-links";
import { linkHighlightsToDeliverable } from "./deliverable-link-actions";

export type DeliverableHighlightRow = {
  id: string;
  quoteText: string;
  interviewId?: string | null;
  transcriptSegmentId?: string | null;
  interviewTitle?: string | null;
};

type DeliverableQuotePanelProps = {
  spaceId: string;
  projectId: string;
  toEntityType: string;
  toEntityId: string;
  revalidatePath: string;
  linkedHighlights: DeliverableHighlightRow[];
  allProjectHighlights: DeliverableHighlightRow[];
  panelTitle: string;
  panelDescription?: string;
};

export function DeliverableQuotePanel({
  spaceId,
  projectId,
  toEntityType,
  toEntityId,
  revalidatePath,
  linkedHighlights,
  allProjectHighlights,
  panelTitle,
  panelDescription = "Select quotes to connect as supporting evidence."
}: DeliverableQuotePanelProps) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Quotes
        </h2>
        <LinkSidePanel title={panelTitle} description={panelDescription}>
          <form action={linkHighlightsToDeliverable} className="space-y-2">
            <input type="hidden" name="spaceId" value={spaceId} />
            <input type="hidden" name="projectId" value={projectId} />
            <input type="hidden" name="toEntityType" value={toEntityType} />
            <input type="hidden" name="toEntityId" value={toEntityId} />
            <input type="hidden" name="revalidatePath" value={revalidatePath} />
            <div className="max-h-64 space-y-1 overflow-y-auto rounded border border-border/40 bg-background/40 p-2">
              {allProjectHighlights.length === 0 && (
                <div className="text-[11px] text-muted-foreground">
                  No quotes in this project yet.
                </div>
              )}
              {allProjectHighlights.map(h => (
                <label
                  key={h.id}
                  className="flex items-start gap-2 rounded px-1 py-0.5 hover:bg-muted/60"
                >
                  <input
                    type="checkbox"
                    name="highlightId"
                    value={h.id}
                    className="mt-0.5 h-3 w-3 rounded border-border/55 bg-background text-foreground"
                  />
                  <span className="text-[11px] text-foreground line-clamp-2">
                    &ldquo;{h.quoteText}&rdquo;
                    {h.interviewTitle ? (
                      <span className="mt-0.5 block text-[10px] text-muted-foreground">
                        {h.interviewTitle}
                      </span>
                    ) : null}
                  </span>
                </label>
              ))}
            </div>
            <button
              type="submit"
              className="inline-flex w-full items-center justify-center rounded bg-emerald-500 px-3 py-1 text-[11px] font-medium text-white hover:bg-emerald-400"
            >
              Link selected quotes
            </button>
          </form>
        </LinkSidePanel>
      </div>
      <div className="rounded-md border border-border/40 bg-card/40">
        {linkedHighlights.length === 0 && (
          <div className="px-3 py-4 text-xs text-muted-foreground">
            No linked quotes yet.
          </div>
        )}
        {linkedHighlights.map(h => {
          const interviewId = h.interviewId?.trim() || undefined;
          return (
            <div
              key={h.id}
              className="border-b border-border/40 px-3 py-2 text-xs text-foreground/90 last:border-b-0"
            >
              <p>&ldquo;{h.quoteText}&rdquo;</p>
              {interviewId ? (
                <div className="mt-2 flex flex-wrap gap-2">
                  <SourceLink
                    spaceId={spaceId}
                    projectId={projectId}
                    sourceRef={{
                      kind: "highlight",
                      id: h.id,
                      interviewId,
                      label: h.interviewTitle ?? undefined
                    }}
                  >
                    {h.interviewTitle ?? "Interview"}
                  </SourceLink>
                </div>
              ) : (
                <p className="mt-1 text-[10px] text-muted-foreground">
                  No interview linked for this quote.
                </p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
