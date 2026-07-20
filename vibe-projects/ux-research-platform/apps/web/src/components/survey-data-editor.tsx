"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

type SurveyDataEditorProps = {
  projectId: string;
  surveyId: string;
  surveyName: string;
  templateName?: string | null;
  sourceFileName?: string | null;
  initialRows: Record<string, string>[];
  backHref: string;
};

export function SurveyDataEditor({
  projectId,
  surveyId,
  surveyName,
  templateName,
  sourceFileName,
  initialRows,
  backHref
}: SurveyDataEditorProps) {
  const router = useRouter();
  const [rows, setRows] = useState<Record<string, string>[]>(() =>
    initialRows.map(r => ({ ...r }))
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const columnKeys =
    rows.length > 0 ? Object.keys(rows[0] ?? {}).sort() : [];

  const updateCell = useCallback((rowIndex: number, column: string, value: string) => {
    setRows(prev => {
      const next = [...prev];
      next[rowIndex] = { ...(next[rowIndex] ?? {}), [column]: value };
      return next;
    });
  }, []);

  const addRow = useCallback(() => {
    if (columnKeys.length === 0) return;
    setRows(prev => {
      const row: Record<string, string> = {};
      for (const c of columnKeys) row[c] = "";
      return [...prev, row];
    });
  }, [columnKeys]);

  async function save() {
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(
        `/api/v1/projects/${projectId}/surveys/instances/${surveyId}`,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ responses: rows })
        }
      );
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        setError(j.error ?? "Failed to save.");
        return;
      }
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href={backHref}
          className="text-sm text-sky-400 hover:underline"
        >
          ← Back to surveys
        </Link>
        <button
          type="button"
          disabled={busy}
          onClick={() => void save()}
          className="rounded bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:opacity-95 disabled:opacity-50"
        >
          Save changes
        </button>
      </div>

      <div className="rounded border border-border/40 bg-card/40 p-3">
        <h2 className="text-lg font-semibold text-foreground">{surveyName}</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {rows.length} row{rows.length === 1 ? "" : "s"}
          {templateName ? ` · Template: ${templateName}` : ""}
          {sourceFileName ? ` · Source: ${sourceFileName}` : ""}
        </p>
      </div>

      {error && (
        <div className="rounded border border-rose-900/60 bg-rose-950/30 px-3 py-2 text-sm text-rose-200">
          {error}
        </div>
      )}

      {columnKeys.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No columns in this survey. Add data via CSV upload from{" "}
          <Link href={backHref} className="text-sky-400 underline">
            Surveys
          </Link>
          .
        </p>
      ) : (
        <div className="overflow-auto rounded border border-border/40 bg-card/30">
          <table className="min-w-full text-xs">
            <thead>
              <tr>
                {columnKeys.map(c => (
                  <th
                    key={c}
                    className="border-b border-border/40 bg-background/50 px-2 py-2 text-left font-medium text-muted-foreground"
                  >
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rowIndex) => (
                <tr key={`${surveyId}-${rowIndex}`}>
                  {columnKeys.map(c => (
                    <td
                      key={`${rowIndex}-${c}`}
                      className="border-b border-border/30 px-1 py-1"
                    >
                      <input
                        value={row[c] ?? ""}
                        onChange={e => updateCell(rowIndex, c, e.target.value)}
                        className="w-full min-w-[120px] rounded border border-border/50 bg-background px-2 py-1.5 text-xs text-foreground"
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {columnKeys.length > 0 && (
        <button
          type="button"
          onClick={addRow}
          className="text-sm text-sky-400 hover:underline"
        >
          + Add row
        </button>
      )}
    </div>
  );
}
