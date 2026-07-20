"use client";

import { useEffect, useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { SurveyClosesAtEditor } from "@web/components/evidence-schedule-datetime";
import { SurveyDataEditor } from "@web/components/survey-data-editor";
import { SurveyOverviewAggregation } from "@web/components/survey-overview-aggregation";

export type SurveyDetailShellSurvey = {
  id: string;
  name: string;
  sourceFileName: string | null;
  templateName: string | null;
  updatedAtIso: string;
  closesAtIso: string | null;
};

type Mode = "view" | "edit";

export function SurveyDetailShell({
  projectId,
  initialMode,
  survey,
  initialRows,
  backHref
}: {
  projectId: string;
  initialMode: Mode;
  survey: SurveyDetailShellSurvey;
  initialRows: Record<string, string>[];
  backHref: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [mode, setMode] = useState<Mode>(() =>
    initialMode === "edit" ? "edit" : "view"
  );
  const [viewRows, setViewRows] = useState<Record<string, string>[]>(initialRows);

  useEffect(() => {
    setViewRows(initialRows);
  }, [initialRows]);

  function setModeInUrl(next: Mode) {
    setMode(next);
    const params = new URLSearchParams();
    params.set("mode", next === "edit" ? "edit" : "view");
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  }

  const overviewColumns = useMemo(() => {
    if (viewRows.length === 0) return [];
    return Object.keys(viewRows[0] ?? {}).sort();
  }, [viewRows]);

  const rowCount = viewRows.length;
  const colCount = overviewColumns.length;

  return (
    <div className="flex flex-1 flex-col gap-4">
      <div className="inline-flex rounded border border-border/40 bg-card/60 p-1 text-xs">
        <button
          type="button"
          className={`rounded px-3 py-1 ${
            mode === "view" ? "bg-muted text-foreground" : "text-muted-foreground"
          }`}
          onClick={() => setModeInUrl("view")}
        >
          View
        </button>
        <button
          type="button"
          className={`rounded px-3 py-1 ${
            mode === "edit" ? "bg-muted text-foreground" : "text-muted-foreground"
          }`}
          onClick={() => setModeInUrl("edit")}
        >
          Edit
        </button>
      </div>

      {mode === "view" ? (
        <div className="space-y-4">
          <div className="rounded border border-border/40 bg-card/50 p-3 ring-1 ring-border/30">
            <h2 className="text-sm font-semibold text-foreground">Overview</h2>
            <p className="mb-3 text-[11px] text-muted-foreground">
              Aggregated responses. Use <strong>Add as evidence</strong> to surface facts on the
              project map.
            </p>
            <dl className="grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-3">
              <div className="rounded border border-border/30 bg-background/30 px-2 py-1.5">
                <dt className="text-muted-foreground">Rows</dt>
                <dd className="font-medium text-foreground">{rowCount}</dd>
              </div>
              <div className="rounded border border-border/30 bg-background/30 px-2 py-1.5">
                <dt className="text-muted-foreground">Columns</dt>
                <dd className="font-medium text-foreground">{colCount}</dd>
              </div>
              <div className="col-span-2 rounded border border-border/30 bg-background/30 px-2 py-1.5 sm:col-span-1">
                <dt className="text-muted-foreground">Updated</dt>
                <dd className="font-medium text-foreground">
                  {new Date(survey.updatedAtIso).toLocaleString()}
                </dd>
              </div>
              {survey.templateName ? (
                <div className="col-span-2 rounded border border-border/30 bg-background/30 px-2 py-1.5 sm:col-span-1">
                  <dt className="text-muted-foreground">Template</dt>
                  <dd className="font-medium text-foreground">{survey.templateName}</dd>
                </div>
              ) : null}
              {survey.sourceFileName ? (
                <div className="col-span-2 rounded border border-border/30 bg-background/30 px-2 py-1.5">
                  <dt className="text-muted-foreground">Source file</dt>
                  <dd className="truncate font-medium text-foreground">{survey.sourceFileName}</dd>
                </div>
              ) : null}
            </dl>
          </div>

          {viewRows.length > 0 && colCount > 0 ? (
            <div className="max-h-[min(80vh,900px)] overflow-y-auto rounded-lg border border-border/40 bg-card/40 px-2 py-3">
              <SurveyOverviewAggregation
                key={survey.id}
                responses={viewRows}
                projectId={projectId}
                surveyInstanceId={survey.id}
              />
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">No rows yet — switch to Edit to add data.</p>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <SurveyClosesAtEditor
            key={survey.updatedAtIso}
            projectId={projectId}
            surveyId={survey.id}
            initialClosesAtIso={survey.closesAtIso}
          />
          <SurveyDataEditor
            key={`${survey.id}-${survey.updatedAtIso}`}
            projectId={projectId}
            surveyId={survey.id}
            surveyName={survey.name}
            templateName={survey.templateName}
            sourceFileName={survey.sourceFileName}
            initialRows={initialRows}
            backHref={backHref}
          />
        </div>
      )}
    </div>
  );
}
