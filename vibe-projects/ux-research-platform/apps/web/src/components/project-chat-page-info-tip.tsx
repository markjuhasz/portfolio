"use client";

import { Info } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@web/components/ui/tooltip";

export function ProjectChatPageInfoTip() {
  return (
    <Tooltip>
      <TooltipTrigger
        type="button"
        aria-label="How project chat retrieval and sources work"
        onClick={e => {
          e.preventDefault();
          e.stopPropagation();
        }}
        className="inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
      >
        <Info className="size-4" aria-hidden />
      </TooltipTrigger>
      <TooltipContent className="max-w-sm text-xs leading-snug" side="bottom">
        Ask questions about this project using OpenViking retrieval scoped to project
        resources. Hover citation pills for a quick carousel; the sources drawer covers
        the page and scrolls on its own.
      </TooltipContent>
    </Tooltip>
  );
}
