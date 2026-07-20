"use client";

import { createPortal } from "react-dom";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState
} from "react";
import { useProjectChatSources } from "@web/components/project-chat-sources-context";
import type { ProjectChatSource } from "@web/components/project-chat-sources-context";
import {
  formatInlineCitationPillLabel,
  formatSourceMetaLine,
  formatSourceSessionTitleLine
} from "@web/lib/chat-source-display";

type CitedRef = {
  /** 1-based citation index matching [n] in the answer */
  index1Based: number;
  src: ProjectChatSource;
};

function SourceAvatarStackSmall({ sources }: { sources: ProjectChatSource[] }) {
  const shown = sources.slice(0, 5);
  return (
    <span className="flex -space-x-1">
      {shown.map((s, i) => (
        <span
          key={`${s.uri}-${i}`}
          className="flex h-4 w-4 items-center justify-center rounded-full border border-border/55 bg-muted text-[7px] font-semibold tabular-nums text-foreground/90"
          title={formatSourceSessionTitleLine(s)}
        >
          {i + 1}
        </span>
      ))}
    </span>
  );
}

type Props = {
  /** All sources for the assistant message (for opening full panel). */
  messageSources: ProjectChatSource[];
  /** Resolved citations for this pill (usually one index; legacy merged refs may list several). */
  cited: CitedRef[];
  contextLine: string;
};

/** Fixed visual cap; content is clipped (no scroll). */
const HOVER_CARD_MAX_H_PX = 220;
const CARD_ESTIMATE_H = HOVER_CARD_MAX_H_PX;
const HIDE_MS = 280;
const VIEW_MARGIN = 10;
const ANCHOR_GAP = 6;
const MIN_CARD_H = 80;

function computeHoverCardPlacement(
  anchor: DOMRect,
  opts: { cardMaxWidth: number }
): {
  left: number;
  top: number;
  width: number;
  transform: string;
  maxHeightPx: number;
} {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const width = Math.min(opts.cardMaxWidth, vw - 2 * VIEW_MARGIN);
  const pillCx = anchor.left + anchor.width / 2;
  let left = pillCx - width / 2;
  left = Math.max(VIEW_MARGIN, Math.min(left, vw - width - VIEW_MARGIN));

  const estimateH = Math.min(CARD_ESTIMATE_H, vh * 0.48);
  const belowTop = anchor.bottom + ANCHOR_GAP;
  const spaceBelow = vh - belowTop - VIEW_MARGIN;
  const availAbove = anchor.top - ANCHOR_GAP - VIEW_MARGIN;

  let placeBelow: boolean;
  if (spaceBelow >= estimateH) placeBelow = true;
  else if (availAbove >= estimateH) placeBelow = false;
  else placeBelow = spaceBelow >= availAbove;

  if (!placeBelow && availAbove < MIN_CARD_H && spaceBelow > availAbove) {
    placeBelow = true;
  }

  let top: number;
  let transform: string;
  let maxHeightPx: number;

  if (placeBelow) {
    top = belowTop;
    transform = "none";
    maxHeightPx = Math.min(
      HOVER_CARD_MAX_H_PX,
      Math.max(0, vh - VIEW_MARGIN - top)
    );
  } else {
    top = anchor.top - ANCHOR_GAP;
    transform = "translateY(-100%)";
    maxHeightPx = Math.min(HOVER_CARD_MAX_H_PX, Math.max(0, availAbove));
  }

  return { left, top, width, transform, maxHeightPx };
}

/**
 * Inline citation: session title (truncated) + optional +n; hover card with carousel
 * for sources attached to this citation only.
 */
