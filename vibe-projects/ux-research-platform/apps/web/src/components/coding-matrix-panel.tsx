"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { CodingVizCode } from "@web/lib/coding-viz-data";
import { PerCodeUsagePanel } from "@web/components/per-code-usage-panel";

type InterviewOpt = { id: string; title: string | null };

type MatrixJson = {
  codes: Array<{ id: string; label: string }>;
  rows: Array<{
    key: string;
    label: string;
    interviewId: string | null;
    cells: Record<string, number>;
  }>;
};

export function CodingMatrixPanel({
  projectId,
  interviews,
  codes
}: {
  projectId: string;
  interviews: InterviewOpt[];
  /** Codebook codes (labels/descriptions for usage); totals are summed from the matrix for the active document filter. */
  codes: CodingVizCode[];
}) {
  const [interviewId, setInterviewId] = useState<string>("");
  const [data, setData] = useState<MatrixJson | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const base = `/api/v1/projects/${projectId}/coding-matrix`;

  const load = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const q = interviewId.trim()
        ? `?interviewId=${encodeURIComponent(interviewId.trim())}`
        : "";
      const res = await fetch(`${base}${q}`);
      const j = (await res.json()) as MatrixJson & { error?: string };
      if (!res.ok) throw new Error(j.error || `HTTP ${res.status}`);
      setData({
        codes: Array.isArray(j.codes) ? j.codes : [],
        rows: Array.isArray(j.rows) ? j.rows : []
      });
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [base, interviewId]);

  useEffect(() => {
    void load();
  }, [load]);

  const usageByCode = useMemo(() => {
    const acc: Record<string, number> = {};
    for (const c of codes) acc[c.id] = 0;
    if (!data) return acc;
    for (const row of data.rows) {
      for (const c of codes) {
        const v = row.cells[c.id];
        if (typeof v === "number" && Number.isFinite(v)) acc[c.id] += v;
      }
    }
    return acc;
  }, [data, codes]);

  const csvHref = `${base}?format=csv${interviewId.trim() ? `&interviewId=${encodeURIComponent(interviewId.trim())}` : ""}`;
  const codebookCsvHref = `/api/v1/projects/${projectId}/codebook-export`;

  return (
    <section className="space-y-3 rounded-md border border-border/40 bg-card/30 p-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Code × document matrix
          </h2>
          <p className="mt-1 max-w-xl text-[11px] text-muted-foreground">
            Rows are interviews (or standalone chunks). Values are summed assignment weights per
            code. Filter to one interview or export CSV for deliverables. Per-code usage below uses
            the same filter (column sums for the visible matrix).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex flex-col gap-1 text-[10px] text-muted-foreground">
            Interview filter
            <select
              className="min-w-[12rem] rounded border border-border/50 bg-background px-2 py-1.5 text-xs text-foreground"
              value={interviewId}
              onChange={e => setInterviewId(e.target.value)}
            >
              <option value="">All documents</option>
              {interviews.map(iv => (
                <option key={iv.id} value={iv.id}>
                  {iv.title?.trim() || iv.id.slice(0, 8)}
                </option>
              ))}
            </select>
          </label>
          <a
            href={csvHref}
            className="rounded border border-border/55 bg-muted/50 px-3 py-1.5 text-xs text-foreground hover:bg-muted"
          >
            Download matrix CSV
          </a>
          <a
            href={codebookCsvHref}
            className="rounded border border-border/55 bg-muted/50 px-3 py-1.5 text-xs text-foreground hover:bg-muted"
          >
            Download codebook CSV
          </a>
        </div>
      </div>

      {err ? <p className="text-xs text-red-400">{err}</p> : null}
      {loading ? <p className="text-xs text-muted-foreground">Loading matrix…</p> : null}

      {!loading && data && data.codes.length > 0 && data.rows.length > 0 ? (
        <div className="overflow-x-auto rounded border border-border/40">
          <table className="min-w-full border-collapse text-[10px]">
            <thead>
              <tr>
                <th className="sticky left-0 z-10 border border-border/40 bg-card px-2 py-1 text-left text-muted-foreground">
                  Document
                </th>
                {data.codes.map(c => (
                  <th
                    key={c.id}
                    className="max-w-[100px] border border-border/40 bg-card px-1 py-1 font-normal text-foreground/90"
                    title={c.label}
                  >
                    <span className="line-clamp-3">{c.label}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.rows.map(r => (
                <tr key={r.key}>
                  <td className="sticky left-0 z-10 max-w-[200px] border border-border/40 bg-card/90 px-2 py-1 text-foreground/90">
                    {r.label}
                  </td>
                  {data.codes.map(c => {
                    const v = r.cells[c.id] ?? 0;
                    return (
                      <td
                        key={c.id}
                        className="border border-border/40 px-1 py-0.5 text-center text-muted-foreground"
                      >
                        {v > 0 ? (Number.isInteger(v) ? String(v) : v.toFixed(2)) : ""}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {!loading && data && (data.codes.length === 0 || data.rows.length === 0) ? (
        <p className="text-xs text-muted-foreground">
          No matrix data for this filter. Run llmcode and ensure chunks link to interviews where
          possible.
        </p>
      ) : null}

      {!loading && data && codes.length > 0 ? (
        <div className="border-t border-border/25 pt-4">
          <PerCodeUsagePanel codes={codes} usageByCode={usageByCode} embedded />
        </div>
      ) : null}
    </section>
  );
}
