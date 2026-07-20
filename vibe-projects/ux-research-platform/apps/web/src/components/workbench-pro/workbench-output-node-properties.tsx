"use client";

import Link from "next/link";
import { useMemo } from "react";
import type { Node } from "@xyflow/react";
import { ApplyThemesForm } from "@web/components/apply-themes-form";
import { ApplyRecommendationsForm } from "@web/components/apply-recommendations-form";
import {
  getEvidenceSuggestionsByItemId,
  parseSynthesisOutput,
  type CandidateObservation
} from "@web/lib/synthesis";
import { extractRecommendationsFromParsed } from "@web/lib/workflow-recommendations";

const QUOTE_PREVIEW_CHARS = 280;

function formatOutputBody(wo: { raw?: string; parsed?: unknown }): string {
  if (wo.parsed != null && typeof wo.parsed === "object") {
    try {
      return JSON.stringify(wo.parsed, null, 2);
    } catch {
      return typeof wo.raw === "string" ? wo.raw : "";
    }
  }
  if (typeof wo.raw === "string" && wo.raw.length > 0) return wo.raw;
  if (wo.parsed != null) {
    try {
      return JSON.stringify(wo.parsed, null, 2);
    } catch {
      return String(wo.parsed);
    }
  }
  return "";
}

function buildWorkflowLinks(
  persisted: { kind: string; count?: number; ids?: string[] } | undefined,
  spaceId: string,
  projectId: string
): { label: string; href: string }[] {
  if (!persisted?.count || persisted.count < 1) return [];
  const base = `/spaces/${spaceId}/projects/${projectId}`;
  switch (persisted.kind) {
    case "themes":
    case "observations":
      return [{ label: "View observations", href: `${base}/outcomes/observations` }];
    case "journey":
      return [
        { label: "View journey maps", href: `${base}/library/journey-maps` }
      ];
    case "personas": {
      const ids = persisted.ids ?? [];
      const out: { label: string; href: string }[] = [
        { label: "View all personas", href: `${base}/library/personas` }
      ];
      for (const id of ids.slice(0, 12)) {
        if (typeof id === "string" && id.trim()) {
          out.push({
            label: `Persona ${id.slice(0, 8)}…`,
            href: `${base}/deliverables/personas/${id.trim()}`
          });
        }
      }
      return out;
    }
    case "document":
      return [{ label: "View outcomes synthesis", href: `${base}/outcomes/synthesis` }];
    case "recommendations":
      return [{ label: "View recommendations", href: `${base}/outcomes/recommendations` }];
    case "iaTree":
      return [{ label: "Open project", href: `${base}` }];
    case "llmcodeChunks":
      return [
        {
          label: "Qualitative coding",
          href: `${base}/analysis/coding`
        },
        { label: "All chunks", href: `${base}/processing/coding/chunks` }
      ];
    default:
      return [];
  }
}

