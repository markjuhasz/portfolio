"use client";

import { Info } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@web/components/ui/tooltip";

export function ProjectMapLinkingInfoTip() {
  return (
    <Tooltip>
      <TooltipTrigger
        type="button"
        aria-label="How linking works on the map"
        onClick={e => {
          e.preventDefault();
          e.stopPropagation();
        }}
        className="inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
      >
        <Info className="size-4" aria-hidden />
      </TooltipTrigger>
      <TooltipContent className="max-w-xs text-xs leading-snug" side="bottom">
        Link evidence to observations from the side panel when a card is selected (chunks,
        highlights, manual evidence, survey evidence, including grouped rows).
      </TooltipContent>
    </Tooltip>
  );
}
