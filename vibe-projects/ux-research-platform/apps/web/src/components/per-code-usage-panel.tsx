"use client";

import { useMemo, useState } from "react";
import type { CodingVizCode } from "@web/lib/coding-viz-data";
import { cn } from "@web/lib/utils";

type Props = {
  codes: CodingVizCode[];
  /** Plain object so props are serializable from RSC parents. */
  usageByCode: Record<string, number>;
  /** When nested (e.g. under the coding matrix), skip the outer bordered section. */
  embedded?: boolean;
};

const DIM = 0.4;

function formatUsageValue(n: number): string {
  if (!Number.isFinite(n) || n === 0) return "0";
  if (Number.isInteger(n)) return String(n);
  return n.toFixed(2);
}

export function PerCodeUsagePanel({ codes, usageByCode, embedded }: Props) {
  const [chipHoverId, setChipHoverId] = useState<string | null>(null);

  const maxUsage = useMemo(
    () => Math.max(1, ...codes.map(c => usageByCode[c.id] ?? 0)),
    [codes, usageByCode]
  );

  const byUsageDesc = useMemo(
    () =>
      [...codes].sort(
        (a, b) => (usageByCode[b.id] ?? 0) - (usageByCode[a.id] ?? 0)
      ),
    [codes, usageByCode]
  );

  const inner = (
    <>
      <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        Per-code usage
      </h2>

      <div className="mb-5 space-y-2">
        {byUsageDesc.map(c => {
          const count = usageByCode[c.id] ?? 0;
          const pct = maxUsage > 0 ? Math.round((count / maxUsage) * 100) : 0;
          const focused =
            chipHoverId == null || c.id === chipHoverId;
          return (
            <div
              key={c.id}
              className="flex items-center gap-3 text-xs transition-opacity duration-200"
              style={{ opacity: focused ? 1 : DIM }}
            >
              <span
                className="w-[min(28%,12rem)] shrink-0 truncate font-medium text-foreground/90"
                title={c.description ?? c.label}
              >
                {c.label}
              </span>
              <div className="relative h-6 min-w-0 flex-1 overflow-hidden rounded-md bg-muted/25">
                <div
                  className="h-full min-w-0 rounded-md bg-primary/45 transition-[width] duration-300"
                  style={{ width: `${pct}%` }}
                  role="presentation"
                />
              </div>
              <span className="w-10 shrink-0 text-right tabular-nums text-muted-foreground">
                {formatUsageValue(count)}
              </span>
            </div>
          );
        })}
      </div>

      <h3 className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground/80">
        All codes (codebook order)
      </h3>
      <div className="flex flex-wrap gap-2">
        {codes.map(c => (
            <button
              key={c.id}
              type="button"
              className={cn(
                "rounded border border-border/50 bg-background/60 px-2 py-1 text-left text-[11px] text-foreground/90",
                "hover:bg-background/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
              )}
              title={c.description ?? c.label}
              onMouseEnter={() => setChipHoverId(c.id)}
              onMouseLeave={() => setChipHoverId(null)}
              onFocus={() => setChipHoverId(c.id)}
              onBlur={() => setChipHoverId(null)}
            >
              <span className="font-medium text-foreground">{c.label}</span>{" "}
              <span className="text-muted-foreground">
                {formatUsageValue(usageByCode[c.id] ?? 0)}
              </span>
            </button>
        ))}
      </div>
    </>
  );

  if (embedded) {
    return <>{inner}</>;
  }

  return (
    <section className="rounded-md border border-border/40 bg-card/30 p-4">{inner}</section>
  );
}
