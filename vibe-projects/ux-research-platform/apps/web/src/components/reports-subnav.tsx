"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@web/lib/utils";

type Props = {
  spaceId: string;
  projectId: string;
};

export function ReportsSubnav({ spaceId, projectId }: Props) {
  const pathname = usePathname();
  const base = `/spaces/${spaceId}/projects/${projectId}/reports`;

  const items = [
    { href: `${base}/overview`, label: "Overview" },
    { href: `${base}/chunk-code-heatmap`, label: "Chunk × code heatmap" }
  ] as const;

  return (
    <nav
      className="flex flex-wrap gap-1 rounded-lg border border-border/30 bg-card/25 p-1 text-sm"
      aria-label="Reports sections"
    >
      {items.map(({ href, label }) => {
        const active = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            className={cn(
              "rounded-md px-3 py-1.5 font-medium transition-colors",
              active
                ? "bg-background/80 text-foreground shadow-sm"
                : "text-muted-foreground hover:bg-background/50 hover:text-foreground"
            )}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
