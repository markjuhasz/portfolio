"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  type Dispatch,
  type SetStateAction
} from "react";
import { useRouter } from "next/navigation";
import { Pencil } from "lucide-react";
import type { TranscriptCodingFilterPayload } from "@web/lib/interview-transcript-code-filter";
import { segmentBodyRangesInFull } from "@web/lib/transcript-parse";

export type TranscriptSegmentView = {
  id: string;
  sequenceIndex: number;
  speakerLabel: string | null;
  redactedText: string;
  startMs: number | null;
};

type HighlightForTranscript = {
  id: string;
  quoteText: string;
  startCharIndex?: number | null;
  endCharIndex?: number | null;
};

type ChunkForTranscript = {
  id: string;
  text: string;
  startCharIndex: number | null;
  endCharIndex: number | null;
};

const SPEAKER_NONE = "__none__";

function speakerKey(label: string | null): string {
  return label ?? SPEAKER_NONE;
}

function chipLabel(key: string): string {
  return key === SPEAKER_NONE ? "Unlabeled" : key;
}

function formatTimestamp(ms: number | null): string | null {
  if (ms == null) return null;
  const totalSec = Math.floor(ms / 1000);
  const s = totalSec % 60;
  const m = Math.floor(totalSec / 60) % 60;
  const h = Math.floor(totalSec / 3600);
  if (h > 0) {
    return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }
  return `${m}:${String(s).padStart(2, "0")}`;
}

type Props = {
  transcriptText: string;
  segments: TranscriptSegmentView[];
  highlights: HighlightForTranscript[];
  hoveredHighlightId: string | null;
  activeHighlightId: string | null;
  analysisChunks: ChunkForTranscript[];
  hoveredChunkId: string | null;
  activeChunkId: string | null;
  interviewId: string;
  spaceId: string;
  projectId: string;
  addHighlight: (formData: FormData) => Promise<void>;
  renameTranscriptSpeaker: (formData: FormData) => Promise<void>;
  transcriptCodingFilter: TranscriptCodingFilterPayload;
  selectedCodeIds: Set<string> | null;
  onSelectedCodeIdsChange: Dispatch<SetStateAction<Set<string> | null>>;
  onRequestManualChunk?: (args: {
    text: string;
    startCharIndex: number;
    endCharIndex: number;
    transcriptSegmentId?: string;
  }) => void;
};

function segmentIdForCharRange(
  rangesOk: boolean,
  bodyRanges: { start: number; end: number }[],
  segmentIds: string[],
  selStart: number,
  selEnd: number
): string | undefined {
  if (!rangesOk || bodyRanges.length !== segmentIds.length) return undefined;
  for (let i = 0; i < segmentIds.length; i++) {
    const r = bodyRanges[i]!;
    if (selEnd > r.start && selStart < r.end) return segmentIds[i];
  }
  return undefined;
}

type SegmentLayoutSelectionCtx = {
  bodyRanges: { start: number; end: number }[];
  segments: { id: string }[];
};

/** Map DOM selection to [start,end) in `transcriptText` (reconstructed redactedText with speaker prefixes). */
function getSelectionOffsets(
  container: Node,
  layout: SegmentLayoutSelectionCtx | undefined
): { start: number; end: number } | null {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return null;
  const range = sel.getRangeAt(0);
  if (!sel.toString().trim()) return null;
  if (!container.contains(range.startContainer) || !container.contains(range.endContainer)) {
    return null;
  }

  const nodeToOffset = new Map<Node, { start: number; end: number }>();

  if (
    layout &&
    layout.segments.length > 0 &&
    layout.bodyRanges.length === layout.segments.length
  ) {
    const segLayout = layout;
    const idToIdx = new Map(segLayout.segments.map((s, i) => [s.id, i]));
    const runBySeg = new Map<string, number>();

    function walkSeg(node: Node): void {
      if (node.nodeType === Node.TEXT_NODE) {
        const el = node.parentElement;
        if (el?.closest(".transcript-speaker-cell")) return;
        const row = el?.closest("[data-transcript-segment]") as HTMLElement | null;
        const segId = row?.dataset.transcriptSegment;
        if (!segId) return;
        const idx = idToIdx.get(segId);
        if (idx === undefined) return;
        const len = (node.textContent || "").length;
        const run = runBySeg.get(segId) ?? 0;
        const br = segLayout.bodyRanges[idx]!;
        const base = br.start + run;
        nodeToOffset.set(node, { start: base, end: base + len });
        runBySeg.set(segId, run + len);
      } else {
        for (let i = 0; i < node.childNodes.length; i++) {
          walkSeg(node.childNodes[i]!);
        }
      }
    }
    walkSeg(container);
  } else {
    let current = 0;
    function walkFlat(node: Node): void {
      if (node.nodeType === Node.TEXT_NODE) {
        const el = node.parentElement;
        if (el?.closest(".transcript-speaker-cell")) {
          return;
        }
        const len = (node.textContent || "").length;
        nodeToOffset.set(node, { start: current, end: current + len });
        current += len;
      } else {
        for (let i = 0; i < node.childNodes.length; i++) {
          walkFlat(node.childNodes[i]!);
        }
      }
    }
    walkFlat(container);
  }

  const anchor = range.startContainer;
  const focus = range.endContainer;

  let startOffset = 0;
  let endOffset = 0;

  for (const [node, { start, end }] of nodeToOffset) {
    if (node === anchor) startOffset = start + range.startOffset;
    if (node === focus) endOffset = start + range.endOffset;
  }

  if (startOffset > endOffset) [startOffset, endOffset] = [endOffset, startOffset];
  return { start: startOffset, end: endOffset };
}

