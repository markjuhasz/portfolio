'use client';

import { useState } from "react";

type Props = {
  action: string;
  label: string;
  confirmMessage: string;
  successMessage?: string;
};

type State = "idle" | "confirm" | "submitting" | "done" | "error";

export function DeleteAllButton({
  action,
  label,
  confirmMessage,
  successMessage
}: Props) {
  const [state, setState] = useState<State>("idle");
  const [error, setError] = useState<string | null>(null);

  const openConfirm = () => {
    setError(null);
    setState("confirm");
  };

  const closeModal = () => {
    setError(null);
    setState("idle");
  };

  const handleConfirm = async () => {
    try {
      setState("submitting");
      setError(null);

      const res = await fetch(action, {
        method: "POST"
      });

      if (!res.ok) {
        setError("Something went wrong while deleting. Please try again.");
        setState("error");
        return;
      }

      setState("done");
    } catch {
      setError("Something went wrong while deleting. Please try again.");
      setState("error");
    }
  };

  const handleDone = () => {
    setState("idle");
    // Reload the current page so lists reflect the deletion.
    if (typeof window !== "undefined") {
      window.location.reload();
    }
  };

  const showModal = state === "confirm" || state === "submitting" || state === "done" || state === "error";

  return (
    <>
      <button
        type="button"
        onClick={openConfirm}
        className="rounded-full border border-red-500/70 px-3 py-1 text-xs font-medium text-red-300 hover:bg-red-500/10"
      >
        {label}
      </button>

      {showModal && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-background/70">
          <div className="w-full max-w-sm rounded-lg border border-border/50 bg-card p-4 shadow-xl">
            <h2 className="text-sm font-semibold text-foreground">
              {state === "done"
                ? "Deleted"
                : state === "error"
                  ? "Delete failed"
                  : "Confirm deletion"}
            </h2>
            <p className="mt-2 text-xs text-foreground/90">
              {state === "done"
                ? successMessage ?? "Everything has been deleted for this project."
                : state === "error"
                  ? error ?? "Something went wrong while deleting. Please try again."
                  : confirmMessage}
            </p>

            <div className="mt-4 flex justify-end gap-2 text-xs">
              {state === "confirm" && (
                <>
                  <button
                    type="button"
                    onClick={closeModal}
                    className="rounded-full border border-border/55 px-3 py-1 text-foreground hover:bg-muted/90"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirm}
                    className="rounded-full border border-red-500/80 bg-red-500/10 px-3 py-1 font-medium text-red-300 hover:bg-red-500/20"
                  >
                    Delete
                  </button>
                </>
              )}

              {state === "submitting" && (
                <button
                  type="button"
                  disabled
                  className="rounded-full border border-border/55 px-3 py-1 text-foreground/90"
                >
                  Deleting…
                </button>
              )}

              {(state === "done" || state === "error") && (
                <button
                  type="button"
                  onClick={state === "done" ? handleDone : closeModal}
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


