"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  surveyEvidenceAggregateSourceKey,
  surveyEvidenceResponseSourceKey
} from "@web/lib/survey-evidence-source-key";

const PAGE_SIZE = 8;
/** At most this many distinct values → show distribution bars; otherwise paginated answers. */
const MAX_UNIQUES_FOR_CATEGORICAL = 14;
const MAX_OPTION_CHARS = 96;

export type ColumnAggregation =
  | {
      key: string;
      kind: "categorical";
      total: number;
      buckets: { label: string; count: number; pct: number }[];
    }
  | {
      key: string;
      kind: "text";
      total: number;
      entries: { text: string; rowLabel: string; rowIndex: number }[];
    };

function letterLabel(i: number): string {
  if (i < 26) return String.fromCharCode(65 + i);
  return String(i + 1);
}

function buildAggregations(rows: Record<string, string>[]): ColumnAggregation[] {
  if (rows.length === 0) return [];
  const keys = Object.keys(rows[0] ?? {}).sort();
  const out: ColumnAggregation[] = [];

  for (const key of keys) {
    const values = rows.map(r => (r[key] ?? "").trim());
    const total = values.length;
    const counts = new Map<string, number>();
    for (const v of values) {
      const label = v.length > 0 ? v : "(empty)";
      counts.set(label, (counts.get(label) ?? 0) + 1);
    }
    const unique = counts.size;
    const maxLen = values.reduce((m, v) => Math.max(m, v.length), 0);

    const repetitionRatio =
      total <= 1 ? 1 : 1 - (unique - 1) / (total - 1);
    const categorical =
      unique <= MAX_UNIQUES_FOR_CATEGORICAL &&
      maxLen <= MAX_OPTION_CHARS &&
      (unique <= 6 || repetitionRatio >= 0.12 || unique / total <= 0.35);

    if (categorical) {
      const buckets = [...counts.entries()]
        .map(([label, count]) => ({
          label,
          count,
          pct: total > 0 ? Math.round((count / total) * 1000) / 10 : 0
        }))
        .sort((a, b) => b.count - a.count);
      out.push({ key, kind: "categorical", total, buckets });
    } else {
      const entries = values.map((text, i) => ({
        text: text.length > 0 ? text : "(empty)",
        rowLabel: `Row ${i + 1}`,
        rowIndex: i
      }));
      out.push({ key, kind: "text", total, entries });
    }
  }

  return out;
}

function Pagination({
  page,
  pageCount,
  onPageChange
}: {
  page: number;
  pageCount: number;
  onPageChange: (p: number) => void;
}) {
  if (pageCount <= 1) return null;

  const windowSize = 7;
  let start = Math.max(0, page - Math.floor(windowSize / 2));
  let end = Math.min(pageCount, start + windowSize);
  start = Math.max(0, end - windowSize);
  const pages = Array.from({ length: end - start }, (_, i) => start + i);

  return (
    <nav
      className="mt-3 flex flex-wrap items-center justify-center gap-1 text-[11px] text-muted-foreground"
      aria-label="Pagination"
    >
      <button
        type="button"
        disabled={page <= 0}
        onClick={() => onPageChange(page - 1)}
        className="rounded px-2 py-1 hover:bg-muted/60 disabled:opacity-30"
        aria-label="Previous page"
      >
        ←
      </button>
      {start > 0 ? (
        <>
          <button
            type="button"
            onClick={() => onPageChange(0)}
            className="rounded px-2 py-1 hover:bg-muted/60"
          >
            1
          </button>
          {start > 1 ? <span className="px-1">…</span> : null}
        </>
      ) : null}
      {pages.map(p => (
        <button
          key={p}
          type="button"
          onClick={() => onPageChange(p)}
          className={`min-w-[1.75rem] rounded px-2 py-1 ${
            p === page
              ? "bg-muted/80 font-medium text-foreground"
              : "hover:bg-muted/50"
          }`}
        >
          {p + 1}
        </button>
      ))}
      {end < pageCount ? (
        <>
          {end < pageCount - 1 ? <span className="px-1">…</span> : null}
          <button
            type="button"
            onClick={() => onPageChange(pageCount - 1)}
            className="rounded px-2 py-1 hover:bg-muted/60"
          >
            {pageCount}
          </button>
        </>
      ) : null}
      <button
        type="button"
        disabled={page >= pageCount - 1}
        onClick={() => onPageChange(page + 1)}
        className="rounded px-2 py-1 hover:bg-muted/60 disabled:opacity-30"
        aria-label="Next page"
      >
        →
      </button>
    </nav>
  );
}