export function WorkbenchOutputNodeProperties({
  spaceId,
  projectId,
  selected
}: {
  spaceId: string;
  projectId: string;
  selected: Node;
}) {
  const d = selected.data as Record<string, unknown>;
  const status = String(d.workflowJobStatus ?? "");
  const wo = d.workflowNodeOutput as
    | { raw?: string; parsed?: unknown }
    | undefined;
  const jobId =
    typeof d.workflowSourceJobId === "string" ? d.workflowSourceJobId : "";
  const persisted = d.workflowPersisted as
    | { kind: string; count?: number; ids?: string[] }
    | undefined;
  const links = buildWorkflowLinks(persisted, spaceId, projectId);
  const openVikingTrace = d.workflowOpenVikingTrace ?? null;
  const jobErrorDetail =
    typeof d.workflowJobStatusDetail === "string" ? d.workflowJobStatusDetail.trim() : "";

  const statusLabel =
    status === "complete"
      ? "Completed"
      : status === "running"
        ? "Running"
        : status === "failed"
          ? "Failed"
          : status === "queued"
            ? "Queued"
            : status || "—";

  const body = wo ? formatOutputBody(wo) : "";
  const { candidateObservations } = useMemo(() => {
    const m =
      wo != null ? parseSynthesisOutput(wo.parsed ?? {}, wo.raw ?? null) : null;
    let co: CandidateObservation[] = [];
    if (m && typeof m === "object") {
      if (Array.isArray((m as { observations?: unknown }).observations)) {
        co = (m as { observations: CandidateObservation[] }).observations.filter(
          (item: unknown): item is CandidateObservation =>
            !!item && typeof item === "object"
        );
      }
      if (
        co.length === 0 &&
        Array.isArray((m as { themes?: unknown }).themes)
      ) {
        co = (m as { themes: CandidateObservation[] }).themes.filter(
          (item: unknown): item is CandidateObservation =>
            !!item && typeof item === "object"
        );
      }
    }
    return {
      candidateObservations: co
    };
  }, [wo]);

  const evidenceSuggestionsByItemId = useMemo(
    () =>
      wo ? getEvidenceSuggestionsByItemId(wo.parsed, wo.raw) : new Map(),
    [wo]
  );

  const observationsWithEvidence = useMemo(() => {
    if (selected.type !== "output.observations" && selected.type !== "output.themes")
      return [];
    return candidateObservations.filter((obs, index) => {
      const key = obs.id ?? String(index);
      const ids = evidenceSuggestionsByItemId.get(key) ?? [];
      return ids.length > 0;
    });
  }, [selected.type, candidateObservations, evidenceSuggestionsByItemId]);

  const observationRowsForApply = useMemo(() => {
    if (selected.type !== "output.observations" && selected.type !== "output.themes")
      return [];
    return observationsWithEvidence.map((obs, index) => {
      const themeKey = obs.id ?? String(index);
      const suggestedHighlights = (evidenceSuggestionsByItemId.get(themeKey) ?? []).map(
        (id: string) => ({
          id,
          quoteText: `Evidence reference: ${id}`
        })
      );
      return {
        themeKey,
        name: typeof obs.name === "string" ? obs.name : "",
        summary: typeof obs.summary === "string" ? obs.summary : null,
        highlights: suggestedHighlights
      };
    });
  }, [
    selected.type,
    observationsWithEvidence,
    evidenceSuggestionsByItemId
  ]);

  const recommendationRowsForApply = useMemo(() => {
    if (selected.type !== "output.recommendations" || !wo) return [];
    const merged = parseSynthesisOutput(wo.parsed ?? {}, wo.raw ?? null);
    return extractRecommendationsFromParsed(merged);
  }, [selected.type, wo]);

  const llmcodeChunksPreview = useMemo(() => {
    if (selected.type !== "output.llmcodeChunks" || !wo?.parsed) {
      return null;
    }
    const p = wo.parsed as Record<string, unknown>;
    const modelId = typeof p.modelId === "string" ? p.modelId : "";
    const segmentation = typeof p.segmentation === "string" ? p.segmentation : "";
    const rawChunks = Array.isArray(p.chunks) ? p.chunks : [];
    const chunks = rawChunks
      .filter((x): x is Record<string, unknown> => !!x && typeof x === "object")
      .map((c, i) => {
        const codesRaw = Array.isArray(c.codes) ? c.codes : [];
        const codes = codesRaw
          .filter((x): x is Record<string, unknown> => !!x && typeof x === "object")
          .map(co => ({
            label: typeof co.label === "string" ? co.label : "",
            confidence:
              typeof co.confidence === "number" && Number.isFinite(co.confidence)
                ? co.confidence
                : null
          }))
          .filter(co => co.label.length > 0);
        return {
          index: typeof c.index === "number" ? c.index : i,
          text: typeof c.text === "string" ? c.text : "",
          codes,
          assignmentRaw: typeof c.assignmentRaw === "string" ? c.assignmentRaw : undefined
        };
      });
    return { modelId, segmentation, chunks };
  }, [selected.type, wo]);

  return (
    <section className="space-y-3 rounded-md border border-border/40 bg-card/40 p-3 text-xs">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
          Output
        </h2>
        <span className="truncate text-[10px] text-muted-foreground">
          {selected.type}
        </span>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
        <span>Node: {selected.id.slice(0, 12)}…</span>
        <span>Status: {statusLabel}</span>
      </div>

      {status === "failed" && jobErrorDetail ? (
        <div
          role="alert"
          className="rounded border border-rose-500/40 bg-rose-950/30 px-2 py-2 text-[11px] leading-snug text-rose-100/95"
        >
          {jobErrorDetail}
        </div>
      ) : null}

      {selected.type === "output.llmcodeChunks" &&
        llmcodeChunksPreview &&
        status === "complete" && (
          <div className="space-y-2 rounded border border-border/50 bg-background/50 px-2 py-2 text-[11px] text-foreground/90">
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-muted-foreground">
              <span>
                Model:{" "}
                <span className="font-mono text-foreground">
                  {llmcodeChunksPreview.modelId || "—"}
                </span>
              </span>
              <span>
                Segmentation:{" "}
                <span className="text-foreground">
                  {llmcodeChunksPreview.segmentation === "example-guided-llm"
                    ? "Sample-guided (LLM + boundary repair)"
                    : llmcodeChunksPreview.segmentation === "example-guided-fallback"
                      ? "Fallback (sentence/thought-first, sample-length targets)"
                      : llmcodeChunksPreview.segmentation === "example-sized"
                        ? "Sample-length scan (no segment LLM)"
                        : llmcodeChunksPreview.segmentation === "segment-aware"
                          ? "Transcript segments + sample-length grouping"
                          : llmcodeChunksPreview.segmentation === "thought-bounded"
                            ? "Thought/sentence-first (no codebook samples)"
                            : llmcodeChunksPreview.segmentation === "multi-session"
                              ? "Multiple sessions (chunked per session)"
                              : "Paragraphs"}
                </span>
              </span>
              <span>{llmcodeChunksPreview.chunks.length} chunk(s)</span>
            </div>
            <ul className="max-h-[min(42vh,360px)] space-y-2 overflow-y-auto pr-1">
              {llmcodeChunksPreview.chunks.map((ch, idx) => (
                <li
                  key={`${ch.index}-${idx}`}
                  className="rounded border border-border/30 bg-card/40 p-2"
                >
                  <div className="mb-1 text-[10px] font-medium text-muted-foreground">
                    Chunk {ch.index + 1}
                    {ch.codes.length > 0
                      ? ` · ${ch.codes.map(c => (c.confidence != null ? `${c.label} (${c.confidence.toFixed(2)})` : c.label)).join(", ")}`
                      : ""}
                  </div>
                  <p className="whitespace-pre-wrap break-words text-[11px] leading-snug text-foreground">
                    {ch.text.length > 1200 ? `${ch.text.slice(0, 1200)}…` : ch.text}
                  </p>
                  {ch.assignmentRaw ? (
                    <details className="mt-1.5 text-[10px] text-muted-foreground">
                      <summary className="cursor-pointer text-sky-400/90">
                        Model JSON (truncated)
                      </summary>
                      <pre className="mt-1 max-h-28 overflow-auto whitespace-pre-wrap break-words rounded bg-background/80 p-1.5 text-muted-foreground">
                        {ch.assignmentRaw}
                      </pre>
                    </details>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        )}

      {jobId ? (
        <div className="text-[10px] text-muted-foreground">
          Job:{" "}
          <Link
            href={`/spaces/${spaceId}/projects/${projectId}/synthesis?jobId=${encodeURIComponent(jobId)}`}
            className="font-mono text-sky-400 underline"
          >
            {jobId.slice(0, 10)}…
          </Link>
        </div>
      ) : null}

      {persisted && persisted.count != null && persisted.count > 0 && (
        <div className="rounded border border-tertiary/25 bg-emerald-950/25 px-2 py-2 text-[11px] text-tertiary/90">
          <div className="font-medium text-emerald-100">Saved to project</div>
          <div className="mt-0.5">
            {persisted.count} {persisted.kind}
            {persisted.count === 1 ? "" : "s"} from the last run.
          </div>
          <ul className="mt-2 space-y-1">
            {links.map(l => (
              <li key={l.href}>
                <Link href={l.href} className="text-sky-400 underline">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      {(selected.type === "output.observations" || selected.type === "output.themes") &&
        jobId &&
        observationRowsForApply.length > 0 && (
          <ApplyThemesForm
            key={`${jobId}-${selected.id}`}
            projectId={projectId}
            spaceId={spaceId}
            synthesisJobId={jobId}
            workflowOutputNodeId={selected.id}
            themes={observationRowsForApply}
            quotePreviewChars={QUOTE_PREVIEW_CHARS}
          />
        )}

      {selected.type === "output.recommendations" &&
        jobId &&
        status === "complete" &&
        recommendationRowsForApply.length > 0 && (
          <ApplyRecommendationsForm
            key={`${jobId}-${selected.id}-recs`}
            projectId={projectId}
            spaceId={spaceId}
            synthesisJobId={jobId}
            workflowOutputNodeId={selected.id}
            rows={recommendationRowsForApply}
          />
        )}

      <details className="rounded border border-border/40 bg-background/60">
        <summary className="cursor-pointer px-2 py-1.5 text-[11px] text-foreground/90">
          View raw JSON
        </summary>
        <div className="max-h-[min(50vh,420px)] overflow-auto border-t border-border/40">
          {body ? (
            <pre className="whitespace-pre-wrap break-words p-2 text-[11px] text-foreground">
              {body}
            </pre>
          ) : status === "running" || status === "queued" ? (
            <div className="px-3 py-4 text-[11px] text-muted-foreground">
              Waiting for workflow run…
            </div>
          ) : (
            <div className="px-3 py-4 text-[11px] text-muted-foreground">
              Run the workflow to see output here.
            </div>
          )}
        </div>
      </details>

      {openVikingTrace != null && (
        <details className="rounded border border-border/40 bg-background/60">
          <summary className="cursor-pointer px-2 py-1.5 text-[11px] text-foreground/90">
            OpenViking trace (debug)
          </summary>
          <div className="max-h-64 overflow-auto border-t border-border/40">
            <pre className="whitespace-pre-wrap break-words p-2 text-[11px] text-foreground">
              {JSON.stringify(openVikingTrace, null, 2)}
            </pre>
            <p className="border-t border-border/40 px-2 py-1.5 text-[10px] text-muted-foreground">
              <code className="text-muted-foreground">ingestToUri</code> is what we asked OpenViking to ingest
              into (<code className="text-muted-foreground">to</code>). <code className="text-muted-foreground">targetRoot</code>{" "}
              is the canonical root OpenViking returns—they can differ (e.g. shorten to{" "}
              <code className="text-muted-foreground">viking://resources/&lt;jobId&gt;/…</code>). If{" "}
              <code className="text-muted-foreground">find</code> lists{" "}
              <code className="text-muted-foreground">OpenAI API error: Connection error</code>, that comes from{" "}
              OpenViking (check <code className="text-muted-foreground">ov.conf</code> dense embedding / routing for{" "}
              <code className="text-muted-foreground">find</code>, not only the ingest model). Completed runs omit{" "}
              <code className="text-muted-foreground">stagingDir</code> after temp cleanup.
            </p>
            {jobId ? (
              <p className="border-t border-border/40 px-2 py-1.5 text-[10px] text-muted-foreground">
                API:{" "}
                <code className="text-muted-foreground">
                  /api/v1/projects/{projectId}/synthesis/openviking-trace?jobId=
                  {jobId}
                </code>
              </p>
            ) : null}
          </div>
        </details>
      )}
    </section>
  );
}