function normalizeSelectionText(s: string): string {
  return s.replace(/\r\n/g, "\n");
}

/** Shrink [start,end) to trimmed quote; indices are in full transcript space. */
function trimRangeToQuoteInTranscript(
  transcriptText: string,
  start: number,
  end: number
): { start: number; end: number; text: string } | null {
  if (start < 0 || end > transcriptText.length || start >= end) return null;
  const raw = transcriptText.slice(start, end);
  const text = raw.trim();
  if (!text) return null;
  const lead = raw.indexOf(text);
  if (lead < 0) return null;
  return { start: start + lead, end: start + lead + text.length, text };
}

/** Selected quote in transcript (clicked list item). */
const TRANSCRIPT_SELECTED_CLASSES =
  "bg-purple-500/30 underline decoration-purple-400 decoration-2 underline-offset-2";

/** Hover preview on another list item — violet band aligned with code-filter chips on this page. */
const TRANSCRIPT_PREVIEW_CLASSES =
  "bg-violet-500/22 underline decoration-violet-400/80 decoration-2 underline-offset-2";

type LocalPaintInterval = {
  start: number;
  end: number;
  kind: "selected-hl" | "selected-chunk" | "preview";
};

function resolveMidVariant(
  mid: number,
  intervals: LocalPaintInterval[]
): "plain" | "selected-hl" | "selected-chunk" | "preview" {
  const hits = intervals.filter((iv) => mid >= iv.start && mid < iv.end);
  if (hits.some((h) => h.kind === "selected-hl")) return "selected-hl";
  if (hits.some((h) => h.kind === "selected-chunk")) return "selected-chunk";
  if (hits.some((h) => h.kind === "preview")) return "preview";
  return "plain";
}

function spanClassForPaintVariant(
  v: "selected-hl" | "selected-chunk" | "preview",
  segId: string,
  primaryHlSeg: string | null,
  primaryChSeg: string | null
): string {
  if (v === "preview") {
    return `transcript-preview-target ${TRANSCRIPT_PREVIEW_CLASSES}`;
  }
  if (v === "selected-hl") {
    const active = segId === primaryHlSeg ? "transcript-highlight-active " : "";
    return `${active}${TRANSCRIPT_SELECTED_CLASSES}`;
  }
  const active = segId === primaryChSeg ? "transcript-chunk-active " : "";
  return `${active}${TRANSCRIPT_SELECTED_CLASSES}`;
}

function renderBodyWithIntervals(
  body: string,
  intervals: LocalPaintInterval[],
  segId: string,
  primaryHlSeg: string | null,
  primaryChSeg: string | null
): React.ReactNode {
  if (intervals.length === 0 || body.length === 0) return body;

  const cuts = new Set<number>([0, body.length]);
  for (const iv of intervals) {
    const a = Math.max(0, Math.min(iv.start, body.length));
    const b = Math.max(0, Math.min(iv.end, body.length));
    cuts.add(a);
    cuts.add(b);
  }
  const sorted = [...cuts].sort((x, y) => x - y);
  const parts: React.ReactNode[] = [];

  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i]!;
    const b = sorted[i + 1]!;
    if (a === b) continue;
    const mid = (a + b) / 2;
    const variant = resolveMidVariant(mid, intervals);
    const slice = body.slice(a, b);
    if (variant === "plain") {
      parts.push(slice);
    } else {
      parts.push(
        <span key={`${segId}-${a}-${b}`} className={spanClassForPaintVariant(variant, segId, primaryHlSeg, primaryChSeg)}>
          {slice}
        </span>
      );
    }
  }

  return <>{parts}</>;
}

function pushIntersectedInterval(
  out: LocalPaintInterval[],
  fullRange: { start: number; end: number } | null,
  segFull: { start: number; end: number },
  bodyLen: number,
  kind: LocalPaintInterval["kind"]
): void {
  if (!fullRange) return;
  const lo = Math.max(fullRange.start, segFull.start);
  const hi = Math.min(fullRange.end, segFull.end);
  if (lo >= hi) return;
  const start = lo - segFull.start;
  const end = hi - segFull.start;
  if (start < 0 || end > bodyLen || start >= end) return;
  out.push({ start, end, kind });
}

