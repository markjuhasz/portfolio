"use client";

import {
  useCallback,
  useId,
  useState,
  type ComponentProps,
  type RefObject
} from "react";
import {
  ChevronDown,
  Map,
  Maximize2,
  Minimize2,
  Plus,
  Scan
} from "lucide-react";
import { Popover } from "@base-ui/react/popover";
import { useReactFlow, useStore } from "@xyflow/react";
import { Button, buttonVariants } from "@web/components/ui/button";
import { Input } from "@web/components/ui/input";
import { cn } from "@web/lib/utils";

function ToolbarDivider() {
  return <div className="mx-0.5 h-6 w-px shrink-0 bg-border/35" aria-hidden />;
}

/** Toggled “on” (minimap, fullscreen) — violet tint reads clearly on dark and light. */
const toolbarPressedClasses =
  "bg-violet-500/20 text-foreground shadow-none ring-1 ring-violet-500/45 dark:bg-violet-400/16 dark:ring-violet-400/50";

/** Zoom trigger when the menu is open (same treatment as pressed icon buttons). */
const zoomTriggerOpenClasses =
  "data-[popup-open]:bg-violet-500/20 data-[popup-open]:text-foreground data-[popup-open]:shadow-none data-[popup-open]:ring-1 data-[popup-open]:ring-violet-500/45 dark:data-[popup-open]:bg-violet-400/16 dark:data-[popup-open]:ring-violet-400/50";

/** Shared toolbar control: hover, focus-visible, press, optional toggled “on” state. */
function ToolbarIconButton({
  className,
  pressed,
  ...props
}: ComponentProps<"button"> & { pressed?: boolean }) {
  return (
    <button
      type="button"
      className={cn(
        "inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-md border border-transparent",
        "text-foreground/90 transition-[color,transform,background-color,box-shadow] duration-150",
        "outline-none select-none",
        "hover:bg-muted/85 hover:text-foreground",
        "focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        "active:scale-[0.96] active:bg-muted",
        pressed && toolbarPressedClasses,
        className
      )}
      aria-pressed={pressed}
      {...props}
    />
  );
}

type Props = {
  onOpenNodeLibrary: () => void;
  minimapVisible: boolean;
  onToggleMinimap: () => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  /** Portal menus into this element in fullscreen so popups stay visible (body is behind the fullscreen layer). */
  menuPortalContainer?: RefObject<HTMLElement | null>;
};

