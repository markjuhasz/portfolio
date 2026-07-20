import Link from "next/link";

import type { CollectingCalendarRow } from "@web/lib/project-overview-data";

function formatUpcoming(at: Date, nowMs = Date.now()): string {
  const ms = at.getTime() - nowMs;
  if (ms < 0) {
    return at.toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    });
  }
  const min = Math.floor(ms / 60_000);
  if (min < 60) return `in ${min}m`;
  const h = Math.floor(min / 60);
  if (h < 48) return `in ${h}h`;
  const d = Math.floor(h / 24);
  if (d < 14) return `in ${d}d`;
  return at.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function hrefFor(row: CollectingCalendarRow, base: string): string {
  if (row.kind === "interview") return `${base}/interviews/${row.id}`;
  if (row.kind === "survey") return `${base}/collecting/evidence/surveys/${row.id}`;
  return `${base}/evidence/feedback/${row.id}`;
}

const kindLabel: Record<CollectingCalendarRow["kind"], string> = {
  interview: "Interview",
  survey: "Survey",
  feedback: "Feedback"
};

export function OverviewCollectingCalendar({
  base,
  rows
}: {
  base: string;
  rows: CollectingCalendarRow[];
}) {
  return (
    <div className="rounded-lg bg-card/40 p-4 ring-1 ring-border/20">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Upcoming
          </h3>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            Next 30 days · interviews, survey deadlines, feedback sessions
          </p>
        </div>
      </div>
      <div className="mt-3 space-y-0 rounded-md ring-1 ring-border/15">
        {rows.length === 0 ? (
          <div className="px-3 py-6 text-center text-xs text-muted-foreground">
            No scheduled items. Add interview times, survey{" "}
            <span className="whitespace-nowrap">close dates</span>, or feedback session times.
          </div>
        ) : (
          rows.map(row => (
            <Link
              key={`${row.kind}-${row.id}`}
              href={hrefFor(row, base)}
              className="block border-b border-border/10 px-3 py-2.5 text-xs last:border-b-0 hover:bg-muted/35"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium text-foreground">{row.label}</span>
                <time
                  dateTime={row.at.toISOString()}
                  className="shrink-0 tabular-nums text-[11px] text-muted-foreground"
                >
                  {formatUpcoming(row.at)}
                </time>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <span className="rounded bg-muted/50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-foreground/85">
                  {kindLabel[row.kind]}
                </span>
                {row.sublabel ? (
                  <span className="text-[11px] text-muted-foreground">{row.sublabel}</span>
                ) : null}
              </div>
            </Link>
          ))
        )}
      </div>
    </div>
  );
}
