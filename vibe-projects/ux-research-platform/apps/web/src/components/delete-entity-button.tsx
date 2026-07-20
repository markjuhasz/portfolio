"use client";

import { useState } from "react";

type Props = {
  action: string;
  method?: "DELETE" | "POST";
  label: string;
  confirmMessage: string;
  /** Full path after delete, e.g. /spaces/x/projects/y/themes */
  redirectTo: string;
};

type State = "idle" | "confirm" | "submitting" | "error";

export function DeleteEntityButton({
  action,
  method = "DELETE",
  label,
  confirmMessage,
  redirectTo
}: Props) {
  const [state, setState] = useState<State>("idle");
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    setError(null);
    setState("idle");
  };

  const runDelete = async () => {
    try {
      setState("submitting");
      setError(null);
      const res = await fetch(action, { method });
      if (!res.ok) {
        const j = await res.json().catch(() => null) as { error?: string } | null;
        setError(j?.error ?? "Delete failed.");
        setState("error");
        return;
      }
      if (typeof window !== "undefined") {
        window.location.href = redirectTo;
      }
    } catch {
      setError("Delete failed.");
      setState("error");
    }
  };

  const showModal =
    state === "confirm" ||
    state === "submitting" ||
    state === "error";

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setError(null);
          setState("confirm");
        }}
        className="rounded-full border border-red-500/70 px-3 py-1 text-xs font-medium text-red-300 hover:bg-red-500/10"
      >
        {label}
      </button>

      {showModal && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-background/70">
          <div className="w-full max-w-sm rounded-lg border border-border/50 bg-card p-4 shadow-xl">
            <h2 className="text-sm font-semibold text-foreground">
              {state === "error" ? "Delete failed" : "Confirm deletion"}
            </h2>
            <p className="mt-2 text-xs text-foreground/90">
              {state === "submitting"
                ? "Deleting…"
                : state === "error"
                  ? error ?? "Something went wrong."
                  : confirmMessage}
            </p>
            <div className="mt-4 flex justify-end gap-2 text-xs">
              {state === "confirm" && (
                <>
                  <button
                    type="button"
                    onClick={close}
                    className="rounded-full border border-border/55 px-3 py-1 text-foreground hover:bg-muted/90"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={runDelete}
                    className="rounded-full border border-red-500/80 bg-red-500/10 px-3 py-1 font-medium text-red-300 hover:bg-red-500/20"
                  >
                    Delete
                  </button>
                </>
              )}
              {state === "submitting" && (
                <span className="text-muted-foreground">Deleting…</span>
              )}
              {state === "error" && (
                <button
                  type="button"
                  onClick={close}
                  className="rounded-full border border-border/55 px-3 py-1 text-foreground hover:bg-muted/90"
                >
                  OK
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
