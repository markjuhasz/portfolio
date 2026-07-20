"use client";

import { useEffect, useState } from "react";

type Theme = {
  id: string;
  name: string;
  summary: string | null;
};

type Mode = "summary" | "highlights";

type Props = {
  open: boolean;
  projectId: string;
  mode: Mode;
  onConfirm: (themeIds: string[]) => void;
  onCancel: () => void;
};

export function AnalysisThemeModal({
  open,
  projectId,
  mode,
  onConfirm,
  onCancel
}: Props) {
  const [themes, setThemes] = useState<Theme[] | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;

    async function loadThemes() {
      setLoading(true);
      try {
        const res = await fetch(
          `/api/v1/projects/${encodeURIComponent(projectId)}/themes`
        );
        if (!res.ok) {
          if (!cancelled) {
            setThemes([]);
          }
          return;
        }
        const data: Theme[] = await res.json();
        if (!cancelled) {
          setThemes(data);
          setSelected(new Set());
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadThemes();
    return () => {
      cancelled = true;
    };
  }, [open, projectId, onConfirm]);

  if (!open) return null;

  const toggleTheme = (id: string) => {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleConfirmClick = () => {
    onConfirm(Array.from(selected));
  };

  const label =
    mode === "summary"
      ? "Focus the summary on selected themes (optional)"
      : "Focus auto-selected highlights on selected themes (optional)";

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60">
      <div className="w-full max-w-md rounded-lg border border-border/50 bg-card p-4 shadow-xl">
        <h2 className="text-sm font-semibold text-foreground">
          {mode === "summary" ? "Summary focus" : "Highlight focus"}
        </h2>
        <p className="mt-1 text-xs text-muted-foreground">{label}</p>
        <div className="mt-3 max-h-64 space-y-2 overflow-y-auto rounded border border-border/40 bg-card/60 p-2">
          {loading && <p className="text-xs text-muted-foreground">Loading themes…</p>}
          {!loading && themes && themes.length === 0 && (
            <p className="text-xs text-muted-foreground">No themes in this project. Continue to run without theme focus.</p>
          )}
          {!loading &&
            themes &&
            themes.length > 0 &&
            themes.map(theme => (
              <label
                key={theme.id}
                className="flex cursor-pointer items-start gap-2 rounded px-2 py-1 text-xs hover:bg-muted/90"
              >
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={selected.has(theme.id)}
                  onChange={() => toggleTheme(theme.id)}
                />
                <span className="space-y-0.5">
                  <span className="block font-medium text-foreground">
                    {theme.name}
                  </span>
                  {theme.summary && (
                    <span className="block text-muted-foreground">{theme.summary}</span>
                  )}
                </span>
              </label>
            ))}
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded border border-border/50 px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirmClick}
            className="rounded bg-muted px-3 py-1.5 text-xs font-medium text-foreground hover:bg-card"
          >
            Continue
          </button>
        </div>
      </div>
    </div>
  );
}

