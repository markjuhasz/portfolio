import Link from "next/link";

import type { RecentSynthesisRunRow } from "@web/lib/project-overview-data";
import { formatRelativeTimeShort } from "@web/lib/format-relative-time";

function runHref(base: string, row: RecentSynthesisRunRow): string {
  if (row.hasWorkflow) {
    return `${base}/synthesis/workbench-pro`;
  }
  return `${base}/synthesis?jobId=${encodeURIComponent(row.id)}`;
}

export function OverviewRecentSynthesisRuns({
  base,
  runs
}: {
  base: string;
  runs: RecentSynthesisRunRow[];
}) {
  return (
    <div className="rounded-lg bg-card/40 p-4 ring-1 ring-border/20">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Recent runs
          </h3>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            Workbench / Workbench Pro jobs queued recently.
          </p>
        </div>
        <Link
          href={`${base}/synthesis`}
          className="text-[11px] font-medium text-primary hover:underline"
        >
          Synthesis
        </Link>
      </div>
      <div className="mt-3 space-y-0 rounded-md ring-1 ring-border/15">
        {runs.length === 0 ? (
          <div className="px-3 py-5 text-center text-xs text-muted-foreground">
            No synthesis runs yet.
          </div>
        ) : (
          runs.map(row => (
            <Link
              key={row.id}
              href={runHref(base, row)}
              className="block border-b border-border/10 px-3 py-2.5 text-xs last:border-b-0 hover:bg-muted/35"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium text-foreground">{row.outputType}</span>
                <span className="text-[11px] text-muted-foreground">{row.status}</span>
              </div>
              <div className="mt-0.5 line-clamp-2 text-[11px] text-muted-foreground">
                {row.task}
              </div>
              <div className="mt-1 text-[11px] text-muted-foreground">
                <time dateTime={row.createdAt.toISOString()}>
                  {formatRelativeTimeShort(row.createdAt)}
                </time>
                {row.hasWorkflow ? (
                  <span className="ml-2 rounded bg-muted/50 px-1 py-0.5 text-[10px] uppercase">
                    Pro
                  </span>
                ) : null}
              </div>
            </Link>
          ))
        )}
      </div>
    </div>
  );
}