function usePromotedSurveyEvidence(projectId: string | undefined, surveyInstanceId: string | undefined) {
  const [promotedBySourceKey, setPromotedBySourceKey] = useState<Map<string, string>>(
    () => new Map()
  );
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    if (!projectId || !surveyInstanceId) return;
    setLoading(true);
    try {
      const res = await fetch(
        `/api/v1/projects/${projectId}/surveys/instances/${surveyInstanceId}/evidence`,
        { cache: "no-store" }
      );
      if (!res.ok) return;
      const j = (await res.json()) as {
        items?: Array<{ id: string; sourceKey: string }>;
      };
      const m = new Map<string, string>();
      for (const it of j.items ?? []) {
        m.set(it.sourceKey, it.id);
      }
      setPromotedBySourceKey(m);
    } finally {
      setLoading(false);
    }
  }, [projectId, surveyInstanceId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { promotedBySourceKey, refreshPromoted: refresh, promotedLoading: loading };
}

function SurveyEvidencePromoteButton({
  projectId,
  surveyInstanceId,
  promotedEvidenceId,
  aggregate,
  response,
  onChanged
}: {
  projectId: string;
  surveyInstanceId: string;
  promotedEvidenceId: string | null;
  aggregate?: {
    questionKey: string;
    answerText: string;
    bucketCount: number;
    totalCount: number;
    pct: number;
  };
  response?: {
    questionKey: string;
    answerText: string;
    responseRowIndex: number;
  };
  onChanged: () => void;
}) {
  const [busy, setBusy] = useState(false);

  async function promote() {
    setBusy(true);
    try {
      const body = aggregate
        ? {
            kind: "aggregate" as const,
            questionKey: aggregate.questionKey,
            answerText: aggregate.answerText,
            bucketCount: aggregate.bucketCount,
            totalCount: aggregate.totalCount,
            pct: aggregate.pct
          }
        : {
            kind: "response" as const,
            questionKey: response!.questionKey,
            answerText: response!.answerText,
            responseRowIndex: response!.responseRowIndex
          };
      const res = await fetch(
        `/api/v1/projects/${projectId}/surveys/instances/${surveyInstanceId}/evidence`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body)
        }
      );
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(j.error ?? "Failed to promote");
      }
      onChanged();
    } catch (e) {
      console.error(e);
      alert(e instanceof Error ? e.message : "Failed to promote");
    } finally {
      setBusy(false);
    }
  }

  async function unpromote() {
    if (!promotedEvidenceId) return;
    setBusy(true);
    try {
      const res = await fetch(
        `/api/v1/projects/${projectId}/surveys/instances/${surveyInstanceId}/evidence/${promotedEvidenceId}`,
        { method: "DELETE" }
      );
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(j.error ?? "Failed to remove");
      }
      onChanged();
    } catch (e) {
      console.error(e);
      alert(e instanceof Error ? e.message : "Failed to remove");
    } finally {
      setBusy(false);
    }
  }

  if (promotedEvidenceId) {
    return (
      <button
        type="button"
        disabled={busy}
        onClick={() => void unpromote()}
        className="shrink-0 rounded border border-border/40 bg-muted/50 px-2 py-0.5 text-[10px] font-medium text-foreground hover:bg-muted disabled:opacity-50"
        title="Click to remove from project map evidence"
      >
        {busy ? "…" : "✓ Evidence"}
      </button>
    );
  }

  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => void promote()}
      className="shrink-0 rounded border border-border/40 bg-card/60 px-2 py-0.5 text-[10px] font-medium text-foreground/90 hover:bg-muted/60 disabled:opacity-50"
    >
      {busy ? "…" : "Add as evidence"}
    </button>
  );
}

