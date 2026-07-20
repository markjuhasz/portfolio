"use client";

import { usePathname, useRouter } from "next/navigation";
import { useState, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { AnalysisThemeModal } from "@web/components/analysis-theme-modal";
import type { TranscriptCodingFilterPayload } from "@web/lib/interview-transcript-code-filter";
import { InterviewHighlightsList } from "../../../interviews/[interviewId]/interview-highlights-list";
import { InterviewChunksList, type ChunkRow } from "../../../interviews/[interviewId]/interview-chunks-list";
import {
  InterviewManualChunkModal,
  type CodebookOption,
  type CodeOption
} from "../../../interviews/[interviewId]/interview-manual-chunk-modal";

function getSelectionOffsets(container: Node): { start: number; end: number; text: string } | null {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return null;
  const range = sel.getRangeAt(0);
  const text = sel.toString().trim();
  if (!text) return null;
  if (!container.contains(range.startContainer) || !container.contains(range.endContainer)) {
    return null;
  }

  let current = 0;
  const nodeToOffset = new Map<Node, { start: number; end: number }>();

  function walk(node: Node): void {
    if (node.nodeType === Node.TEXT_NODE) {
      const len = (node.textContent || "").length;
      nodeToOffset.set(node, { start: current, end: current + len });
      current += len;
    } else {
      for (let i = 0; i < node.childNodes.length; i++) {
        walk(node.childNodes[i]!);
      }
    }
  }
  walk(container);

  const anchor = range.startContainer;
  const focus = range.endContainer;

  let startOffset = 0;
  let endOffset = 0;

  for (const [node, { start, end }] of nodeToOffset) {
    if (node === anchor) startOffset = start + range.startOffset;
    if (node === focus) endOffset = start + range.endOffset;
  }

  if (startOffset > endOffset) [startOffset, endOffset] = [endOffset, startOffset];
  return { start: startOffset, end: endOffset, text };
}

type Highlight = {
  id: string;
  quoteText: string;
  createdAt: Date | string;
};

type Props = {
  feedbackItemId: string;
  spaceId: string;
  projectId: string;
  bodyText: string;
  feedbackUpdatedAt: string;
  highlights: Highlight[];
  addFeedbackHighlight: (formData: FormData) => Promise<void>;
  deleteFeedbackHighlight: (formData: FormData) => Promise<void>;
  deleteFeedbackAnalysisChunk: (formData: FormData) => Promise<void>;
  summaryQueued?: boolean;
  summaryUnavailable?: boolean;
  analyzeQueued?: boolean;
  analyzeUnavailable?: boolean;
  highlightsQueued?: boolean;
  highlightsUnavailable?: boolean;
  analysisChunks: ChunkRow[];
  sessionCoding: {
    codebooks: CodebookOption[];
    codes: CodeOption[];
    defaultCodebookId: string | null;
  };
  transcriptCodingFilter: TranscriptCodingFilterPayload;
  isEditMode: boolean;
};

export function FeedbackSessionDetail({
  feedbackItemId,
  spaceId,
  projectId,
  bodyText,
  feedbackUpdatedAt,
  highlights,
  addFeedbackHighlight,
  deleteFeedbackHighlight,
  deleteFeedbackAnalysisChunk,
  summaryQueued,
  summaryUnavailable,
  analyzeQueued,
  analyzeUnavailable,
  highlightsQueued,
  highlightsUnavailable,
  analysisChunks,
  sessionCoding,
  transcriptCodingFilter,
  isEditMode
}: Props) {
  const pathname = usePathname();
  const router = useRouter();
  const bodyRef = useRef<HTMLDivElement>(null);
  const [hoveredHighlightId, setHoveredHighlightId] = useState<string | null>(null);
  const [activeHighlightId, setActiveHighlightId] = useState<string | null>(null);
  const highlightsRef = useRef(highlights);
  highlightsRef.current = highlights;
  const highlightIdsKey = useMemo(
    () => [...highlights.map(h => h.id)].sort().join("\0"),
    [highlights]
  );
  const [hoveredChunkId, setHoveredChunkId] = useState<string | null>(null);
  const [activeChunkId, setActiveChunkId] = useState<string | null>(null);
  const chunksRef = useRef(analysisChunks);
  chunksRef.current = analysisChunks;
  const chunkIdsKey = useMemo(
    () => [...analysisChunks.map(c => c.id)].sort().join("\0"),
    [analysisChunks]
  );
  const [themeModalOpen, setThemeModalOpen] = useState(false);
  const [pendingMode, setPendingMode] = useState<"summary" | "highlights" | null>(null);
  const [checkingThemes, setCheckingThemes] = useState(false);
  const [rightTab, setRightTab] = useState<"highlights" | "chunks">("chunks");
  const [chunkModalOpen, setChunkModalOpen] = useState(false);
  const [chunkDraft, setChunkDraft] = useState<{
    text: string;
    startCharIndex: number;
    endCharIndex: number;
  } | null>(null);
  const initialHighlightCount = highlights.length;

  const [selectedCodeIds, setSelectedCodeIds] = useState<Set<string> | null>(null);

  const chunksMatchingCodeFilter = useMemo(() => {
    if (selectedCodeIds === null || transcriptCodingFilter.codes.length === 0) {
      return analysisChunks;
    }
    return analysisChunks.filter(ch =>
      ch.assignments.some(a => selectedCodeIds.has(a.codeId))
    );
  }, [analysisChunks, selectedCodeIds, transcriptCodingFilter.codes.length]);

  const chunkListEmptyDueToCodeFilter =
    selectedCodeIds !== null &&
    analysisChunks.length > 0 &&
    chunksMatchingCodeFilter.length === 0;

  useEffect(() => {
    if (!activeChunkId) return;
    const ch = analysisChunks.find(c => c.id === activeChunkId);
    if (!ch) {
      setActiveChunkId(null);
      return;
    }
    if (
      selectedCodeIds !== null &&
      transcriptCodingFilter.codes.length > 0 &&
      !ch.assignments.some(a => selectedCodeIds.has(a.codeId))
    ) {
      setActiveChunkId(null);
    }
  }, [activeChunkId, analysisChunks, selectedCodeIds, transcriptCodingFilter.codes.length]);

  const openModalForMode = async (mode: "summary" | "highlights") => {
    setCheckingThemes(true);
    try {
      const res = await fetch(`/api/v1/projects/${encodeURIComponent(projectId)}/themes`);
      const themes: { id: string }[] = res.ok ? await res.json() : [];
      if (themes.length === 0) {
        submitAnalysis(mode, []);
        return;
      }
      setPendingMode(mode);
      setThemeModalOpen(true);
    } finally {
      setCheckingThemes(false);
    }
  };

  const closeModal = () => {
    setThemeModalOpen(false);
    setPendingMode(null);
  };

  const submitAnalysis = (mode: "summary" | "highlights", themeIds: string[]) => {
    const base = `/api/v1/projects/${encodeURIComponent(projectId)}/feedback/${encodeURIComponent(feedbackItemId)}`;
    const form = document.createElement("form");
    form.method = "POST";
    form.action =
      mode === "summary" ? `${base}/analyze-summary` : `${base}/analyze-highlights`;

    const addHidden = (name: string, value: string) => {
      const input = document.createElement("input");
      input.type = "hidden";
      input.name = name;
      input.value = value;
      form.appendChild(input);
    };

    addHidden("spaceId", spaceId);
    addHidden("projectId", projectId);
    themeIds.forEach(id => addHidden("themeIds", id));

    document.body.appendChild(form);
    form.submit();
  };

  const handleConfirmThemes = (themeIds: string[]) => {
    if (!pendingMode) return;
    submitAnalysis(pendingMode, themeIds);
  };

  const captureSelectionForChunk = () => {
    const el = bodyRef.current;
    if (!el) return;
    const off = getSelectionOffsets(el);
    if (!off) return;
    setChunkDraft({
      text: off.text,
      startCharIndex: off.start,
      endCharIndex: off.end
    });
    setChunkModalOpen(true);
    setRightTab("chunks");
  };

  const submitAddHighlight = () => {
    const el = bodyRef.current;
    if (!el) return;
    const off = getSelectionOffsets(el);
    if (!off?.text) return;
    const fd = new FormData();
    fd.set("feedbackItemId", feedbackItemId);
    fd.set("spaceId", spaceId);
    fd.set("projectId", projectId);
    fd.set("quoteText", off.text);
    void addFeedbackHighlight(fd).then(() => router.refresh());
  };

  useLayoutEffect(() => {
    const syncFromHash = () => {
      const chunkM = /^#chunk-(.+)$/.exec(window.location.hash);
      const chunkRaw = chunkM?.[1]?.trim();
      if (chunkRaw && chunksRef.current.some(c => c.id === chunkRaw)) {
        setActiveChunkId(chunkRaw);
        setActiveHighlightId(null);
        setRightTab("chunks");
        return;
      }
      const hlM = /^#highlight-(.+)$/.exec(window.location.hash);
      const hlRaw = hlM?.[1]?.trim();
      if (!hlRaw) return;
      if (!highlightsRef.current.some(h => h.id === hlRaw)) return;
      setActiveHighlightId(hlRaw);
      setActiveChunkId(null);
      setRightTab("highlights");
    };
    syncFromHash();
    window.addEventListener("hashchange", syncFromHash);
    return () => window.removeEventListener("hashchange", syncFromHash);
  }, [chunkIdsKey, highlightIdsKey, pathname]);

  useEffect(() => {
    if (!analyzeQueued) return;
    let cancelled = false;
    let attempts = 0;
    const baseline = feedbackUpdatedAt;
    const maxAttempts = 75;

    async function poll() {
      if (cancelled || attempts++ > maxAttempts) {
        if (!cancelled && attempts > maxAttempts) {
          const url = new URL(window.location.href);
          url.searchParams.delete("analyze");
          window.location.replace(url.toString());
        }
        return;
      }
      try {
        const [summaryRes, highlightsRes] = await Promise.all([
          fetch(
            `/api/v1/projects/${encodeURIComponent(projectId)}/feedback/${encodeURIComponent(feedbackItemId)}/summary-status`
          ),
          fetch(
            `/api/v1/projects/${encodeURIComponent(projectId)}/feedback/${encodeURIComponent(feedbackItemId)}/highlights`
          )
        ]);
        const summaryOk = summaryRes.ok;
        const highlightsOk = highlightsRes.ok;
        if (summaryOk || highlightsOk) {
          const summaryData: { updatedAt?: string } = summaryOk ? await summaryRes.json() : {};
          const highlightData: { id: string }[] = highlightsOk ? await highlightsRes.json() : [];
          const changed =
            (summaryData.updatedAt != null && summaryData.updatedAt !== baseline) ||
            highlightData.length !== initialHighlightCount;
          if (!cancelled && changed) {
            const url = new URL(window.location.href);
            url.searchParams.delete("analyze");
            window.location.replace(url.toString());
            return;
          }
        }
      } catch {
        /* retry */
      }
      if (!cancelled) {
        setTimeout(poll, 4000);
      }
    }

    poll();
    return () => {
      cancelled = true;
    };
  }, [analyzeQueued, feedbackItemId, projectId, feedbackUpdatedAt, initialHighlightCount]);

  useEffect(() => {
    if (!summaryQueued) return;
    let cancelled = false;
    const baseline = feedbackUpdatedAt;

    async function poll() {
      try {
        const res = await fetch(
          `/api/v1/projects/${encodeURIComponent(projectId)}/feedback/${encodeURIComponent(feedbackItemId)}/summary-status`
        );
        if (!res.ok) return;
        const data: { updatedAt?: string } = await res.json();
        if (!cancelled && data.updatedAt && data.updatedAt !== baseline) {
          const url = new URL(window.location.href);
          url.searchParams.delete("summary");
          window.location.replace(url.toString());
          return;
        }
      } catch {
        /* retry */
      }
      if (!cancelled) {
        setTimeout(poll, 4000);
      }
    }

    poll();
    return () => {
      cancelled = true;
    };
  }, [summaryQueued, feedbackUpdatedAt, feedbackItemId, projectId]);

  useEffect(() => {
    if (!highlightsQueued) return;
    let cancelled = false;
    const initialCount = highlights.length;

    async function poll() {
      try {
        const res = await fetch(
          `/api/v1/projects/${encodeURIComponent(projectId)}/feedback/${encodeURIComponent(feedbackItemId)}/highlights`
        );
        if (!res.ok) return;
        const data: { id: string }[] = await res.json();
        if (!cancelled && data.length !== initialCount) {
          const url = new URL(window.location.href);
          url.searchParams.delete("highlights");
          window.location.replace(url.toString());
          return;
        }
      } catch {
        /* ignore */
      }
      if (!cancelled) {
        setTimeout(poll, 4000);
      }
    }

    poll();
    return () => {
      cancelled = true;
    };
  }, [highlightsQueued, highlights.length, feedbackItemId, projectId]);

  const hasBody = bodyText.trim().length > 0;

  return (
    <>
      <div className="grid gap-6 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-foreground">Feedback text</h2>
            {hasBody && (
              <button
                type="button"
                onClick={() => openModalForMode("summary")}
                disabled={checkingThemes}
                className="rounded bg-muted px-3 py-1 text-xs font-medium text-foreground hover:bg-card disabled:opacity-50"
              >
                {checkingThemes ? "…" : "Generate summary"}
              </button>
            )}
          </div>
          {summaryQueued && (
            <p className="text-xs text-tertiary">Summary generation queued. The summary will update when ready.</p>
          )}
          {analyzeQueued && (
            <p className="text-xs text-tertiary">
              Analysis queued (summary + highlights). This page reloads when updates are saved.
            </p>
          )}
          {summaryUnavailable && (
            <p className="text-xs text-amber-600 dark:text-amber-400">
              Summary generation could not be queued. Check the worker/Redis setup.
            </p>
          )}
          {analyzeUnavailable && (
            <p className="text-xs text-amber-600 dark:text-amber-400">
              Analysis could not be queued. Check worker/Redis availability.
            </p>
          )}
          <div className="space-y-2">
            <div
              ref={bodyRef}
              className="max-h-[min(70vh,32rem)] overflow-y-auto rounded-md border border-border/40 bg-card/30 px-3 py-3 text-sm leading-relaxed text-foreground whitespace-pre-wrap"
            >
              {bodyText || (
                <span className="text-muted-foreground">No feedback text stored for this item.</span>
              )}
            </div>
            {hasBody && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={submitAddHighlight}
                  className="rounded border border-border/65 px-3 py-1 text-xs font-medium text-foreground hover:bg-muted"
                >
                  Add highlight from selection
                </button>
                <button
                  type="button"
                  onClick={captureSelectionForChunk}
                  className="rounded border border-border/65 px-3 py-1 text-xs font-medium text-foreground hover:bg-muted"
                >
                  Add coded chunk from selection
                </button>
                <form
                  action={`/api/v1/projects/${encodeURIComponent(projectId)}/feedback/${encodeURIComponent(feedbackItemId)}/analyze`}
                  method="post"
                  className="inline"
                >
                  <input type="hidden" name="spaceId" value={spaceId} />
                  <input type="hidden" name="projectId" value={projectId} />
                  <button
                    type="submit"
                    className="rounded border border-violet-500/50 bg-violet-950/20 px-3 py-1 text-xs font-medium text-foreground hover:bg-violet-950/35"
                  >
                    Run full analysis
                  </button>
                </form>
              </div>
            )}
          </div>
        </section>

        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-md border border-border/50 bg-muted/40 p-0.5">
              <button
                type="button"
                onClick={() => setRightTab("chunks")}
                className={`rounded px-2.5 py-1 text-xs font-medium ${
                  rightTab === "chunks"
                    ? "bg-card text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Chunks
              </button>
              <button
                type="button"
                onClick={() => setRightTab("highlights")}
                className={`rounded px-2.5 py-1 text-xs font-medium ${
                  rightTab === "highlights"
                    ? "bg-card text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Highlights
              </button>
            </div>
            {hasBody && rightTab === "highlights" && (
              <button
                type="button"
                onClick={() => openModalForMode("highlights")}
                disabled={checkingThemes}
                className="rounded border border-border/65 px-3 py-1 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-50"
              >
                {checkingThemes ? "…" : "Auto-select highlights"}
              </button>
            )}
          </div>
          {highlightsQueued && (
            <p className="text-xs text-tertiary">Highlight selection queued. New highlights will appear when ready.</p>
          )}
          {highlightsUnavailable && (
            <p className="text-xs text-amber-600 dark:text-amber-400">
              Highlight selection could not be queued. Check the worker/Redis setup.
            </p>
          )}
          <div className="md:sticky md:top-4">
            <div className="max-h-[calc(100vh-8rem)] overflow-y-auto">
              {rightTab === "highlights" ? (
                <InterviewHighlightsList
                  highlights={highlights}
                  spaceId={spaceId}
                  projectId={projectId}
                  feedbackItemId={feedbackItemId}
                  deleteHighlight={deleteFeedbackHighlight}
                  onHoverHighlight={setHoveredHighlightId}
                  onClickHighlight={id => {
                    setActiveHighlightId(current => (current === id ? null : id));
                    setActiveChunkId(null);
                  }}
                  activeHighlightId={activeHighlightId}
                  hoveredHighlightId={hoveredHighlightId}
                  isEditMode={isEditMode}
                />
              ) : (
                <InterviewChunksList
                  chunks={chunksMatchingCodeFilter}
                  spaceId={spaceId}
                  projectId={projectId}
                  feedbackItemId={feedbackItemId}
                  deleteAnalysisChunk={deleteFeedbackAnalysisChunk}
                  onHoverChunk={setHoveredChunkId}
                  onClickChunk={id => {
                    setActiveChunkId(current => (current === id ? null : id));
                    setActiveHighlightId(null);
                  }}
                  activeChunkId={activeChunkId}
                  hoveredChunkId={hoveredChunkId}
                  selectedCodeIds={selectedCodeIds}
                  emptyDueToCodeFilter={chunkListEmptyDueToCodeFilter}
                  isEditMode={isEditMode}
                />
              )}
            </div>
          </div>
        </section>
      </div>

      <InterviewManualChunkModal
        open={chunkModalOpen}
        onClose={() => {
          setChunkModalOpen(false);
          setChunkDraft(null);
        }}
        projectId={projectId}
        feedbackItemId={feedbackItemId}
        draft={chunkDraft}
        codebooks={sessionCoding.codebooks}
        codes={sessionCoding.codes}
        defaultCodebookId={sessionCoding.defaultCodebookId}
      />

      <AnalysisThemeModal
        open={themeModalOpen}
        projectId={projectId}
        mode={pendingMode ?? "summary"}
        onConfirm={handleConfirmThemes}
        onCancel={closeModal}
      />
    </>
  );
}
