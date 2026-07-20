import Link from "next/link";

import type { RecentSynthesisRunRow } from "@web/lib/project-overview-data";
import { formatRelativeTimeShort } from "@web/lib/format-relative-time";

function synthHref(base: string, row: RecentSynthesisRunRow): string {
  if (row.hasWorkflow) return `${base}/synthesis/workbench-pro`;
  return `${base}/synthesis?jobId=${encodeURIComponent(row.id)}`;
}

export function OverviewOutcomesLists({
  base,
  observations,
  recommendations,
  synthesisRuns
}: {
  base: string;
  observations: { id: string; name: string; summary: string | null }[];
  recommendations: { id: string; title: string; description: string | null }[];
  synthesisRuns: RecentSynthesisRunRow[];
}) {
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <div className="rounded-lg bg-card/40 p-4 ring-1 ring-border/20">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Observations
          </h3>
          <Link
            href={`${base}/outcomes/observations`}
            className="text-[11px] font-medium text-primary hover:underline"
          >
            View all
          </Link>
        </div>
        <div className="mt-3 space-y-0 rounded-md ring-1 ring-border/15">
          {observations.length === 0 ? (
            <div className="px-3 py-4 text-xs text-muted-foreground">No observations yet.</div>
          ) : (
            observations.map(obs => (
              <Link
                key={obs.id}
                href={`${base}/observations/${obs.id}`}
                className="block border-b border-border/10 px-3 py-2.5 text-xs last:border-b-0 hover:bg-muted/35"
              >
                <div className="font-medium text-foreground">{obs.name}</div>
                {obs.summary ? (
                  <div className="mt-1 line-clamp-2 text-muted-foreground">{obs.summary}</div>
                ) : null}
              </Link>
            ))
          )}
        </div>
      </div>

      <div className="rounded-lg bg-card/40 p-4 ring-1 ring-border/20">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Recommendations
          </h3>
          <Link
            href={`${base}/outcomes/recommendations`}
            className="text-[11px] font-medium text-primary hover:underline"
          >
            View all
          </Link>
        </div>
        <div className="mt-3 space-y-0 rounded-md ring-1 ring-border/15">
          {recommendations.length === 0 ? (
            <div className="px-3 py-4 text-xs text-muted-foreground">No recommendations yet.</div>
          ) : (
            recommendations.map(item => (
              <Link
                key={item.id}
                href={`${base}/outcomes/recommendations/${item.id}`}
                className="block border-b border-border/10 px-3 py-2.5 text-xs last:border-b-0 hover:bg-muted/35"
              >
                <div className="font-medium text-foreground">{item.title}</div>
                {item.description ? (
                  <div className="mt-1 line-clamp-2 text-muted-foreground">{item.description}</div>
                ) : null}
              </Link>
            ))
          )}
        </div>
      </div>

      <div className="rounded-lg bg-card/40 p-4 ring-1 ring-border/20">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Recent synthesis
          </h3>
          <Link
            href={`${base}/synthesis`}
            className="text-[11px] font-medium text-primary hover:underline"
          >
            Open
          </Link>
        </div>
        <div className="mt-3 space-y-0 rounded-md ring-1 ring-border/15">
          {synthesisRuns.length === 0 ? (
            <div className="px-3 py-4 text-xs text-muted-foreground">No synthesis runs yet.</div>
          ) : (
            synthesisRuns.map(row => (
              <Link
                key={row.id}
                href={synthHref(base, row)}
                className="block border-b border-border/10 px-3 py-2.5 text-xs last:border-b-0 hover:bg-muted/35"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium text-foreground">{row.outputType}</span>
                  <span className="text-[11px] text-muted-foreground">{row.status}</span>
                </div>
                <div className="mt-0.5 text-[11px] text-muted-foreground">
                  <time dateTime={row.createdAt.toISOString()}>
                    {formatRelativeTimeShort(row.createdAt)}
                  </time>
                </div>
              </Link>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