export function CitationSourcePill({
  messageSources,
  cited,
  contextLine
}: Props) {
  const { openSourcesPanel } = useProjectChatSources();
  const [carousel, setCarousel] = useState(0);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [hoverOpen, setHoverOpen] = useState(false);
  const anchorRef = useRef<HTMLSpanElement>(null);
  const [mounted, setMounted] = useState(false);
  const [cardBox, setCardBox] = useState<{
    left: number;
    top: number;
    width: number;
    transform: string;
    maxHeightPx: number;
  } | null>(null);

  const first = cited[0]!;
  const n = cited.length;
  const current = cited[Math.min(carousel, n - 1)]!;
  const primaryDetailIndex = Math.max(0, first.index1Based - 1);

  const clearHide = useCallback(() => {
    if (hideTimer.current) {
      clearTimeout(hideTimer.current);
      hideTimer.current = null;
    }
  }, []);

  const scheduleHide = useCallback(() => {
    clearHide();
    hideTimer.current = setTimeout(() => setHoverOpen(false), HIDE_MS);
  }, [clearHide]);

  const show = useCallback(() => {
    clearHide();
    hideTimer.current = setTimeout(() => setHoverOpen(true), 80);
  }, [clearHide]);

  const openDetailForCurrent = useCallback(() => {
    const idx = current.index1Based - 1;
    openSourcesPanel(messageSources, contextLine, "detail", idx);
  }, [current, messageSources, contextLine, openSourcesPanel]);

  const openDetailPrimary = useCallback(() => {
    openSourcesPanel(
      messageSources,
      contextLine,
      "detail",
      primaryDetailIndex
    );
  }, [messageSources, contextLine, openSourcesPanel, primaryDetailIndex]);

  const citedOnly = cited.map(c => c.src);
  const ariaCite = cited
    .map(c => `Source ${c.index1Based}: ${formatSourceSessionTitleLine(c.src)}`)
    .join("; ");
  const hoverPreviewRaw = (current.src.previewSnippet ?? current.src.snippet).trim();
  const hoverPreview = hoverPreviewRaw.length > 0 ? hoverPreviewRaw : null;
  const metaLine = formatSourceMetaLine(current.src);
  const sessionTitleLine = formatSourceSessionTitleLine(current.src);
  const pillLabel = formatInlineCitationPillLabel(first.src, n - 1);

  const citeKey = cited.map(c => c.index1Based).join("|");
  useEffect(() => {
    setCarousel(0);
  }, [citeKey]);

  useEffect(() => {
    setMounted(true);
  }, []);

  useLayoutEffect(() => {
    if (!hoverOpen || !anchorRef.current) {
      setCardBox(null);
      return;
    }
    const update = () => {
      const el = anchorRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      setCardBox(
        computeHoverCardPlacement(r, {
          cardMaxWidth: 400
        })
      );
    };
    update();
    window.addEventListener("scroll", update, true);
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update, true);
      window.removeEventListener("resize", update);
    };
  }, [hoverOpen, carousel, citeKey]);

  const card =
    hoverOpen &&
    n > 0 &&
    cardBox &&
    mounted &&
    createPortal(
      <div
        className="pointer-events-auto fixed z-[95] flex flex-col overflow-hidden rounded-xl border border-border/50 bg-card shadow-xl ring-1 ring-black/40"
        style={{
          left: cardBox.left,
          top: cardBox.top,
          width: cardBox.width,
          maxHeight: cardBox.maxHeightPx,
          transform: cardBox.transform
        }}
        onPointerEnter={clearHide}
        onPointerLeave={scheduleHide}
      >
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border/35 bg-muted/20 px-2.5 py-2">
          <div className="flex items-center gap-0.5 text-[11px] text-muted-foreground">
            <button
              type="button"
              className="rounded px-1 py-0.5 hover:bg-muted disabled:opacity-30"
              disabled={carousel <= 0}
              aria-label="Previous source in this citation"
              onClick={e => {
                e.stopPropagation();
                setCarousel(i => Math.max(0, i - 1));
              }}
            >
              ‹
            </button>
            <span className="min-w-[2.75rem] text-center tabular-nums font-medium text-foreground/90">
              {carousel + 1}/{n}
            </span>
            <button
              type="button"
              className="rounded px-1 py-0.5 hover:bg-muted disabled:opacity-30"
              disabled={carousel >= n - 1}
              aria-label="Next source in this citation"
              onClick={e => {
                e.stopPropagation();
                setCarousel(i => Math.min(n - 1, i + 1));
              }}
            >
              ›
            </button>
          </div>
          <div className="flex items-center gap-2">
            <SourceAvatarStackSmall sources={citedOnly} />
            <span className="text-[11px] text-muted-foreground">
              {n} source{n === 1 ? "" : "s"}
            </span>
          </div>
        </div>
        <button
          type="button"
          className="min-h-0 w-full flex-1 overflow-hidden px-3 py-2.5 text-left transition hover:bg-muted/60"
          onClick={e => {
            e.stopPropagation();
            openDetailForCurrent();
            setHoverOpen(false);
          }}
        >
          <div className="flex h-full min-h-0 flex-col gap-1 overflow-hidden">
            <p className="shrink-0 text-[11px] leading-snug text-muted-foreground">{metaLine}</p>
            <p className="line-clamp-2 shrink-0 text-xs font-semibold leading-snug text-foreground">
              {sessionTitleLine}
            </p>
            {hoverPreview ? (
              <blockquote className="line-clamp-4 min-h-0 shrink border-l-2 border-primary/45 pl-2.5 text-left text-[11px] leading-relaxed text-muted-foreground">
                {hoverPreview}
              </blockquote>
            ) : null}
            <p className="shrink-0 pt-2 text-[10px] font-medium text-foreground/80">
              Click to open full source
            </p>
          </div>
        </button>
      </div>,
      document.body
    );

  return (
    <>
      <span
        ref={anchorRef}
        className="relative inline-flex align-middle translate-y-[1px]"
        onPointerEnter={show}
        onPointerLeave={scheduleHide}
      >
        <button
          type="button"
          title={cited.map(c => formatSourceSessionTitleLine(c.src)).join(" · ")}
          aria-label={ariaCite}
          className="ml-0.5 inline-flex h-auto min-h-[1.125rem] max-w-[11rem] items-center gap-0.5 whitespace-nowrap rounded-md border border-border/45 bg-muted/60 px-1.5 py-px text-[10px] font-semibold leading-none text-muted-foreground shadow-sm ring-1 ring-black/5 transition hover:bg-muted/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:ring-white/5"
          onClick={e => {
            e.preventDefault();
            openDetailPrimary();
          }}
        >
          <span className="truncate text-foreground/85">{pillLabel}</span>
        </button>
      </span>
      {card}
    </>
  );
}