function highlightRangeInFullTranscript(
  quote: string,
  transcriptText: string
): { start: number; end: number } | null {
  const start = transcriptText.indexOf(quote);
  if (start < 0) return null;
  return { start, end: start + quote.length };
}

function resolveHighlightPaintRange(
  h: HighlightForTranscript | undefined,
  transcriptText: string
): { start: number; end: number } | null {
  if (!h?.quoteText) return null;
  const s = h.startCharIndex ?? null;
  const e = h.endCharIndex ?? null;
  if (s != null && e != null && s >= 0 && e <= transcriptText.length && s < e) {
    const slice = transcriptText.slice(s, e);
    if (slice === h.quoteText) {
      return { start: s, end: e };
    }
  }
  return highlightRangeInFullTranscript(h.quoteText, transcriptText);
}

function chunkRangeInFullTranscript(
  chunk: { text: string; startCharIndex: number | null; endCharIndex: number | null },
  transcriptText: string
): { start: number; end: number } | null {
  const { startCharIndex: s, endCharIndex: e, text } = chunk;
  if (s != null && e != null && s >= 0 && e <= transcriptText.length && s < e) {
    const slice = transcriptText.slice(s, e);
    if (
      slice === text ||
      (text.trim().length > 0 && slice.trim().length > 0 && slice.trim() === text.trim())
    ) {
      return { start: s, end: e };
    }
  }
  const t = text.trim();
  return t ? highlightRangeInFullTranscript(t, transcriptText) : null;
}

/** Scroll so the substring [start, end) of `container`'s text content is brought into view (no DOM mutation). */
function scrollTextRangeIntoView(container: HTMLElement, start: number, end: number): void {
  if (start >= end) return;
  const range = document.createRange();
  let acc = 0;
  let startNode: Node | null = null;
  let startOff = 0;
  let endNode: Node | null = null;
  let endOff = 0;

  function walk(node: Node): void {
    if (endNode) return;
    if (node.nodeType === Node.TEXT_NODE) {
      const el = node.parentElement;
      if (el?.closest(".transcript-speaker-cell")) {
        return;
      }
      const len = (node.textContent ?? "").length;
      const nextAcc = acc + len;
      if (startNode === null && nextAcc > start) {
        startNode = node;
        startOff = start - acc;
      }
      if (startNode !== null && nextAcc >= end) {
        endNode = node;
        endOff = end - acc;
        return;
      }
      acc = nextAcc;
    } else {
      for (let i = 0; i < node.childNodes.length; i++) {
        walk(node.childNodes[i]!);
      }
    }
  }

  walk(container);
  if (!startNode || !endNode) return;
  try {
    range.setStart(startNode, startOff);
    range.setEnd(endNode, endOff);
  } catch {
    return;
  }
  const anchor =
    range.startContainer.nodeType === Node.TEXT_NODE
      ? range.startContainer.parentElement
      : (range.startContainer as HTMLElement | null);
  if (!anchor) return;

  const rect = anchor.getBoundingClientRect();
  const elementMiddle = rect.top + window.scrollY + rect.height / 2;
  const targetScrollTop = elementMiddle - window.innerHeight / 2;

  window.scrollTo({
    top: targetScrollTop,
    behavior: "smooth"
  });
}

