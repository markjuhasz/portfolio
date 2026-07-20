"use client";

import { usePathname } from "next/navigation";
import { useState, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { AnalysisThemeModal } from "@web/components/analysis-theme-modal";
import type { TranscriptCodingFilterPayload } from "@web/lib/interview-transcript-code-filter";
import { InterviewTranscript, type TranscriptSegmentView } from "./interview-transcript";
import { TranscriptSpeakerLlmBanner } from "./transcript-speaker-llm-banner";
import { InterviewHighlightsList } from "./interview-highlights-list";
import { InterviewChunksList, type ChunkRow } from "./interview-chunks-list";
import {
  InterviewManualChunkModal,
  type CodebookOption,
  type CodeOption
} from "./interview-manual-chunk-modal";
import { InterviewChunkCodesModal } from "./interview-chunk-codes-modal";

type Highlight = {
  id: string;
  quoteText: string;
  createdAt: Date | string;
  startCharIndex?: number | null;
  endCharIndex?: number | null;
};

type Props = {
  transcriptText: string | null;
  transcriptSegments: TranscriptSegmentView[];
  highlights: Highlight[];
  interviewId: string;
  spaceId: string;
  projectId: string;
  addHighlight: (formData: FormData) => Promise<void>;
  deleteHighlight: (formData: FormData) => Promise<void>;
  renameTranscriptSpeaker: (formData: FormData) => Promise<void>;
  importForm: React.ReactNode;
  transcriptReplaceForm: React.ReactNode | null;
  summaryQueued?: boolean;
  summaryUnavailable?: boolean;
  analyzeQueued?: boolean;
  analyzeUnavailable?: boolean;
  /** ISO timestamp from server for detecting summary job completion while `summaryQueued`. */
  interviewUpdatedAt: string;
  highlightsQueued?: boolean;
  highlightsUnavailable?: boolean;
  transcriptCodingFilter: TranscriptCodingFilterPayload;
  isEditMode: boolean;
  analysisChunks: ChunkRow[];
  interviewCoding: {
    codebooks: CodebookOption[];
    codes: CodeOption[];
    defaultCodebookId: string | null;
  };
  deleteAnalysisChunk: (formData: FormData) => Promise<void>;
  applyTranscriptSpeakerLlmAugment: (formData: FormData) => Promise<void>;
  showTranscriptSpeakerLlmAugment: boolean;
};

export function InterviewDetailContent({
  transcriptText,
  transcriptSegments,
  highlights,
  interviewId,
  spaceId,
  projectId,
  addHighlight,
  deleteHighlight,
  renameTranscriptSpeaker,
  importForm,
  transcriptReplaceForm,
  summaryQueued,
  summaryUnavailable,
  analyzeQueued,
  analyzeUnavailable,
  interviewUpdatedAt,
  highlightsQueued,
  highlightsUnavailable,
  transcriptCodingFilter,
  isEditMode,
  analysisChunks,
  interviewCoding,
  deleteAnalysisChunk,
  applyTranscriptSpeakerLlmAugment,
  showTranscriptSpeakerLlmAugment
}: Props) {
  const pathname = usePathname();
  const [hoveredHighlightId, setHoveredHighlightId] = useState<string | null>(null);
  const [activeHighlightId, setActiveHighlightId] = useState<string | null>(null);
  const highlightsRef = useRef(highlights);
  highlightsRef.current = highlights;
  const highlightIdsKey = useMemo(
    () => [...highlights.map((h) => h.id)].sort().join("\0"),
    [highlights]
  );
  const [hoveredChunkId, setHoveredChunkId] = useState<string | null>(null);
  const [activeChunkId, setActiveChunkId] = useState<string | null>(null);
  const chunksRef = useRef(analysisChunks);
  chunksRef.current = analysisChunks;
  const chunkIdsKey = useMemo(
    () => [...analysisChunks.map((c) => c.id)].sort().join("\0"),
    [analysisChunks]
  );
  const [themeModalOpen, setThemeModalOpen] = useState(false);
  const [pendingMode, setPendingMode] = useState<"summary" | "highlights" | null>(null);
  const [checkingThemes, setCheckingThemes] = useState(false);
  const [rightTab, setRightTab] = useState<"highlights" | "chunks">("chunks");
  const [chunkModalOpen, setChunkModalOpen] = useState(false);
  const [chunkCodesModalOpen, setChunkCodesModalOpen] = useState(false);
  const [chunkCodesChunkId, setChunkCodesChunkId] = useState<string | null>(null);
  const [chunkDraft, setChunkDraft] = useState<{
    text: string;
    startCharIndex: number;
    endCharIndex: number;
    transcriptSegmentId?: string;
  } | null>(null);
  const hasTranscript = transcriptText != null && transcriptText.length > 0;
  const initialHighlightCount = highlights.length;

  const [selectedCodeIds, setSelectedCodeIds] = useState<Set<string> | null>(null);

  const chunksMatchingCodeFilter = useMemo(() => {
    if (selectedCodeIds === null || transcriptCodingFilter.codes.length === 0) {
      return analysisChunks;
    }
    return analysisChunks.filter((ch) =>
      ch.assignments.some((a) => selectedCodeIds.has(a.codeId))
    );
  }, [analysisChunks, selectedCodeIds, transcriptCodingFilter.codes.length]);

  const activeChunkForCodesModal = useMemo(() => {
    if (!chunkCodesChunkId) return null;
    return analysisChunks.find((c) => c.id === chunkCodesChunkId) ?? null;
  }, [analysisChunks, chunkCodesChunkId]);

  const chunkListEmptyDueToCodeFilter =
    selectedCodeIds !== null &&
    analysisChunks.length > 0 &&
    chunksMatchingCodeFilter.length === 0;

  useEffect(() => {
    if (!activeChunkId) return;
    const ch = analysisChunks.find((c) => c.id === activeChunkId);
    if (!ch) {
      setActiveChunkId(null);
      return;
    }
    if (
      selectedCodeIds !== null &&
      transcriptCodingFilter.codes.length > 0 &&
      !ch.assignments.some((a) => selectedCodeIds.has(a.codeId))
    ) {
      setActiveChunkId(null);
    }
  }, [activeChunkId, analysisChunks, selectedCodeIds, transcriptCodingFilter.codes.length]);

  const openModalForMode = async (mode: "summary" | "highlights") => {
    setCheckingThemes(true);
    try {
      const res = await fetch(
        `/api/v1/projects/${encodeURIComponent(projectId)}/themes`
      );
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
    const form = document.createElement("form");
    form.method = "POST";
    form.action =
      mode === "summary"
        ? `/api/v1/interviews/${encodeURIComponent(interviewId)}/analyze-summary`
        : `/api/v1/interviews/${encodeURIComponent(interviewId)}/analyze-highlights`;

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

  useLayoutEffect(() => {
    const syncFromHash = () => {
      const chunkM = /^#chunk-(.+)$/.exec(window.location.hash);
      const chunkRaw = chunkM?.[1]?.trim();
      if (chunkRaw && chunksRef.current.some((c) => c.id === chunkRaw)) {
        setActiveChunkId(chunkRaw);
        setActiveHighlightId(null);
        setRightTab("chunks");
        return;
      }
      const hlM = /^#highlight-(.+)$/.exec(window.location.hash);
      const hlRaw = hlM?.[1]?.trim();
      if (!hlRaw) return;
      if (!highlightsRef.current.some((h) => h.id === hlRaw)) return;
      setActiveHighlightId(hlRaw);
      setActiveChunkId(null);
      setRightTab("highlights");
    };
    syncFromHash();
    window.addEventListener("hashchange", syncFromHash);
    return () => window.removeEventListener("hashchange", syncFromHash);
  }, [chunkIdsKey, highlightIdsKey, pathname]);

  useEffect(() => {
    if (!activeHighlightId) return;
    const el = document.getElementById(`highlight-${activeHighlightId}`);
    if (!el) return;

    let scrollContainer: HTMLElement | null = el.parentElement;
    while (scrollContainer) {
      const style = window.getComputedStyle(scrollContainer);
      const canScrollY =
        (style.overflowY === "auto" || style.overflowY === "scroll") &&
        scrollContainer.scrollHeight > scrollContainer.clientHeight;
      if (canScrollY) {
        break;
      }
      scrollContainer = scrollContainer.parentElement;
    }

    if (!scrollContainer) {
      el.scrollIntoView({ block: "center", behavior: "smooth" });
      return;
    }

    const containerRect = scrollContainer.getBoundingClientRect();
    const elementRect = el.getBoundingClientRect();
    const elementOffsetWithinContainer =
      elementRect.top - containerRect.top + scrollContainer.scrollTop;
    const targetScrollTop =
      elementOffsetWithinContainer -
      scrollContainer.clientHeight / 2 +
      elementRect.height / 2;

    scrollContainer.scrollTo({
      top: targetScrollTop,
      behavior: "smooth"
    });
  }, [activeHighlightId]);

  useEffect(() => {
    if (!activeChunkId) return;
    const el = document.getElementById(`chunk-${activeChunkId}`);
    if (!el) return;

    let scrollContainer: HTMLElement | null = el.parentElement;
    while (scrollContainer) {
      const style = window.getComputedStyle(scrollContainer);
      const canScrollY =
        (style.overflowY === "auto" || style.overflowY === "scroll") &&
        scrollContainer.scrollHeight > scrollContainer.clientHeight;
      if (canScrollY) {
        break;
      }
      scrollContainer = scrollContainer.parentElement;
    }

    if (!scrollContainer) {
      el.scrollIntoView({ block: "center", behavior: "smooth" });
      return;
    }

    const containerRect = scrollContainer.getBoundingClientRect();
    const elementRect = el.getBoundingClientRect();
    const elementOffsetWithinContainer =
      elementRect.top - containerRect.top + scrollContainer.scrollTop;
    const targetScrollTop =
      elementOffsetWithinContainer -
      scrollContainer.clientHeight / 2 +
      elementRect.height / 2;

    scrollContainer.scrollTo({
      top: targetScrollTop,
      behavior: "smooth"
    });
  }, [activeChunkId]);

  // When summary generation is queued, poll until the interview row updates (summary write bumps updatedAt).
  useEffect(() => {
    if (!analyzeQueued) return;
    let cancelled = false;
    let attempts = 0;
    const baseline = interviewUpdatedAt;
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
          fetch(`/api/v1/interviews/${encodeURIComponent(interviewId)}/summary-status`),
          fetch(`/api/v1/interviews/${encodeURIComponent(interviewId)}/highlights`)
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
  }, [analyzeQueued, interviewId, interviewUpdatedAt, initialHighlightCount]);

  useEffect(() => {
    if (!summaryQueued) return;
    let cancelled = false;
    const baseline = interviewUpdatedAt;

    async function poll() {
      try {
        const res = await fetch(
          `/api/v1/interviews/${encodeURIComponent(interviewId)}/summary-status`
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
  }, [summaryQueued, interviewUpdatedAt, interviewId]);

  // When a highlight auto-selection job is queued, poll for changes and refresh.
  useEffect(() => {
    if (!highlightsQueued) return;
    let cancelled = false;
    const initialCount = highlights.length;

    async function poll() {
      try {
        const res = await fetch(
          `/api/v1/interviews/${encodeURIComponent(interviewId)}/highlights`
        );
        if (!res.ok) return;
        const data: { id: string }[] = await res.json();
        if (!cancelled && data.length !== initialCount) {
          // Reload the page without the highlights=queued param so helper text disappears.
          const url = new URL(window.location.href);
          url.searchParams.delete("highlights");
          window.location.replace(url.toString());
          return;
        }
      } catch {
        // Ignore polling errors; try again on next tick.
      }
      if (!cancelled) {
        setTimeout(poll, 4000);
      }
    }

    poll();
    return () => {
      cancelled = true;
    };
  }, [highlightsQueued, highlights.length, interviewId]);

  return (
    <>
      <div className="grid gap-6 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] xl:grid-cols-[minmax(0,2.25fr)_minmax(0,1fr)] 2xl:grid-cols-[minmax(0,2.5fr)_minmax(0,1fr)]">
        <section className="min-w-0 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-foreground">Transcript</h2>
            {hasTranscript && (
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
            <p key="banner-summary-queued" className="text-xs text-tertiary">
              Summary generation queued. The summary will update when ready.
            </p>
          )}
          {analyzeQueued && (
            <p key="banner-analyze-queued" className="text-xs text-tertiary">
              Analysis queued (summary + highlights). This page reloads when updates are saved.
            </p>
          )}
          {summaryUnavailable && (
            <p key="banner-summary-unavailable" className="text-xs text-amber-600 dark:text-amber-400">
              Summary generation could not be queued. Check the worker/Redis setup.
            </p>
          )}
          {analyzeUnavailable && (
            <p key="banner-analyze-unavailable" className="text-xs text-amber-600 dark:text-amber-400">
              Analysis could not be queued. Check worker/Redis availability.
            </p>
          )}
          {hasTranscript ? (
            <div className="space-y-3">
              <TranscriptSpeakerLlmBanner
                applyTranscriptSpeakerLlmAugment={applyTranscriptSpeakerLlmAugment}
                interviewId={interviewId}
                spaceId={spaceId}
                projectId={projectId}
                visible={showTranscriptSpeakerLlmAugment}
              />
              <InterviewTranscript
                key="transcript-body"
                transcriptText={transcriptText}
                segments={transcriptSegments}
                highlights={highlights}
                hoveredHighlightId={hoveredHighlightId}
                activeHighlightId={activeHighlightId}
                analysisChunks={analysisChunks}
                hoveredChunkId={hoveredChunkId}
                activeChunkId={activeChunkId}
                interviewId={interviewId}
                spaceId={spaceId}
                projectId={projectId}
                addHighlight={addHighlight}
                renameTranscriptSpeaker={renameTranscriptSpeaker}
                transcriptCodingFilter={transcriptCodingFilter}
                selectedCodeIds={selectedCodeIds}
                onSelectedCodeIdsChange={setSelectedCodeIds}
                onRequestManualChunk={args => {
                  setChunkDraft(args);
                  setChunkModalOpen(true);
                  setRightTab("chunks");
                }}
              />
              {transcriptReplaceForm}
            </div>
          ) : (
            importForm
          )}
        </section>

        <section className="min-w-0 space-y-3">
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
            {hasTranscript && rightTab === "highlights" && (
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
            <p className="text-xs text-tertiary">
              Highlight selection queued. New highlights will appear when ready.
            </p>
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
                  interviewId={interviewId}
                  deleteHighlight={deleteHighlight}
                  onHoverHighlight={setHoveredHighlightId}
                  onClickHighlight={(id) => {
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
                  interviewId={interviewId}
                  deleteAnalysisChunk={deleteAnalysisChunk}
                  onHoverChunk={setHoveredChunkId}
                  onClickChunk={(id) => {
                    setActiveChunkId(current => (current === id ? null : id));
                    setActiveHighlightId(null);
                  }}
                  onEditChunkCodes={(id) => {
                    setChunkCodesChunkId(id);
                    setChunkCodesModalOpen(true);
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
        interviewId={interviewId}
        draft={chunkDraft}
        codebooks={interviewCoding.codebooks}
        codes={interviewCoding.codes}
        defaultCodebookId={interviewCoding.defaultCodebookId}
      />

      <InterviewChunkCodesModal
        open={chunkCodesModalOpen}
        onClose={() => setChunkCodesModalOpen(false)}
        projectId={projectId}
        spaceId={spaceId}
        chunk={activeChunkForCodesModal}
        projectCodes={interviewCoding.codes.map(c => ({ id: c.id, label: c.label }))}
        codebookOptions={interviewCoding.codebooks}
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

