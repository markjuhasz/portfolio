import Link from "next/link";
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Braces, Users } from "lucide-react";

import { cn } from "@web/lib/utils";

type Coding = {
  totalChunkCount: number;
  codedChunkCount: number;
  interviewsWithCodingCount: number;
};

type Props = {
  base: string;
  coding: Coding;
  totalInterviewCount: number;
};

function Tile({
  href,
  icon: Icon,
  label,
  valueLine,
  className
}: {
  href: string;
  icon: LucideIcon;
  label: string;
  valueLine: ReactNode;
  className?: string;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "group flex flex-col justify-between rounded-lg bg-card/50 p-3 ring-1 ring-border/25 transition-colors hover:bg-muted/35 hover:ring-border/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
        className
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="rounded-md bg-background/40 p-1.5 text-foreground/85 ring-1 ring-border/20 group-hover:text-foreground">
          <Icon className="size-4" aria-hidden />
        </div>
      </div>
      <div className="mt-3">
        <div className="text-2xl font-semibold tabular-nums tracking-tight text-foreground">
          {valueLine}
        </div>
        <div className="mt-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
          {label}
        </div>
      </div>
    </Link>
  );
}

export function OverviewMetricTiles({ base, coding, totalInterviewCount }: Props) {
  const interviewDenom = Math.max(totalInterviewCount, 0);

  return (
    <div className="grid grid-cols-2 gap-3">
      <Tile
        href={`${base}/reports/chunk-code-heatmap`}
        icon={Braces}
        label="Coded chunks"
        valueLine={
          <>
            {coding.codedChunkCount}
            <span className="text-base font-normal text-muted-foreground">
              {" "}
              / {coding.totalChunkCount}
            </span>
          </>
        }
      />
      <Tile
        href={`${base}/reports/overview`}
        icon={Users}
        label="Interviews coded"
        valueLine={
          <>
            {coding.interviewsWithCodingCount}
            <span className="text-base font-normal text-muted-foreground">
              {" "}
              / {interviewDenom}
            </span>
          </>
        }
      />
    </div>
  );
}
