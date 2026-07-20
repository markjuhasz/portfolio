"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useProjectChatSources } from "@web/components/project-chat-sources-context";
import type { ProjectChatSource } from "@web/components/project-chat-sources-context";
import { formatArtifactRetrievalContentForUi } from "@web/lib/artifact-source-display";
import {
  formatSourceMetaLine,
  formatSourceSessionTitleLine
} from "@web/lib/chat-source-display";
import { cn } from "@web/lib/utils";

/** Lazy-loaded payload from artifact-source / evidence-chain / openviking-resource. */
type SourceDetailPayload = {
  chain?: { kind: string; id: string; title: string; quoteId?: string }[];
  fullText?: string;
  readerHeader?: string;
  artifactCodeLabels?: string[];
  links?: {
    chunkPath?: string;
    interviewPath?: string;
    recommendationPath?: string;
    synthesisWorkbenchPath?: string;
    chunksPath?: string;
    outcomesPath?: string;
  };
  sourceMeta?: ProjectChatSource["sourceMeta"];
};

function SourceDetailBody({
  s,
  className
}: {
  s: ProjectChatSource;
  className?: string;
}) {
  const [full, setFull] = useState<SourceDetailPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!s.fetchUri) {
      setFull(
        s.chain && s.chain.length > 0
          ? { chain: s.chain, fullText: "", links: s.links }
          : null
      );
      return;
    }
    let cancelled = false;
    setFull(null);
    setLoading(true);
    setErr(null);
    fetch(s.fetchUri)
      .then(r => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then(data => {
        if (cancelled) return;
        const d = { ...data } as Record<string, unknown> & SourceDetailPayload;
        if (
          typeof d.fullText === "string" &&
          d.fullText.length > 0 &&
          !("artifactCodeLabels" in d)
        ) {
          const ft = d.fullText.trim();
          if (
            ft.startsWith("{") ||
            (ft.includes('"text"') && ft.includes(":"))
          ) {
            d.fullText = formatArtifactRetrievalContentForUi(
              d.fullText as string
            );
          }
        }
        setFull(d as SourceDetailPayload);
      })
      .catch(e => {
        if (!cancelled) setErr(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [s.fetchUri, s.uri]);

  const chain = full?.chain ?? s.chain;
  const links = { ...s.links, ...full?.links };
  const artifactCodeLabels = full?.artifactCodeLabels ?? [];
  const fullText = full?.fullText;
  const sourceMeta = full?.sourceMeta ?? s.sourceMeta;

  const readerHeader = full?.readerHeader?.trim();

  const fetchedTrimmed =
    typeof fullText === "string" ? fullText.trim() : "";
  const documentBody =
    fetchedTrimmed ||
    (!loading && s.snippet?.trim() ? s.snippet.trim() : null);

  return (
    <div
      className={cn(
        "flex min-h-0 flex-1 flex-col gap-3 overflow-hidden",
        className
      )}
    >
      {loading ? (
        <p className="shrink-0 text-xs text-muted-foreground">Loading full source…</p>
      ) : null}
      {err ? <p className="shrink-0 text-xs text-red-400">{err}</p> : null}
      {!loading && readerHeader ? (
        <div
          className="min-h-0 max-h-[min(42dvh,26rem)] w-full min-w-0 flex-none overflow-y-auto overscroll-contain rounded-lg border border-border/40 bg-muted/10 px-3 py-2.5 text-xs leading-relaxed text-foreground [scrollbar-gutter:stable] whitespace-pre-wrap break-words"
          role="region"
          aria-label="Detailed description"
          tabIndex={0}
        >
          {readerHeader}
        </div>
      ) : !loading && (s.title || s.label) ? (
        <div
          className="min-h-0 max-h-[min(42dvh,26rem)] w-full min-w-0 flex-none overflow-y-auto overscroll-contain rounded-lg border border-border/40 bg-muted/10 px-3 py-2.5 text-xs font-normal leading-relaxed text-foreground [scrollbar-gutter:stable] whitespace-pre-wrap break-words"
          role="region"
          aria-label="Source summary"
          tabIndex={0}
        >
          {s.title || s.label}
        </div>
      ) : loading && (s.title || s.label) ? (
        <p className="shrink-0 break-words text-xs leading-relaxed text-foreground/45">{s.title || s.label}</p>
      ) : null}
      {chain && chain.length > 0 ? (
        <div className="shrink-0">
          <p className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
            Evidence chain
          </p>
          <ol className="space-y-2 border-l border-border/55 pl-3">
            {chain.map((step, i) => (
              <li
                key={`${step.kind}-${step.id}-${i}`}
                className="break-words text-[13px] text-foreground"
              >
                <span className="mr-2 text-[10px] font-medium uppercase text-muted-foreground">
                  {step.kind}
                </span>
                {step.title}
                {step.quoteId ? (
                  <code className="ml-2 rounded border border-border/50 bg-background/70 px-1 py-0.5 text-[10px] text-muted-foreground">
                    {step.quoteId}
                  </code>
                ) : null}
              </li>
            ))}
          </ol>
        </div>
      ) : null}
      {sourceMeta ? (
        <div className="shrink-0 space-y-2">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
            Source metadata
          </p>
          <div className="flex flex-wrap gap-2 text-[11px] text-muted-foreground">
            {sourceMeta.stableQuoteId ? (
              <code className="break-all rounded border border-border/50 bg-background/70 px-1.5 py-0.5">
                {sourceMeta.stableQuoteId}
              </code>
            ) : null}
            {sourceMeta.pipelineType ? (
              <span className="break-words">pipeline: {sourceMeta.pipelineType}</span>
            ) : null}
            {sourceMeta.method ? (
              <span className="break-words">method: {sourceMeta.method}</span>
            ) : null}
            {sourceMeta.speakerSummary ? (
              <span className="min-w-0 break-words">speaker: {sourceMeta.speakerSummary}</span>
            ) : null}
          </div>
        </div>
      ) : null}

      {artifactCodeLabels.length > 0 ? (
        <div className="shrink-0 flex flex-wrap gap-1.5">
          {artifactCodeLabels.map(label => (
            <span
              key={label}
              className="inline-flex max-w-full rounded-md bg-muted/55 px-2 py-0.5 text-[11px] font-medium text-foreground/90"
            >
              <span className="truncate">{label}</span>
            </span>
          ))}
        </div>
      ) : null}

      <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-hidden">
        <p className="shrink-0 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
          Source document
        </p>
        <div
          className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain rounded-lg border border-border/40 bg-background/50 p-3 text-sm leading-relaxed text-foreground [scrollbar-gutter:stable]"
          role="region"
          aria-label="Source document content"
          tabIndex={0}
        >
          {documentBody ? (
            <div className="whitespace-pre-wrap break-words">{documentBody}</div>
          ) : loading ? (
            <p className="text-xs text-muted-foreground">Loading document…</p>
          ) : (
            <p className="text-xs text-muted-foreground">No document body returned for this source.</p>
          )}
        </div>
      </div>

      {links?.chunkPath ||
      links?.interviewPath ||
      links?.recommendationPath ||
      links?.synthesisWorkbenchPath ||
      links?.chunksPath ||
      links?.outcomesPath ? (
        <div className="flex shrink-0 flex-wrap gap-x-3 gap-y-2 pt-1">
          {links.synthesisWorkbenchPath ? (
            <Link
              href={links.synthesisWorkbenchPath}
              className="inline-block text-sm font-medium text-sky-400 hover:text-sky-300 hover:underline"
            >
              Open workbench
            </Link>
          ) : null}
          {links.chunksPath ? (
            <Link
              href={links.chunksPath}
              className="inline-block text-sm font-medium text-sky-400/90 hover:text-sky-300 hover:underline"
            >
              Coding chunks
            </Link>
          ) : null}
          {links.outcomesPath ? (
            <Link
              href={links.outcomesPath}
              className="inline-block text-sm font-medium text-muted-foreground hover:text-foreground/90 hover:underline"
            >
              Outcomes
            </Link>
          ) : null}
          {links.chunkPath ? (
            <Link
              href={links.chunkPath}
              className="inline-block text-sm font-medium text-sky-400 hover:text-sky-300 hover:underline"
            >
              Open chunk in workspace
            </Link>
          ) : null}
          {links.interviewPath ? (
            <Link
              href={links.interviewPath}
              className="inline-block text-sm font-medium text-muted-foreground hover:text-foreground/90 hover:underline"
            >
              Sessions / transcripts
            </Link>
          ) : null}
          {links.recommendationPath ? (
            <Link
              href={links.recommendationPath}
              className="inline-block text-sm font-medium text-amber-400/90 hover:text-amber-600 dark:text-amber-400 hover:underline"
            >
              Open recommendation in workspace
            </Link>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function SourceDetailChromeBottom({ uri }: { uri: string }) {
  return (
    <div className="shrink-0 border-t border-border/40 bg-card/90 px-3 py-3">
      <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
        Resource URL
      </p>
      <code className="block max-h-24 overflow-y-auto break-all rounded-lg border border-border/40 bg-background/80 p-2 text-[11px] text-muted-foreground [scrollbar-gutter:stable]">
        {uri}
      </code>
    </div>
  );
}

/**
 * Viewport-level drawer that keeps its own scroll while leaving page content visible/scrollable.
 */
export function ProjectChatSourcesDrawer() {
  const { panel, closeSourcesPanel, setPanelView } = useProjectChatSources();

  useEffect(() => {
    if (!panel.open) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") closeSourcesPanel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [panel.open, closeSourcesPanel]);

  if (!panel.open) return null;

  return (
    <div
      className="pointer-events-none fixed inset-0 z-[100] flex justify-end"
      role="complementary"
      aria-labelledby="project-chat-sources-title"
    >
      <aside
        className="pointer-events-auto relative z-[101] flex h-full max-h-dvh w-full max-w-3xl shrink-0 flex-col border-l border-border/40 bg-card shadow-2xl shadow-black/40"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border/40 px-4 py-3">
          {panel.view === "detail" ? (
            <button
              type="button"
              onClick={() => setPanelView({ view: "list", detailIndex: 0 })}
              className="flex items-center gap-1 text-xs font-medium text-primary hover:text-primary/90"
            >
              <span aria-hidden>←</span> All sources
            </button>
          ) : (
            <h3
              id="project-chat-sources-title"
              className="text-sm font-semibold text-foreground"
            >
              {panel.sources.length} sources
            </h3>
          )}
          <button
            type="button"
            onClick={closeSourcesPanel}
            className="rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground/90"
            aria-label="Close"
          >
            ✕
          </button>
        </div>
        {panel.contextLine && panel.view === "list" && (
          <p className="shrink-0 border-b border-border/30 px-4 py-2.5 text-[11px] leading-snug text-muted-foreground">
            Sources for{" "}
            <span className="text-muted-foreground">
              {panel.contextLine.slice(0, 120)}
              {panel.contextLine.length > 120 ? "…" : ""}
            </span>
          </p>
        )}
        {panel.contextLine && panel.view === "detail" && (
          <p className="shrink-0 border-b border-border/30 px-4 py-2 text-[11px] leading-snug text-muted-foreground">
            <span className="font-medium text-foreground/85">
              Source {panel.detailIndex + 1} of {panel.sources.length}
            </span>
            <span className="mx-1.5 text-border">·</span>
            <span className="text-muted-foreground">
              {panel.contextLine.slice(0, 100)}
              {panel.contextLine.length > 100 ? "…" : ""}
            </span>
          </p>
        )}
        {panel.view === "list" ? (
          <div className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain p-3 [scrollbar-gutter:stable]">
            <ul className="space-y-3 pb-4">
              {panel.sources.map((s, idx) => {
                const listPreview = (s.previewSnippet ?? s.snippet).trim();
                const meta = formatSourceMetaLine(s);
                const sessionTitle = formatSourceSessionTitleLine(s);
                return (
                  <li key={`${s.uri}-${idx}`}>
                    <button
                      type="button"
                      onClick={() =>
                        setPanelView({ view: "detail", detailIndex: idx })
                      }
                      className="w-full overflow-hidden rounded-xl border border-border/40 bg-background/60 p-3 text-left transition hover:border-border/55"
                    >
                      <div className="mb-2 flex items-start gap-2.5">
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-border/50 bg-muted text-[10px] font-semibold tabular-nums text-foreground/90">
                          {idx + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-[11px] leading-snug text-muted-foreground">
                            {meta}
                          </p>
                          <p className="mt-0.5 line-clamp-2 text-sm font-semibold leading-snug text-foreground">
                            {sessionTitle}
                          </p>
                        </div>
                      </div>
                      {listPreview ? (
                        <blockquote className="line-clamp-4 border-l-2 border-sky-500/55 pl-2.5 text-left text-[11px] leading-relaxed text-muted-foreground">
                          {listPreview}
                        </blockquote>
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : (
          (() => {
            const s = panel.sources[panel.detailIndex];
            if (!s) return null;
            return (
              <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
                <div className="flex shrink-0 items-start gap-2 border-b border-border/30 px-3 py-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border/50 bg-muted text-xs font-semibold tabular-nums text-foreground">
                    {panel.detailIndex + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] leading-snug text-muted-foreground">
                      {formatSourceMetaLine(s)}
                    </p>
                    <p className="mt-0.5 text-sm font-semibold leading-snug text-foreground">
                      {formatSourceSessionTitleLine(s)}
                    </p>
                  </div>
                </div>
                <SourceDetailBody s={s} className="min-h-0 flex-1 px-3 pt-2" />
                <SourceDetailChromeBottom uri={s.uri} />
              </div>
            );
          })()
        )}
      </aside>
    </div>
  );
}
