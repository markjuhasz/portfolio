"use client";

import { useState } from "react";

type LinkSidePanelProps = {
  triggerLabel?: string;
  title: string;
  description?: string;
  children?: React.ReactNode;
};

export function LinkSidePanel({
  triggerLabel = "+",
  title,
  description,
  children
}: LinkSidePanelProps) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-border/55 text-[11px] font-medium text-foreground hover:bg-muted hover:text-foreground"
        aria-label={title}
      >
        {triggerLabel}
      </button>
      {open && (
        <div className="fixed inset-0 z-40 flex">
          <button
            type="button"
            className="h-full flex-1 bg-background/60"
            onClick={() => setOpen(false)}
            aria-label="Close link panel"
          />
          <div className="relative h-full w-full max-w-md border-l border-border/40 bg-background/95 shadow-xl flex flex-col">
            <div className="flex items-center justify-between border-b border-border/40 px-4 py-3">
              <div>
                <h2 className="text-xs font-semibold uppercase tracking-wide text-foreground/90">
                  {title}
                </h2>
                {description && (
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    {description}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="inline-flex h-6 w-6 items-center justify-center rounded border border-border/50 text-xs text-foreground/90 hover:bg-muted"
                aria-label="Close"
              >
                ×
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3 text-xs text-foreground">
              {children}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

