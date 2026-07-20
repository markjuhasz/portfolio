import Link from "next/link";

import type { TopCodeUsageRow } from "@web/lib/project-overview-data";

export function OverviewTopCodesBars({
  base,
  rows
}: {
  base: string;
  rows: TopCodeUsageRow[];
}) {
  const max = rows.reduce((m, r) => Math.max(m, r.count), 0) || 1;

  return (
    <div className="rounded-lg bg-card/40 p-4 ring-1 ring-border/20">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Top codes
          </h3>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            By assignment count (codebook codes).
          </p>
        </div>
        <Link
          href={`${base}/reports/chunk-code-heatmap`}
          className="text-[11px] font-medium text-primary hover:underline"
        >
          Heatmap
        </Link>
      </div>
      {rows.length === 0 ? (
        <p className="mt-4 text-xs text-muted-foreground">
          No coded assignments yet. Code chunks to see usage here.
        </p>
      ) : (
        <div
          className="mt-4 flex h-44 items-end justify-between gap-2 px-1"
          role="img"
          aria-label="Top five codes by assignment count"
        >
          {rows.map(row => {
            const barPx = Math.max(6, Math.round((row.count / max) * 120));
            return (
              <div
                key={row.codeId}
                className="flex min-w-0 flex-1 flex-col items-center justify-end gap-1"
              >
                <span className="text-[10px] font-medium tabular-nums text-foreground/90">
                  {row.count}
                </span>
                <div
                  className="w-full max-w-[2.5rem] rounded-t-sm bg-tertiary/35 ring-1 ring-tertiary/25"
                  style={{ height: barPx }}
                  title={`${row.label}: ${row.count}`}
                />
                <span
                  className="line-clamp-2 w-full text-center text-[10px] leading-tight text-muted-foreground"
                  title={row.label}
                >
                  {row.label}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