export function WorkbenchCanvasToolbar({
  onOpenNodeLibrary,
  minimapVisible,
  onToggleMinimap,
  isFullscreen,
  onToggleFullscreen,
  menuPortalContainer
}: Props) {
  const { zoomIn, zoomOut, fitView, getViewport, setViewport } = useReactFlow();
  const zoom = useStore(s => s.transform[2]);
  const pct = Math.max(5, Math.min(500, Math.round(zoom * 100)));
  const [zoomInput, setZoomInput] = useState(String(pct));
  const zoomPopoverId = useId();

  const syncInputFromViewport = useCallback(() => {
    const z = getViewport().zoom;
    setZoomInput(String(Math.round(z * 100)));
  }, [getViewport]);

  const applyZoomPercent = useCallback(() => {
    const n = parseFloat(zoomInput.replace("%", "").trim());
    if (!Number.isFinite(n) || n < 5 || n > 500) return;
    const vp = getViewport();
    setViewport({ ...vp, zoom: n / 100 }, { duration: 200 });
  }, [getViewport, setViewport, zoomInput]);

  return (
    <div className="w-max max-w-[calc(100vw-1.5rem)]">
      <div
        data-workbench-toolbar
        className="flex items-center gap-0.5 rounded-lg border border-border/50 bg-card/95 px-1 py-1 shadow-md backdrop-blur-sm"
      >
        <ToolbarIconButton
          aria-label="Add node"
          onClick={onOpenNodeLibrary}
        >
          <Plus className="h-4 w-4" />
        </ToolbarIconButton>

        <ToolbarDivider />

        <ToolbarIconButton
          aria-label="Fit view"
          onClick={() => fitView({ padding: 0.2, duration: 200 })}
        >
          <Scan className="h-4 w-4" />
        </ToolbarIconButton>

        <ToolbarDivider />

        <Popover.Root
          onOpenChange={(open: boolean) => {
            if (open) syncInputFromViewport();
          }}
        >
          <Popover.Trigger
            type="button"
            className={cn(
              buttonVariants({ variant: "ghost", size: "sm" }),
              "h-9 gap-1 rounded-md px-2.5 text-xs font-medium text-foreground/90",
              "transition-[color,transform,background-color,box-shadow] duration-150",
              "hover:bg-muted/85 hover:text-foreground",
              "focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-offset-2 focus-visible:ring-offset-background",
              "active:scale-[0.98] active:bg-muted",
              zoomTriggerOpenClasses
            )}
            aria-label="Zoom"
            aria-haspopup="dialog"
            aria-controls={zoomPopoverId}
          >
            <span className="tabular-nums">{pct}%</span>
            <ChevronDown className="h-3.5 w-3.5 opacity-70" />
          </Popover.Trigger>
          <Popover.Portal container={menuPortalContainer}>
            <Popover.Positioner
              side="top"
              sideOffset={8}
              align="center"
              className="isolate z-[100] outline-none"
            >
              <Popover.Popup
                id={zoomPopoverId}
                initialFocus={false}
                className={cn(
                  "z-[100] min-w-[220px] rounded-md border border-border/50 bg-popover/95 p-1 text-popover-foreground shadow-md backdrop-blur-xl outline-none",
                  "origin-(--transform-origin) duration-100 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95"
                )}
              >
                <button
                  type="button"
                  className="flex w-full min-w-[200px] cursor-pointer items-center justify-between gap-4 rounded-md px-2 py-1.5 text-left text-xs text-foreground outline-none hover:bg-accent/80 focus-visible:bg-accent/80 focus-visible:ring-2 focus-visible:ring-ring/40"
                  onClick={() => zoomIn({ duration: 200 })}
                >
                  <span>Zoom in</span>
                  <span className="shrink-0 text-[10px] text-muted-foreground">
                    Alt +
                  </span>
                </button>
                <button
                  type="button"
                  className="flex w-full min-w-[200px] cursor-pointer items-center justify-between gap-4 rounded-md px-2 py-1.5 text-left text-xs text-foreground outline-none hover:bg-accent/80 focus-visible:bg-accent/80 focus-visible:ring-2 focus-visible:ring-ring/40"
                  onClick={() => zoomOut({ duration: 200 })}
                >
                  <span>Zoom out</span>
                  <span className="shrink-0 text-[10px] text-muted-foreground">
                    Alt −
                  </span>
                </button>
                <button
                  type="button"
                  className="flex w-full min-w-[200px] cursor-pointer items-center justify-between gap-4 rounded-md px-2 py-1.5 text-left text-xs text-foreground outline-none hover:bg-accent/80 focus-visible:bg-accent/80 focus-visible:ring-2 focus-visible:ring-ring/40"
                  onClick={() => fitView({ padding: 0.2, duration: 200 })}
                >
                  <span>Zoom to fit</span>
                  <span className="shrink-0 text-[10px] text-muted-foreground">
                    .
                  </span>
                </button>
                <div className="mt-1 border-t border-border/30 px-1.5 pt-2 pb-1">
                  <div className="flex items-center gap-1">
                    <Input
                      type="text"
                      inputMode="numeric"
                      value={zoomInput}
                      onChange={e => setZoomInput(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          applyZoomPercent();
                        }
                      }}
                      className="h-8 flex-1 border border-border/50 bg-background text-xs"
                      aria-label="Zoom percent"
                    />
                    <span className="text-xs text-muted-foreground">%</span>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="mt-2 h-7 w-full text-xs transition-colors hover:bg-muted/60 active:scale-[0.99]"
                    onClick={applyZoomPercent}
                  >
                    Apply
                  </Button>
                </div>
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>

        <ToolbarDivider />

        <ToolbarIconButton
          aria-label={minimapVisible ? "Hide minimap" : "Show minimap"}
          pressed={minimapVisible}
          onClick={onToggleMinimap}
        >
          <Map className="h-4 w-4" />
        </ToolbarIconButton>

        <ToolbarDivider />

        <ToolbarIconButton
          aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
          pressed={isFullscreen}
          onClick={onToggleFullscreen}
        >
          {isFullscreen ? (
            <Minimize2 className="h-4 w-4" />
          ) : (
            <Maximize2 className="h-4 w-4" />
          )}
        </ToolbarIconButton>
      </div>
    </div>
  );
}
