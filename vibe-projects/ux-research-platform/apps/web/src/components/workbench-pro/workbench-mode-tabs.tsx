"use client";

import Link from "next/link";
import { cn } from "@web/lib/utils";

type Mode = "standard" | "advanced";

type Props = {
  spaceId: string;
  projectId: string;
  mode: Mode;
};

export function WorkbenchModeTabs({ spaceId, projectId, mode }: Props) {
  const base = `/spaces/${spaceId}/projects/${projectId}`;
  return (
    <div
      className="inline-flex rounded-md border border-border/50 bg-background/60 p-0.5 text-xs"
      role="tablist"
      aria-label="Workbench mode"
    >
      <Link
        href={`${base}/synthesis`}
        className={cn(
          "rounded px-3 py-1.5 font-medium transition-colors",
          mode === "standard"
            ? "bg-muted text-foreground"
            : "text-muted-foreground hover:text-foreground"
        )}
        role="tab"
        aria-selected={mode === "standard"}
      >
        Standard
      </Link>
      <Link
        href={`${base}/synthesis/workbench-pro`}
        className={cn(
          "rounded px-3 py-1.5 font-medium transition-colors",
          mode === "advanced"
            ? "bg-muted text-foreground"
            : "text-muted-foreground hover:text-foreground"
        )}
        role="tab"
        aria-selected={mode === "advanced"}
      >
        Advanced
      </Link>
    </div>
  );
}
