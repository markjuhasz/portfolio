"use client";

import dynamic from "next/dynamic";

/**
 * React Flow must mount only on the client; `ssr: false` is only valid inside a Client Component.
 */
export const ProWorkbenchDynamic = dynamic(
  () =>
    import("./pro-workbench").then(m => ({
      default: m.ProWorkbench
    })),
  {
    ssr: false,
    loading: () => (
      <div className="rounded-md border border-border/40 bg-card/40 p-6 text-sm text-muted-foreground">
        Loading workbench…
      </div>
    )
  }
);