export function InterviewTranscript({
  transcriptText,
  segments,
  highlights,
  hoveredHighlightId,
  activeHighlightId,
  analysisChunks,
  hoveredChunkId,
  activeChunkId,
  interviewId,
  spaceId,
  projectId,
  addHighlight,
  renameTranscriptSpeaker,
  transcriptCodingFilter,
  selectedCodeIds,
  onSelectedCodeIdsChange,
  onRequestManualChunk
}: Props) {
  const router = useRouter();
  const [renamePending, startRenameTransition] = useTransition();
  const [editingSegmentId, setEditingSegmentId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [renameError, setRenameError] = useState<string | null>(null);
  /** When true, every turn with this speaker name; when false, only the edited segment. */
  const [renameAll, setRenameAll] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const addHighlightToolbarRef = useRef<HTMLDivElement>(null);
  const [search, setSearch] = useState("");
  const [selectedSpeakers, setSelectedSpeakers] = useState<Set<string> | null>(null);

  const codeOptions = transcriptCodingFilter.codes;
  const codeIdsBySegmentId = transcriptCodingFilter.codeIdsBySegmentId;

  const [tooltip, setTooltip] = useState<{
    text: string;
    start: number;
    end: number;
    top: number;
    left: number;
    transcriptSegmentId?: string;
  } | null>(null);

  const speakerOptions = useMemo(() => {
    const keys = new Set<string>();
    for (const s of segments) {
      keys.add(speakerKey(s.speakerLabel));
    }
    return [...keys].sort((a, b) => {
      if (a === SPEAKER_NONE) return 1;
      if (b === SPEAKER_NONE) return -1;
      return a.localeCompare(b);
    });
  }, [segments]);

  const visibleSegments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return segments.filter((seg) => {
      if (selectedSpeakers !== null && !selectedSpeakers.has(speakerKey(seg.speakerLabel))) {
        return false;
      }
      if (selectedCodeIds !== null && codeOptions.length > 0) {
        const assigned = new Set(codeIdsBySegmentId[seg.id] ?? []);
        const hit = [...selectedCodeIds].some((id) => assigned.has(id));
        if (!hit) {
          return false;
        }
      }
      if (q && !seg.redactedText.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [
    segments,
    selectedSpeakers,
    selectedCodeIds,
    codeOptions.length,
    codeIdsBySegmentId,
    search
  ]);

  const cancelSpeakerRename = useCallback(() => {
    setEditingSegmentId(null);
    setRenameDraft("");
    setRenameError(null);
    setRenameAll(false);
  }, []);

  const commitSpeakerRename = useCallback(() => {
    if (editingSegmentId === null) return;
    const row = segments.find((s) => s.id === editingSegmentId);
    if (!row) {
      cancelSpeakerRename();
      return;
    }
    const trimmed = renameDraft.trim();
    if (!trimmed) {
      setRenameError("Enter a name.");
      return;
    }
    if (trimmed.length > 120) {
      setRenameError("Max 120 characters.");
      return;
    }
    const prev = row.speakerLabel;
    if (trimmed === (prev ?? "")) {
      cancelSpeakerRename();
      return;
    }
    startRenameTransition(async () => {
      const fd = new FormData();
      fd.set("interviewId", interviewId);
      fd.set("spaceId", spaceId);
      fd.set("projectId", projectId);
      fd.set("oldSpeakerLabel", prev ?? "");
      fd.set("newSpeakerLabel", trimmed);
      fd.set("renameScope", renameAll ? "all" : "thisTurn");
      if (!renameAll) {
        fd.set("segmentId", editingSegmentId);
      }
      await renameTranscriptSpeaker(fd);
      cancelSpeakerRename();
      router.refresh();
    });
  }, [
    editingSegmentId,
    renameDraft,
    segments,
    interviewId,
    spaceId,
    projectId,
    renameTranscriptSpeaker,
    renameAll,
    router,
    cancelSpeakerRename,
    startRenameTransition
  ]);

  const bodyRanges = useMemo(
    () => segmentBodyRangesInFull(segments, transcriptText),
    [segments, transcriptText]
  );
  const rangesOk = bodyRanges.length === segments.length && segments.length > 0;

  const toggleSpeaker = useCallback(
    (key: string) => {
      setSelectedSpeakers((prev) => {
        if (prev === null) {
          return new Set([key]);
        }
        const next = new Set(prev);
        if (next.has(key)) {
          next.delete(key);
        } else {
          next.add(key);
        }
        if (next.size === 0 || next.size === speakerOptions.length) {
          return null;
        }
        return next;
      });
    },
    [speakerOptions.length]
  );

  const clearSpeakerFilter = useCallback(() => {
    setSelectedSpeakers(null);
  }, []);

  const toggleCode = useCallback(
    (codeId: string) => {
      onSelectedCodeIdsChange((prev) => {
        if (prev === null) {
          return new Set([codeId]);
        }
        const next = new Set(prev);
        if (next.has(codeId)) {
          next.delete(codeId);
        } else {
          next.add(codeId);
        }
        if (next.size === 0 || next.size === codeOptions.length) {
          return null;
        }
        return next;
      });
    },
    [codeOptions.length, onSelectedCodeIdsChange]
  );

  const clearCodeFilter = useCallback(() => {
    onSelectedCodeIdsChange(null);
  }, [onSelectedCodeIdsChange]);

  const handleMouseUp = useCallback(() => {
    if (!containerRef.current) return;
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) {
      setTooltip(null);
      return;
    }
    const layout =
      segments.length > 0 && rangesOk && bodyRanges.length === segments.length
        ? { bodyRanges, segments }
        : undefined;
    const raw = getSelectionOffsets(containerRef.current, layout);
    if (!raw) {
      setTooltip(null);
      return;
    }
    const rawSlice = transcriptText.slice(raw.start, raw.end);
    if (normalizeSelectionText(rawSlice) !== normalizeSelectionText(sel.toString())) {
      setTooltip(null);
      return;
    }
    const trimmed = trimRangeToQuoteInTranscript(transcriptText, raw.start, raw.end);
    if (!trimmed) {
      setTooltip(null);
      return;
    }
    const range = sel.getRangeAt(0);
    const rect = range.getBoundingClientRect();
    const transcriptSegmentId = segmentIdForCharRange(
      rangesOk,
      bodyRanges,
      segments.map(s => s.id),
      trimmed.start,
      trimmed.end
    );
    setTooltip({
      text: trimmed.text,
      start: trimmed.start,
      end: trimmed.end,
      top: rect.top,
      left: rect.left + rect.width / 2,
      ...(transcriptSegmentId ? { transcriptSegmentId } : {})
    });
  }, [transcriptText, rangesOk, bodyRanges, segments]);

  useEffect(() => {
    const clearTooltipIfNoTranscriptSelection = () => {
      if (!containerRef.current) return;
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0) {
        setTooltip(null);
        return;
      }
      const text = sel.toString().trim();
      if (!text) {
        setTooltip(null);
        return;
      }
      const range = sel.getRangeAt(0);
      if (
        !containerRef.current.contains(range.startContainer) ||
        !containerRef.current.contains(range.endContainer)
      ) {
        setTooltip(null);
      }
    };

    document.addEventListener("selectionchange", clearTooltipIfNoTranscriptSelection);
    return () =>
      document.removeEventListener("selectionchange", clearTooltipIfNoTranscriptSelection);
  }, []);

  useEffect(() => {
    const onDocMouseDown = (e: MouseEvent) => {
      const node = e.target as Node;
      if (containerRef.current?.contains(node)) return;
      if (addHighlightToolbarRef.current?.contains(node)) return;
      setTooltip(null);
    };
    document.addEventListener("mousedown", onDocMouseDown);
    return () => document.removeEventListener("mousedown", onDocMouseDown);
  }, []);

  const handleAddHighlight = useCallback(
    async (e: React.MouseEvent) => {
      e.preventDefault();
      if (!tooltip) return;
      const formData = new FormData();
      formData.set("interviewId", interviewId);
      formData.set("spaceId", spaceId);
      formData.set("projectId", projectId);
      formData.set("quoteText", tooltip.text);
      formData.set("startCharIndex", String(tooltip.start));
      formData.set("endCharIndex", String(tooltip.end));
      await addHighlight(formData);
      setTooltip(null);
      window.getSelection()?.removeAllRanges();
    },
    [tooltip, interviewId, spaceId, projectId, addHighlight]
  );

  const handleAddChunk = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      if (!tooltip || !onRequestManualChunk) return;
      onRequestManualChunk({
        text: tooltip.text,
        startCharIndex: tooltip.start,
        endCharIndex: tooltip.end,
        transcriptSegmentId: tooltip.transcriptSegmentId
      });
      setTooltip(null);
      window.getSelection()?.removeAllRanges();
    },
    [tooltip, onRequestManualChunk]
  );

  const activeHighlightRange = useMemo(() => {
    if (!activeHighlightId) return null;
    const h = highlights.find((x) => x.id === activeHighlightId);
    return resolveHighlightPaintRange(h, transcriptText);
  }, [activeHighlightId, highlights, transcriptText]);

  const activeChunkRange = useMemo(() => {
    if (!activeChunkId) return null;
    const c = analysisChunks.find((x) => x.id === activeChunkId);
    if (!c) return null;
    return chunkRangeInFullTranscript(c, transcriptText);
  }, [activeChunkId, analysisChunks, transcriptText]);

  const previewHighlightRange = useMemo(() => {
    if (!hoveredHighlightId || hoveredHighlightId === activeHighlightId) return null;
    const h = highlights.find((x) => x.id === hoveredHighlightId);
    return resolveHighlightPaintRange(h, transcriptText);
  }, [hoveredHighlightId, activeHighlightId, highlights, transcriptText]);

  const previewChunkRange = useMemo(() => {
    if (!hoveredChunkId || hoveredChunkId === activeChunkId) return null;
    const c = analysisChunks.find((x) => x.id === hoveredChunkId);
    if (!c) return null;
    return chunkRangeInFullTranscript(c, transcriptText);
  }, [hoveredChunkId, activeChunkId, analysisChunks, transcriptText]);

  const primaryHighlightSegmentId = useMemo(() => {
    if (!activeHighlightRange || !rangesOk) return null;
    for (let i = 0; i < segments.length; i++) {
      const range = bodyRanges[i]!;
      if (activeHighlightRange.end > range.start && activeHighlightRange.start < range.end) {
        return segments[i]!.id;
      }
    }
    return null;
  }, [activeHighlightRange, rangesOk, segments, bodyRanges]);

  const primaryChunkSegmentId = useMemo(() => {
    if (!activeChunkRange || !rangesOk) return null;
    for (let i = 0; i < segments.length; i++) {
      const range = bodyRanges[i]!;
      if (activeChunkRange.end > range.start && activeChunkRange.start < range.end) {
        return segments[i]!.id;
      }
    }
    return null;
  }, [activeChunkRange, rangesOk, segments, bodyRanges]);

  useEffect(() => {
    if (!activeHighlightId || !containerRef.current) return;
    const h = highlights.find((x) => x.id === activeHighlightId);
    const r = resolveHighlightPaintRange(h, transcriptText);
    if (!r) return;

    if (segments.length === 0) {
      scrollTextRangeIntoView(containerRef.current, r.start, r.end);
      return;
    }

    if (!rangesOk) return;
    const frame = window.requestAnimationFrame(() => {
      const activeHighlight = containerRef.current?.querySelector(
        ".transcript-highlight-active"
      ) as HTMLElement | null;
      if (activeHighlight) {
        const rect = activeHighlight.getBoundingClientRect();
        const elementMiddle = rect.top + window.scrollY + rect.height / 2;
        const targetScrollTop = elementMiddle - window.innerHeight / 2;

        window.scrollTo({
          top: targetScrollTop,
          behavior: "smooth"
        });
        return;
      }

      const visibleIds = new Set(visibleSegments.map((s) => s.id));
      for (let i = 0; i < segments.length; i++) {
        const seg = segments[i]!;
        if (!visibleIds.has(seg.id)) continue;
        const br = bodyRanges[i]!;
        if (r.end > br.start && r.start < br.end) {
          const row = containerRef.current?.querySelector(
            `[data-transcript-segment="${CSS.escape(seg.id)}"]`
          ) as HTMLElement | null;
          if (!row) return;

          const rect = row.getBoundingClientRect();
          const elementMiddle = rect.top + window.scrollY + rect.height / 2;
          const targetScrollTop = elementMiddle - window.innerHeight / 2;

          window.scrollTo({
            top: targetScrollTop,
            behavior: "smooth"
          });
          return;
        }
      }
    });

    return () => window.cancelAnimationFrame(frame);
  }, [activeHighlightId, transcriptText, visibleSegments, segments, bodyRanges, rangesOk, highlights]);

  useEffect(() => {
    if (!activeChunkId || !containerRef.current) return;
    const ch = analysisChunks.find((x) => x.id === activeChunkId);
    if (!ch) return;
    const r = chunkRangeInFullTranscript(ch, transcriptText);
    if (!r) return;

    if (segments.length === 0) {
      scrollTextRangeIntoView(containerRef.current, r.start, r.end);
      return;
    }

    if (!rangesOk) return;
    const frame = window.requestAnimationFrame(() => {
      const activeEl = containerRef.current?.querySelector(
        ".transcript-chunk-active"
      ) as HTMLElement | null;
      if (activeEl) {
        const rect = activeEl.getBoundingClientRect();
        const elementMiddle = rect.top + window.scrollY + rect.height / 2;
        const targetScrollTop = elementMiddle - window.innerHeight / 2;

        window.scrollTo({
          top: targetScrollTop,
          behavior: "smooth"
        });
        return;
      }

      const visibleIds = new Set(visibleSegments.map((s) => s.id));
      for (let i = 0; i < segments.length; i++) {
        const seg = segments[i]!;
        if (!visibleIds.has(seg.id)) continue;
        const br = bodyRanges[i]!;
        if (r.end > br.start && r.start < br.end) {
          const row = containerRef.current?.querySelector(
            `[data-transcript-segment="${CSS.escape(seg.id)}"]`
          ) as HTMLElement | null;
          if (!row) return;

          const rect = row.getBoundingClientRect();
          const elementMiddle = rect.top + window.scrollY + rect.height / 2;
          const targetScrollTop = elementMiddle - window.innerHeight / 2;

          window.scrollTo({
            top: targetScrollTop,
            behavior: "smooth"
          });
          return;
        }
      }
    });

    return () => window.cancelAnimationFrame(frame);
  }, [activeChunkId, transcriptText, visibleSegments, segments, bodyRanges, rangesOk, analysisChunks]);

  if (segments.length === 0) {
    const segFull = { start: 0, end: transcriptText.length };
    const flatIntervals: LocalPaintInterval[] = [];
    pushIntersectedInterval(flatIntervals, activeHighlightRange, segFull, transcriptText.length, "selected-hl");
    pushIntersectedInterval(flatIntervals, activeChunkRange, segFull, transcriptText.length, "selected-chunk");
    pushIntersectedInterval(flatIntervals, previewHighlightRange, segFull, transcriptText.length, "preview");
    pushIntersectedInterval(flatIntervals, previewChunkRange, segFull, transcriptText.length, "preview");

    const flatHlPrimary = activeHighlightRange ? "__flat__" : null;
    const flatChPrimary = activeChunkRange ? "__flat__" : null;

    const content =
      flatIntervals.length > 0
        ? renderBodyWithIntervals(
            transcriptText,
            flatIntervals,
            "__flat__",
            flatHlPrimary,
            flatChPrimary
          )
        : transcriptText;

    return (
      <div className="relative">
        <div
          ref={containerRef}
          onMouseUp={handleMouseUp}
          className="select-text rounded-md border border-border/40 bg-card/40 p-4 text-sm text-foreground whitespace-pre-wrap"
        >
          {content}
        </div>
        {tooltip && tooltip.text.trim() ? (
          <div
            ref={addHighlightToolbarRef}
            className="fixed z-10 flex -translate-x-1/2 -translate-y-full gap-1"
            style={{
              top: tooltip.top - 8,
              left: tooltip.left
            }}
          >
            <button
              type="button"
              onClick={handleAddHighlight}
              className="rounded bg-muted px-3 py-1.5 text-xs font-medium text-foreground shadow hover:bg-card"
            >
              Add Highlight
            </button>
            {onRequestManualChunk ? (
              <button
                type="button"
                onClick={handleAddChunk}
                className="rounded border border-border/65 bg-muted px-3 py-1.5 text-xs font-medium text-foreground shadow hover:bg-card"
              >
                Add chunk
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="relative space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <label className="block min-w-0 flex-1">
          <span className="sr-only">Search transcript</span>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search in visible turns…"
            className="w-full rounded border border-border/50 bg-background/80 px-2 py-1.5 text-xs text-foreground placeholder:text-muted-foreground outline-none focus:border-border/60"
          />
        </label>
        <div className="flex flex-wrap items-center gap-2">
          {selectedSpeakers !== null && (
            <button
              type="button"
              onClick={clearSpeakerFilter}
              className="shrink-0 rounded border border-border/55 px-2 py-1 text-xs text-foreground/90 hover:bg-muted"
            >
              Show all speakers
            </button>
          )}
          {selectedCodeIds !== null && codeOptions.length > 0 && (
            <button
              type="button"
              onClick={clearCodeFilter}
              className="shrink-0 rounded border border-border/55 px-2 py-1 text-xs text-foreground/90 hover:bg-muted"
            >
              Show all codes
            </button>
          )}
        </div>
      </div>

      {speakerOptions.length > 1 || speakerOptions.some((k) => k !== SPEAKER_NONE) ? (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-muted-foreground">Speakers:</span>
          {speakerOptions.map((key) => {
            const filtered = selectedSpeakers !== null;
            const active = filtered && selectedSpeakers.has(key);
            const dimmed = filtered && !selectedSpeakers.has(key);
            return (
              <button
                key={key}
                type="button"
                onClick={() => toggleSpeaker(key)}
                className={[
                  "rounded-full border px-2 py-0.5 text-xs transition-colors",
                  active
                    ? "border-emerald-500/80 bg-emerald-950/50 text-emerald-100"
                    : dimmed
                      ? "border-border/40 text-muted-foreground"
                      : "border-border/55 text-foreground/90 hover:border-border/60"
                ].join(" ")}
              >
                {chipLabel(key)}
              </button>
            );
          })}
        </div>
      ) : null}

      {codeOptions.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-muted-foreground">Codes:</span>
          {codeOptions.map((c) => {
            const filtered = selectedCodeIds !== null;
            const active = filtered && selectedCodeIds.has(c.id);
            const dimmed = filtered && !selectedCodeIds.has(c.id);
            return (
              <button
                key={c.id}
                type="button"
                title={c.label}
                onClick={() => toggleCode(c.id)}
                className={[
                  "max-w-[min(100%,14rem)] rounded-full border px-2 py-0.5 text-left text-xs transition-colors",
                  active
                    ? "border-violet-500/80 bg-violet-950/50 text-violet-100"
                    : dimmed
                      ? "border-border/40 text-muted-foreground"
                      : "border-border/55 text-foreground/90 hover:border-border/60"
                ].join(" ")}
              >
                <span className="block truncate">{c.label}</span>
              </button>
            );
          })}
        </div>
      ) : null}

      {!rangesOk && (
        <p className="text-xs text-amber-600 dark:text-amber-400/90">
          Speaker layout is shown, but highlight sync is limited because stored segments do not match
          the transcript text. Re-import if you need full alignment.
        </p>
      )}

      <p className="text-xs text-muted-foreground">
        {visibleSegments.length === 0
          ? "No turns match the current filters."
          : `Showing ${visibleSegments.length} of ${segments.length} turns.`}
      </p>

      <div
        ref={containerRef}
        onMouseUp={handleMouseUp}
        className="rounded-md border border-border/40 bg-card/40"
      >
        {visibleSegments.map((seg) => {
          const idx = segments.findIndex((s) => s.id === seg.id);
          const range =
            rangesOk && idx >= 0 && bodyRanges[idx]
              ? bodyRanges[idx]!
              : { start: 0, end: seg.redactedText.length };
          const time = formatTimestamp(seg.startMs);
          const isEditingSpeaker = editingSegmentId === seg.id;

          const segIntervals: LocalPaintInterval[] = [];
          if (rangesOk) {
            pushIntersectedInterval(segIntervals, activeHighlightRange, range, seg.redactedText.length, "selected-hl");
            pushIntersectedInterval(segIntervals, activeChunkRange, range, seg.redactedText.length, "selected-chunk");
            pushIntersectedInterval(segIntervals, previewHighlightRange, range, seg.redactedText.length, "preview");
            pushIntersectedInterval(segIntervals, previewChunkRange, range, seg.redactedText.length, "preview");
          }

          const bodyNode =
            rangesOk && segIntervals.length > 0
              ? renderBodyWithIntervals(
                  seg.redactedText,
                  segIntervals,
                  seg.id,
                  primaryHighlightSegmentId,
                  primaryChunkSegmentId
                )
              : seg.redactedText;

          return (
            <div
              key={seg.id}
              data-transcript-segment={seg.id}
              className="grid grid-cols-1 gap-2 border-b border-border/30 p-3 last:border-b-0 sm:grid-cols-[minmax(6rem,7.5rem)_minmax(0,1fr)] sm:gap-4"
            >
              <div className="transcript-speaker-cell text-xs font-medium text-muted-foreground">
                {isEditingSpeaker ? (
                  <div className="flex flex-col gap-1.5 pr-0">
                    <input
                      autoFocus
                      type="text"
                      value={renameDraft}
                      onChange={(e) => {
                        setRenameDraft(e.target.value);
                        setRenameError(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Escape") {
                          e.preventDefault();
                          cancelSpeakerRename();
                        }
                        if (e.key === "Enter") {
                          e.preventDefault();
                          commitSpeakerRename();
                        }
                      }}
                      className="w-full min-w-0 rounded border border-border/55 bg-background px-1.5 py-1 text-xs text-foreground outline-none focus:border-border/65"
                      aria-label="New speaker name"
                    />
                    {renameError && (
                      <p className="text-[11px] text-red-400">{renameError}</p>
                    )}
                    <label className="flex cursor-pointer items-center gap-2 text-[11px] text-muted-foreground">
                      <input
                        type="checkbox"
                        checked={renameAll}
                        onChange={(e) => setRenameAll(e.target.checked)}
                        className="h-3 w-3 shrink-0 rounded border-border/55 bg-background text-foreground"
                      />
                      <span>Rename all</span>
                    </label>
                    <div className="flex flex-wrap gap-1">
                      <button
                        type="button"
                        disabled={renamePending}
                        onClick={() => commitSpeakerRename()}
                        className="rounded bg-muted px-2 py-0.5 text-[11px] font-medium text-foreground hover:bg-card disabled:opacity-50"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        disabled={renamePending}
                        onClick={cancelSpeakerRename}
                        className="rounded border border-border/55 px-2 py-0.5 text-[11px] text-foreground/90 hover:bg-muted disabled:opacity-50"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="group/label relative flex items-start justify-between gap-1">
                    <div className="min-w-0 flex-1 select-none">
                      <div>{seg.speakerLabel ?? "—"}</div>
                      {time && (
                        <div className="mt-0.5 font-normal text-muted-foreground">{time}</div>
                      )}
                    </div>
                    <button
                      type="button"
                      aria-label="Rename this speaker everywhere in the transcript"
                      disabled={renamePending}
                      onClick={() => {
                        setEditingSegmentId(seg.id);
                        setRenameDraft(seg.speakerLabel ?? "");
                        setRenameError(null);
                        setRenameAll(false);
                      }}
                      className="mt-0.5 shrink-0 rounded p-0.5 text-muted-foreground opacity-0 transition-opacity hover:bg-muted hover:text-foreground disabled:opacity-40 group-hover/label:opacity-100"
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden />
                    </button>
                  </div>
                )}
              </div>
              <div className="min-w-0 select-text text-sm text-foreground whitespace-pre-wrap">
                {bodyNode}
              </div>
            </div>
          );
        })}
      </div>

      {tooltip && tooltip.text.trim() ? (
        <div
          ref={addHighlightToolbarRef}
          className="fixed z-10 flex -translate-x-1/2 -translate-y-full gap-1"
          style={{
            top: tooltip.top - 8,
            left: tooltip.left
          }}
        >
          <button
            type="button"
            onClick={handleAddHighlight}
            className="rounded bg-muted px-3 py-1.5 text-xs font-medium text-foreground shadow hover:bg-card"
          >
            Add Highlight
          </button>
          {onRequestManualChunk ? (
            <button
              type="button"
              onClick={handleAddChunk}
              className="rounded border border-border/65 bg-muted px-3 py-1.5 text-xs font-medium text-foreground shadow hover:bg-card"
            >
              Add chunk
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
