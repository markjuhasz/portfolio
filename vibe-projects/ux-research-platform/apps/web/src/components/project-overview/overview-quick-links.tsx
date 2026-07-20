import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import {
  BarChart3,
  BookOpen,
  Brain,
  FolderOpen,
  LayoutList,
  Map,
  MessageSquareCode,
  PlayCircle,
  Sparkles
} from "lucide-react";

import { cn } from "@web/lib/utils";

type Item = {
  href: string;
  label: string;
  icon: LucideIcon;
};

export function OverviewQuickLinks({ base }: { base: string }) {
  const items: Item[] = [
    { href: `${base}/processing/coding`, label: "Coding", icon: MessageSquareCode },
    { href: `${base}/processing/codebook`, label: "Codebook", icon: BookOpen },
    { href: `${base}/processing/coding/chunks`, label: "Chunks", icon: LayoutList },
    { href: `${base}/themes`, label: "Themes", icon: Sparkles },
    { href: `${base}/reports/overview`, label: "Reports", icon: BarChart3 },
    { href: `${base}/reports/chunk-code-heatmap`, label: "Heatmap", icon: Brain },
    { href: `${base}/synthesis`, label: "Synthesis", icon: PlayCircle },
    { href: `${base}/discover/research-plans`, label: "Assets", icon: FolderOpen },
    { href: `${base}/project-map`, label: "Map", icon: Map }
  ];

  return (
    <div className="flex flex-wrap gap-2">
      {items.map(({ href, label, icon: Icon }) => (
        <Link
          key={href}
          href={href}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-md border border-border/30 bg-card/45 px-2.5 py-1.5 text-xs font-medium text-foreground/90",
            "ring-1 ring-transparent transition-colors hover:bg-muted/45 hover:ring-border/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
          )}
        >
          <Icon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
          {label}
        </Link>
      ))}
    </div>
  );
}