export function SurveyOverviewAggregation({
  responses,
  projectId,
  surveyInstanceId
}: {
  responses: Record<string, string>[];
  /** When both are set, show promote-to-evidence controls. */
  projectId?: string;
  surveyInstanceId?: string;
}) {
  const columns = useMemo(() => buildAggregations(responses), [responses]);
  const promoteEnabled = Boolean(projectId && surveyInstanceId);
  const { promotedBySourceKey, refreshPromoted, promotedLoading } =
    usePromotedSurveyEvidence(
      promoteEnabled ? projectId : undefined,
      promoteEnabled ? surveyInstanceId : undefined
    );

  if (columns.length === 0) {
    return (
      <p className="text-xs text-muted-foreground">No columns to summarize.</p>
    );
  }

  return (
    <div className="space-y-8">
      {promoteEnabled && promotedLoading ? (
        <p className="text-[11px] text-muted-foreground">Loading evidence links…</p>
      ) : null}
      {columns.map((col, colIdx) => (
        <section
          key={col.key}
          className="border-b border-border/15 pb-6 last:border-0 last:pb-0"
        >
          <header className="mb-3">
            <h5 className="text-sm font-semibold text-foreground">
              <span className="text-muted-foreground">{colIdx + 1}.</span>{" "}
              {col.key}
            </h5>
            <p className="text-[11px] text-muted-foreground">
              {col.total} response{col.total === 1 ? "" : "s"}
            </p>
          </header>

          {col.kind === "categorical" ? (
            <ul className="space-y-2.5">
              {col.buckets.map((b, i) => {
                const sk =
                  promoteEnabled && surveyInstanceId
                    ? surveyEvidenceAggregateSourceKey(
                        surveyInstanceId,
                        col.key,
                        b.label
                      )
                    : "";
                const promotedId = promoteEnabled ? promotedBySourceKey.get(sk) ?? null : null;
                return (
                  <li key={`${col.key}-${b.label}`} className="space-y-1">
                    <div className="flex items-start gap-2 text-xs">
                      <span
                        className="mt-0.5 flex h-5 min-w-[1.25rem] items-center justify-center rounded bg-muted/70 text-[10px] font-medium text-foreground/80"
                        aria-hidden
                      >
                        {letterLabel(i)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <p className="min-w-0 flex-1 leading-snug text-foreground/90">
                            {b.label}
                          </p>
                          {promoteEnabled && projectId && surveyInstanceId ? (
                            <SurveyEvidencePromoteButton
                              projectId={projectId}
                              surveyInstanceId={surveyInstanceId}
                              promotedEvidenceId={promotedId}
                              aggregate={{
                                questionKey: col.key,
                                answerText: b.label,
                                bucketCount: b.count,
                                totalCount: col.total,
                                pct: b.pct
                              }}
                              onChanged={() => void refreshPromoted()}
                            />
                          ) : null}
                        </div>
                        <div className="mt-1.5 flex h-6 w-full items-center gap-2">
                          <div className="relative h-full min-w-0 flex-1 overflow-hidden rounded bg-muted/40">
                            <div
                              className="h-full rounded bg-foreground/15 transition-[width] duration-300 dark:bg-foreground/20"
                              style={{ width: `${Math.min(100, b.pct)}%` }}
                              role="presentation"
                            />
                          </div>
                          <span className="shrink-0 text-[11px] font-medium tabular-nums text-foreground">
                            {b.pct}%
                          </span>
                          <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
                            {b.count} response{b.count === 1 ? "" : "s"}
                          </span>
                        </div>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <TextColumnPaginated
              col={col}
              projectId={projectId}
              surveyInstanceId={surveyInstanceId}
              promoteEnabled={promoteEnabled}
              promotedBySourceKey={promotedBySourceKey}
              onPromotedChange={() => void refreshPromoted()}
            />
          )}
        </section>
      ))}
    </div>
  );
}

function TextColumnPaginated({
  col,
  projectId,
  surveyInstanceId,
  promoteEnabled,
  promotedBySourceKey,
  onPromotedChange
}: {
  col: Extract<ColumnAggregation, { kind: "text" }>;
  projectId?: string;
  surveyInstanceId?: string;
  promoteEnabled: boolean;
  promotedBySourceKey: Map<string, string>;
  onPromotedChange: () => void;
}) {
  const pageCount = Math.max(1, Math.ceil(col.entries.length / PAGE_SIZE));
  const [page, setPage] = useState(0);

  useEffect(() => {
    setPage(p => Math.min(p, Math.max(0, pageCount - 1)));
  }, [pageCount, col.key, col.entries.length]);

  const safePage = Math.min(page, pageCount - 1);
  const start = safePage * PAGE_SIZE;
  const slice = col.entries.slice(start, start + PAGE_SIZE);

  return (
    <>
      <ul className="space-y-3">
        {slice.map(e => {
          const rowIndex = e.rowIndex;
          const sk =
            promoteEnabled && surveyInstanceId
              ? surveyEvidenceResponseSourceKey(surveyInstanceId, col.key, rowIndex)
              : "";
          const promotedId = promoteEnabled ? promotedBySourceKey.get(sk) ?? null : null;
          return (
            <li
              key={`${col.key}-${rowIndex}`}
              className="rounded-lg bg-background/40 px-2 py-2"
            >
              <div className="flex gap-2 text-xs">
                <p className="min-w-0 flex-1 whitespace-pre-wrap break-words text-foreground/90">
                  {e.text}
                </p>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  {promoteEnabled && projectId && surveyInstanceId ? (
                    <SurveyEvidencePromoteButton
                      projectId={projectId}
                      surveyInstanceId={surveyInstanceId}
                      promotedEvidenceId={promotedId}
                      response={{
                        questionKey: col.key,
                        answerText: e.text === "(empty)" ? "" : e.text,
                        responseRowIndex: rowIndex
                      }}
                      onChanged={onPromotedChange}
                    />
                  ) : null}
                  <span className="text-[10px] text-muted-foreground">{e.rowLabel}</span>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      <Pagination
        page={safePage}
        pageCount={pageCount}
        onPageChange={setPage}
      />
    </>
  );
}
