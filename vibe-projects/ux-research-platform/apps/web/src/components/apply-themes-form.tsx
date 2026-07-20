"use client";

import { useMemo, useState } from "react";

export type ApplyThemesFormRow = {
  themeKey: string;
  name: string;
  summary: string | null;
  highlights: { id: string; quoteText: string }[];
};

type ApplyThemesFormProps = {
  projectId: string;
  spaceId: string;
  synthesisJobId: string;
  themes: ApplyThemesFormRow[];
  quotePreviewChars?: number;
  /** When set, apply-themes reads drafts from workflow job output for this node id. */
  workflowOutputNodeId?: string;
  /** Scroll area for theme rows (min height + vertical resize). */
  themesListClassName?: string;
};

export function ApplyThemesForm({
  projectId,
  spaceId,
  synthesisJobId,
  themes,
  quotePreviewChars = 280,
  workflowOutputNodeId,
  themesListClassName
}: ApplyThemesFormProps) {
  const [themeOn, setThemeOn] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(themes.map(t => [t.themeKey, true]))
  );

  const savableThemeCount = useMemo(() => {
    let n = 0;
    for (const t of themes) {
      if (themeOn[t.themeKey]) n += 1;
    }
    return n;
  }, [themes, themeOn]);

  if (themes.length === 0) return null;

  return (
    <form
      action={`/api/v1/projects/${projectId}/synthesis/apply-observations`}
      method="post"
      className="space-y-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
          Draft observations
        </h3>
        <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
          <span>
            Will save {savableThemeCount} of {themes.length} observation
            {themes.length === 1 ? "" : "s"}
          </span>
          <button
            type="submit"
            disabled={savableThemeCount === 0}
            className="rounded bg-emerald-500 px-2 py-1 text-[11px] font-medium text-white hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Save observations
          </button>
        </div>
      </div>
      <p className="text-[11px] text-muted-foreground">
        Observations are saved from synthesis output. Uncheck any item to exclude it from save.
      </p>

      <input type="hidden" name="spaceId" value={spaceId} />
      <input type="hidden" name="synthesisJobId" value={synthesisJobId} />
      {workflowOutputNodeId ? (
        <input
          type="hidden"
          name="workflowOutputNodeId"
          value={workflowOutputNodeId}
        />
      ) : null}

      <div
        className={
          themesListClassName ??
          "min-h-[min(42vh,380px)] max-h-[min(88vh,960px)] resize-y space-y-2 overflow-y-auto rounded border border-border/40 bg-background/60 p-2"
        }
      >
        {themes.map(t => (
          <div
            key={t.themeKey}
            className="space-y-2 rounded border border-border/40 bg-background/60 p-2"
          >
            <label className="flex items-start gap-2">
              <input
                type="checkbox"
                name="observationIds"
                value={t.themeKey}
                checked={themeOn[t.themeKey] ?? false}
                onChange={e =>
                  setThemeOn(prev => ({ ...prev, [t.themeKey]: e.target.checked }))
                }
                className="mt-0.5 h-3 w-3 rounded border-border/55 bg-background text-foreground"
              />
              <div className="min-w-0 space-y-1">
                <div className="text-xs font-medium text-foreground">
                  {t.name || t.themeKey || "Observation"}
                </div>
                {t.summary && (
                  <div className="text-[11px] text-foreground/90">{t.summary}</div>
                )}
              </div>
            </label>
            <div className="ml-5 space-y-1 border-l-2 border-border/40 pl-2">
              <div className="text-[11px] font-medium text-muted-foreground">Evidence references</div>
              {t.highlights.map(h => {
                return (
                  <div
                    key={h.id}
                    className="flex items-start gap-2 rounded px-1 py-0.5 hover:bg-muted/40"
                  >
                    <span className="line-clamp-4 text-[11px] text-muted-foreground">
                      {h.quoteText.slice(0, quotePreviewChars)}
                      {h.quoteText.length > quotePreviewChars ? "…" : ""}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </form>
  );
}
