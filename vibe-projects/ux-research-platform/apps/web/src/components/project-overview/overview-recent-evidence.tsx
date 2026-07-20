import Link from "next/link";

import type { RecentEvidenceItem } from "@web/lib/project-overview-data";
import { formatRelativeTimeShort } from "@web/lib/format-relative-time";

function hrefFor(row: RecentEvidenceItem, base: string): string {
  if (row.kind === "interview") return `${base}/interviews/${row.id}`;
  if (row.kind === "survey") return `${base}/collecting/evidence/surveys/${row.id}`;
  return `${base}/evidence/feedback/${row.id}`;
}

const kindLabel: Record<RecentEvidenceItem["kind"], string> = {
  interview: "Interview",
  survey: "Survey",
  feedback: "Feedback"
};

export function OverviewRecentEvidence({
  base,
  items
}: {
  base: string;
  items: RecentEvidenceItem[];
}) {
  return (
    <div className="rounded-lg bg-card/40 p-4 ring-1 ring-border/20">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        Recent evidence
      </h3>
      <p className="mt-0.5 text-[11px] text-muted-foreground">
        Latest interviews, feedback sessions, and surveys added to this project.
      </p>
      <div className="mt-3 space-y-0 rounded-md ring-1 ring-border/15">
        {items.length === 0 ? (
          <div className="px-3 py-6 text-center text-xs text-muted-foreground">
            No evidence yet. Add an interview, import feedback, or create a survey.
          </div>
        ) : (
          items.map(row => (
            <Link
              key={`${row.kind}-${row.id}`}
              href={hrefFor(row, base)}
              className="block border-b border-border/10 px-3 py-2.5 text-xs last:border-b-0 hover:bg-muted/35"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="min-w-0 flex-1 truncate font-medium text-foreground">
                  {row.title}
                </span>
                <time
                  dateTime={row.createdAt.toISOString()}
                  className="shrink-0 text-[11px] text-muted-foreground"
                >
                  {formatRelativeTimeShort(row.createdAt)}
                </time>
              </div>
              <div className="mt-1">
                <span className="rounded bg-muted/45 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-foreground/80">
                  {kindLabel[row.kind]}
                </span>
              </div>
            </Link>
          ))
        )}
      </div>
    </div>
  );
}
