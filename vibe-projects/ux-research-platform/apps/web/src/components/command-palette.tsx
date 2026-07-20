"use client";

import { Dialog } from "@base-ui/react/dialog";
import Link from "next/link";
import {
  type KeyboardEvent as ReactKeyboardEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from "react";
import { useRouter, usePathname } from "next/navigation";
import { LayoutList, PanelLeft, Search } from "lucide-react";

import { Input } from "@web/components/ui/input";
import { cn } from "@web/lib/utils";
import { PaletteHighlightedText } from "@web/components/command-palette-highlight";
import {
  buildActionCommands,
  buildIndexCommands,
  buildNavigationCommands,
  buildPaletteSectionViewAllHref,
  buildProjectNavigationCommands,
  commandItemSupportsTextPreview,
  comparePaletteSections,
  emptyIndexPayload,
  filterAndLimitPaletteCommands,
  type CommandItem,
  type PaletteIndexPayload,
  PALETTE_DEFAULT_EMPTY_SECTIONS,
  PALETTE_PER_GROUP_LIMIT,
  tokenizeQuery,
  truncateText
} from "@web/lib/command-palette-index-build";
import {
  buildKeywordPreviewExcerpt,
  buildKeywordSnippet
} from "@web/lib/command-palette-snippet";
import {
  readRecentActionIds,
  recordPaletteAction,
  RECENT_ACTIONS_DISPLAY,
  shouldRecordPaletteAction
} from "@web/lib/command-palette-recent-actions";
import { OPEN_COMMAND_PALETTE_EVENT } from "@web/lib/command-palette-open";
import { primaryModLabel } from "@web/lib/mod-key-label";
import { parseProjectRoute } from "@web/lib/project-path";
import { useSidebar } from "@web/components/ui/sidebar";

function normalizePath(pathname: string) {
  if (pathname.length > 1 && pathname.endsWith("/")) {
    return pathname.slice(0, -1);
  }
  return pathname;
}

function countIndexPayload(p: PaletteIndexPayload) {
  return (
    p.documents.length +
    p.chunks.length +
    p.highlights.length +
    p.interviews.length +
    p.observations.length +
    p.recommendations.length +
    p.themes.length +
    p.participants.length +
    p.roadmapItems.length +
    p.researchPlans.length +
    p.personas.length +
    p.journeySteps.length +
    p.usabilityTasks.length
  );
}

const PALETTE_PRIMARY_MAX = 76;
const PALETTE_SUBTITLE_MAX = 72;

const PREVIEW_PANEL_GAP_PX = 12;
const PREVIEW_MIN_VIEWPORT_WIDTH = 768;

function computePreviewFixedLayout(input: {
  mainRect: DOMRect;
  rowRect: DOMRect | null;
  previewHeight: number;
  viewportWidth: number;
}): { left: number; top: number; width: number } {
  const { mainRect, rowRect, previewHeight, viewportWidth } = input;
  const baseWidth = Math.min(
    304,
    Math.max(220, Math.round(viewportWidth * 0.28))
  );
  const left = mainRect.right + PREVIEW_PANEL_GAP_PX;
  let width = baseWidth;
  const margin = 10;
  if (left + width > viewportWidth - margin) {
    width = Math.max(200, viewportWidth - margin - left);
  }
  const panelBottom = mainRect.bottom;
  const rowTop = rowRect?.top ?? mainRect.top;
  let top = rowTop;
  if (top + previewHeight > panelBottom) {
    top = panelBottom - previewHeight;
  }
  return { left, top, width };
}

function palettePrimaryHaystack(cmd: CommandItem, tokens: string[]): string {
  if (cmd.section === "Sessions" && cmd.paletteSessionPreview) {
    const body = (cmd.sourcePreviewText ?? "").toLowerCase();
    if (tokens.length === 0) {
      return cmd.label;
    }
    const hitsBody = tokens.some(t => body.includes(t));
    const hitsLabel = tokens.some(t => cmd.label.toLowerCase().includes(t));
    if (hitsBody && !hitsLabel) {
      return cmd.sourcePreviewText ?? cmd.label;
    }
  }
  if (cmd.section === "Observations" || cmd.section === "Recommendations") {
    return cmd.label;
  }
  return cmd.sourcePreviewText ?? cmd.label;
}

function palettePrimarySnippet(cmd: CommandItem, tokens: string[]): string {
  return buildKeywordSnippet(
    palettePrimaryHaystack(cmd, tokens),
    tokens,
    PALETTE_PRIMARY_MAX
  );
}

function paletteSubtitleSnippet(cmd: CommandItem, tokens: string[]): string | null {
  if (!cmd.subtitle && !cmd.paletteSubtitleSource?.trim()) {
    return null;
  }
  if (tokens.length === 0) {
    return cmd.subtitle ?? null;
  }
  const src = cmd.paletteSubtitleSource?.trim();
  if (src && tokens.some(t => src.toLowerCase().includes(t))) {
    return buildKeywordSnippet(src, tokens, PALETTE_SUBTITLE_MAX);
  }
  if (cmd.subtitle) {
    return buildKeywordSnippet(cmd.subtitle, tokens, PALETTE_SUBTITLE_MAX);
  }
  return null;
}

function palettePreviewSnippet(
  cmd: CommandItem,
  tokens: string[],
  maxChars: number
): string {
  const raw = cmd.sourcePreviewText?.trim() ?? cmd.label;
  return buildKeywordPreviewExcerpt(raw, tokens, maxChars);
}

export function QuickMenuButton() {
  const mod = primaryModLabel();
  return (
    <button
      type="button"
      onClick={() => {
        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent(OPEN_COMMAND_PALETTE_EVENT));
        }
      }}
      className="inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-xs font-medium text-muted-foreground ring-1 ring-transparent transition-colors hover:bg-muted/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
      aria-label="Open quick menu"
    >
      <Search className="size-3.5 shrink-0 opacity-80" aria-hidden />
      <span className="hidden select-none sm:inline">Quick menu</span>
      <kbd className="hidden rounded border border-border/50 bg-muted/40 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground sm:inline">
        {mod}K
      </kbd>
    </button>
  );
}

export function CommandPalette() {
  const router = useRouter();
  const pathname = normalizePath(usePathname() ?? "");
  const { toggleSidebar } = useSidebar();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [projectIndex, setProjectIndex] = useState<PaletteIndexPayload | null>(
    null
  );
  const [indexLoading, setIndexLoading] = useState(false);
  const [indexError, setIndexError] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const selectedRef = useRef<HTMLButtonElement>(null);
  const mainPanelRef = useRef<HTMLDivElement>(null);
  const [mainPanelHeight, setMainPanelHeight] = useState<number | null>(null);
  const [previewLayout, setPreviewLayout] = useState<{
    left: number;
    top: number;
    width: number;
  } | null>(null);
  const previewTextBoxRef = useRef<HTMLDivElement>(null);
  const previewSessionTranscriptRef = useRef<HTMLDivElement>(null);
  const [previewLineClamp, setPreviewLineClamp] = useState(6);
  const [previewTextMaxChars, setPreviewTextMaxChars] = useState(2400);

  const projectCtx = useMemo(() => parseProjectRoute(pathname), [pathname]);

  const allCommands = useMemo((): CommandItem[] => {
    const sidebarAction: CommandItem = {
      id: "toggle-sidebar",
      section: "UI",
      label: "Toggle sidebar",
      icon: PanelLeft,
      shortcutLabel: `${primaryModLabel()}B`,
      keywords: ["sidebar", "panel", "toggle", "layout", "navigation"],
      onSelect: () => toggleSidebar()
    };

    if (!projectCtx) {
      return [...buildNavigationCommands(null), sidebarAction];
    }

    const base = `/spaces/${projectCtx.spaceId}/projects/${projectCtx.projectId}`;
    const indexPart =
      projectIndex != null
        ? buildIndexCommands(base, projectIndex)
        : [];

    return [
      ...buildNavigationCommands(projectCtx),
      ...indexPart,
      ...buildActionCommands(base),
      ...buildProjectNavigationCommands(base),
      sidebarAction
    ];
  }, [projectCtx, projectIndex, toggleSidebar]);

  const tokens = useMemo(() => tokenizeQuery(query), [query]);

  const defaultEmptySections = useMemo(
    () =>
      projectCtx ? PALETTE_DEFAULT_EMPTY_SECTIONS : new Set<string>(),
    [projectCtx]
  );

  const { filteredVisible, sectionMatchTotals } = useMemo(() => {
    const base = filterAndLimitPaletteCommands(allCommands, tokens, {
      limitPerGroup: PALETTE_PER_GROUP_LIMIT,
      defaultEmptySections
    });

    if (tokens.length > 0 || !open) {
      return {
        filteredVisible: base.visible,
        sectionMatchTotals: base.sectionMatchTotals
      };
    }

    const ids = readRecentActionIds().slice(0, RECENT_ACTIONS_DISPLAY);
    const recent: CommandItem[] = [];
    for (const id of ids) {
      const c = allCommands.find(x => x.id === id);
      if (
        c &&
        (c.section === "Create" ||
          c.section === "Workbench" ||
          c.section === "UI")
      ) {
        recent.push({ ...c, section: "Recent actions" });
      }
    }

    return {
      filteredVisible: [...recent, ...base.visible],
      sectionMatchTotals: base.sectionMatchTotals
    };
  }, [allCommands, tokens, defaultEmptySections, open]);

  const entireProjectListItem = useMemo((): CommandItem | null => {
    if (!projectCtx) {
      return null;
    }
    const q = query.trim();
    if (!q) {
      return null;
    }
    const searchPath = `/spaces/${projectCtx.spaceId}/projects/${projectCtx.projectId}/search`;
    const href = `${searchPath}?${new URLSearchParams({ q }).toString()}`;
    const qPreview = truncateText(q, 42);
    return {
      id: "palette-entire-project",
      section: "Entire project",
      label: `All matches for “${qPreview}”`,
      subtitle: "Full list without per-group limits",
      href,
      icon: LayoutList,
      keywords: []
    };
  }, [projectCtx, query]);

  const paletteListCommands = useMemo(() => {
    if (!entireProjectListItem) {
      return filteredVisible;
    }
    return [...filteredVisible, entireProjectListItem];
  }, [filteredVisible, entireProjectListItem]);

  const grouped = useMemo(() => {
    const map = new Map<string, CommandItem[]>();
    for (const c of paletteListCommands) {
      const list = map.get(c.section) ?? [];
      list.push(c);
      map.set(c.section, list);
    }
    return map;
  }, [paletteListCommands]);

  const sortedSectionKeys = useMemo(
    () => [...grouped.keys()].sort(comparePaletteSections),
    [grouped]
  );

  const flatIds = useMemo(
    () => paletteListCommands.map(c => c.id),
    [paletteListCommands]
  );

  const indexItemCount = useMemo(
    () => (projectIndex ? countIndexPayload(projectIndex) : 0),
    [projectIndex]
  );

  useEffect(() => {
    setSelectedIndex(0);
  }, [query, paletteListCommands]);

  useLayoutEffect(() => {
    if (!open) {
      setMainPanelHeight(null);
      return;
    }
    const el = mainPanelRef.current;
    if (!el || typeof ResizeObserver === "undefined") {
      return;
    }
    const ro = new ResizeObserver(() => {
      setMainPanelHeight(el.offsetHeight);
    });
    ro.observe(el);
    setMainPanelHeight(el.offsetHeight);
    return () => ro.disconnect();
  }, [
    open,
    query,
    paletteListCommands,
    indexLoading,
    filteredVisible.length,
    indexError,
    indexItemCount
  ]);

  const selectedCmd = paletteListCommands[selectedIndex] ?? null;
  const showTextPreview =
    !!selectedCmd &&
    commandItemSupportsTextPreview(selectedCmd) &&
    mainPanelHeight != null &&
    mainPanelHeight > 0;
  const previewHeightPx = showTextPreview ? Math.round(mainPanelHeight * 0.5) : 0;

  const syncPreviewLayout = useCallback(() => {
    if (typeof window === "undefined") {
      return;
    }
    if (
      !open ||
      window.innerWidth < PREVIEW_MIN_VIEWPORT_WIDTH ||
      !selectedCmd ||
      !commandItemSupportsTextPreview(selectedCmd) ||
      mainPanelHeight == null ||
      mainPanelHeight <= 0
    ) {
      setPreviewLayout(null);
      return;
    }
    const mainEl = mainPanelRef.current;
    if (!mainEl) {
      setPreviewLayout(null);
      return;
    }
    const mainRect = mainEl.getBoundingClientRect();
    const rowEl = selectedRef.current;
    const rowRect = rowEl?.getBoundingClientRect() ?? null;
    const height = Math.round(mainPanelHeight * 0.5);
    setPreviewLayout(
      computePreviewFixedLayout({
        mainRect,
        rowRect,
        previewHeight: height,
        viewportWidth: window.innerWidth
      })
    );
  }, [open, selectedCmd, mainPanelHeight, selectedIndex]);

  useLayoutEffect(() => {
    if (!open) {
      setPreviewLayout(null);
      return;
    }
    selectedRef.current?.scrollIntoView({ block: "nearest" });
    syncPreviewLayout();
  }, [open, selectedIndex, syncPreviewLayout, previewHeightPx]);

  useEffect(() => {
    if (!open) {
      return;
    }
    const listEl = listRef.current;
    if (!listEl) {
      return;
    }
    const onScroll = () => syncPreviewLayout();
    listEl.addEventListener("scroll", onScroll, { passive: true });
    return () => listEl.removeEventListener("scroll", onScroll);
  }, [open, syncPreviewLayout]);

  useEffect(() => {
    if (!open) {
      return;
    }
    const onResize = () => syncPreviewLayout();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [open, syncPreviewLayout]);

  useLayoutEffect(() => {
    if (!showTextPreview) {
      return;
    }
    const el = selectedCmd?.paletteSessionPreview
      ? previewSessionTranscriptRef.current
      : previewTextBoxRef.current;
    if (!el || typeof ResizeObserver === "undefined") {
      return;
    }
    const update = () => {
      const h = el.clientHeight;
      const w = el.clientWidth;
      if (h < 6 || w < 6) {
        return;
      }
      const cs = getComputedStyle(el);
      const fontSize = parseFloat(cs.fontSize) || 12;
      let linePx = parseFloat(cs.lineHeight);
      if (!Number.isFinite(linePx) || cs.lineHeight === "normal") {
        linePx = fontSize * 1.625;
      }
      if (!Number.isFinite(linePx) || linePx < 10) {
        linePx = 20;
      }
      const lines = Math.max(1, Math.floor(h / linePx));
      const charsPerLine = Math.max(28, Math.ceil(w / 6.5));
      const maxChars = Math.min(8000, Math.max(160, lines * charsPerLine));
      setPreviewLineClamp(lines);
      setPreviewTextMaxChars(maxChars);
    };
    const ro = new ResizeObserver(() => update());
    ro.observe(el);
    update();
    return () => ro.disconnect();
  }, [
    showTextPreview,
    previewHeightPx,
    previewLayout?.width,
    previewLayout?.left,
    previewLayout?.top,
    selectedCmd?.id,
    Boolean(selectedCmd?.paletteSessionPreview)
  ]);

  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen(v => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const onOpen = () => setOpen(true);
    window.addEventListener(OPEN_COMMAND_PALETTE_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_COMMAND_PALETTE_EVENT, onOpen);
  }, []);

  useEffect(() => {
    if (open) {
      setQuery("");
      setSelectedIndex(0);
    }
  }, [open]);

  useEffect(() => {
    if (!open || !projectCtx) {
      if (!open) {
        setProjectIndex(null);
        setIndexError(false);
      }
      return;
    }

    let cancelled = false;
    setIndexLoading(true);
    setIndexError(false);
    fetch(
      `/api/v1/projects/${encodeURIComponent(projectCtx.projectId)}/command-palette-index`,
      { cache: "no-store" }
    )
      .then(async res => {
        if (!res.ok) {
          throw new Error(`index ${res.status}`);
        }
        return res.json() as Promise<PaletteIndexPayload>;
      })
      .then(data => {
        if (!cancelled && data) {
          setProjectIndex(data);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setProjectIndex(emptyIndexPayload());
          setIndexError(true);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIndexLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [open, projectCtx?.projectId, projectCtx]);

  const runCommand = useCallback(
    (cmd: CommandItem) => {
      if (shouldRecordPaletteAction(cmd.section)) {
        recordPaletteAction(cmd.id);
      }
      if (cmd.onSelect) {
        cmd.onSelect();
      } else if (cmd.href) {
        router.push(cmd.href);
      }
      setOpen(false);
    },
    [router]
  );

  const onInputKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIndex(i =>
        flatIds.length === 0 ? 0 : (i + 1) % flatIds.length
      );
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIndex(i =>
        flatIds.length === 0
          ? 0
          : (i - 1 + flatIds.length) % flatIds.length
      );
    } else if (e.key === "Enter") {
      e.preventDefault();
      const cmd = paletteListCommands[selectedIndex];
      if (cmd) {
        runCommand(cmd);
      }
    }
  };

  const mod = primaryModLabel();

  const searchEmptyMessage = (() => {
    if (!projectCtx && tokens.length === 0) {
      return "Type to search home, sidebar, and navigation.";
    }
    if (!projectCtx) {
      return filteredVisible.length === 0 ? "No matching items." : null;
    }
    if (indexLoading && tokens.length === 0) {
      return null;
    }
    if (indexError && tokens.length === 0) {
      return "Could not load the project index (server error). Sidebar links still work.";
    }
    if (
      projectIndex &&
      indexItemCount === 0 &&
      tokens.length === 0 &&
      !indexLoading
    ) {
      return "Nothing indexed for this project yet.";
    }
    if (
      projectCtx &&
      tokens.length === 0 &&
      filteredVisible.length === 0 &&
      !indexLoading &&
      projectIndex &&
      indexItemCount > 0
    ) {
      return "No evidence (chunks or highlights), observations, or recommendations yet. Type to search documents, sessions, codebook tags, and more.";
    }
    if (filteredVisible.length === 0 && tokens.length > 0) {
      return "No matching items.";
    }
    return null;
  })();

  const entireProjectSearchPath =
    projectCtx != null
      ? `/spaces/${projectCtx.spaceId}/projects/${projectCtx.projectId}/search`
      : "";

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Portal>
        <Dialog.Backdrop
          className={cn(
            "fixed inset-0 z-50 bg-black/55 transition-opacity duration-150",
            "dark:bg-black/72",
            "data-ending-style:opacity-0 data-starting-style:opacity-0",
            "supports-backdrop-filter:backdrop-blur-sm"
          )}
        />
        <Dialog.Popup
          className={cn(
            "fixed left-1/2 top-[12vh] z-50 w-[min(100vw-1.5rem,42rem)] -translate-x-1/2",
            "rounded-xl border border-border/50 bg-card text-card-foreground shadow-[0_12px_40px_-12px_hsl(0_0%_0%/0.45)]",
            "dark:shadow-[0_16px_48px_-12px_hsl(0_0%_0%/0.55)]",
            "outline-none transition duration-200",
            "data-ending-style:scale-95 data-ending-style:opacity-0",
            "data-starting-style:scale-95 data-starting-style:opacity-0"
          )}
          initialFocus={inputRef}
        >
            <div ref={mainPanelRef} className="flex flex-col">
          <Dialog.Title className="sr-only">Command palette</Dialog.Title>
          <Dialog.Description className="sr-only">
            Search project content, sidebar places, and actions. When the query
            is empty, recent actions and main evidence types are shown first;
            type to match navigation and everything else.
          </Dialog.Description>

          <div className="flex items-center gap-2 border-b border-border/60 bg-muted/25 px-3 py-2">
            <Search className="size-4 shrink-0 text-muted-foreground" />
            <Input
              ref={inputRef}
              value={query}
              onChange={e => setQuery(e.target.value)}
              onKeyDown={onInputKeyDown}
              placeholder={
                projectCtx
                  ? "Search evidence, chunks, observations, sessions, actions…"
                  : "Search navigation…"
              }
              className="h-9 border-0 bg-transparent px-2 shadow-none focus-visible:ring-0"
              autoComplete="off"
              aria-autocomplete="list"
              aria-busy={indexLoading && !!projectCtx}
              aria-controls="command-palette-list"
            />
            <kbd className="hidden shrink-0 rounded border border-border bg-muted/80 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground sm:inline">
              Esc
            </kbd>
          </div>

          <div
            id="command-palette-list"
            ref={listRef}
            role="listbox"
            aria-label="Commands"
            className="max-h-[min(50vh,22rem)] overflow-y-auto py-2"
          >
            {searchEmptyMessage && filteredVisible.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-muted-foreground">
                {searchEmptyMessage}
              </p>
            ) : null}
            {sortedSectionKeys.map(section => {
              const items = grouped.get(section) ?? [];
              const totalInSection =
                sectionMatchTotals.get(section) ?? items.length;
              const showViewAll =
                section !== "Entire project" &&
                section !== "Workspace" &&
                !!entireProjectSearchPath &&
                totalInSection > PALETTE_PER_GROUP_LIMIT;
              const viewAllHref = showViewAll
                ? buildPaletteSectionViewAllHref(
                    entireProjectSearchPath,
                    query,
                    section
                  )
                : null;
              return (
                <div key={section} className="px-1">
                  {section === "Entire project" ? (
                    <div
                      className="mx-2 mb-1 mt-2 border-t border-border"
                      aria-hidden
                    />
                  ) : (
                    <div className="px-3 pb-1 pt-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                      {section}
                    </div>
                  )}
                  <div className="flex flex-col gap-0.5">
                    {items.map(cmd => {
                      const flatIndex = paletteListCommands.findIndex(
                        c => c.id === cmd.id
                      );
                      const selected = flatIndex === selectedIndex;
                      const Icon = cmd.icon;
                      const subtitleSnip = paletteSubtitleSnippet(cmd, tokens);
                      return (
                        <button
                          key={cmd.id}
                          ref={selected ? selectedRef : undefined}
                          type="button"
                          role="option"
                          aria-selected={selected}
                          onMouseEnter={() => setSelectedIndex(flatIndex)}
                          onClick={() => runCommand(cmd)}
                          className={cn(
                            "flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm outline-none transition-colors",
                            selected
                              ? "bg-primary/22 text-foreground ring-1 ring-inset ring-primary/35"
                              : "hover:bg-muted hover:text-foreground active:bg-muted/90"
                          )}
                        >
                          <Icon
                            className={cn(
                              "size-4 shrink-0",
                              selected ? "text-primary opacity-100" : "opacity-75"
                            )}
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate">
                              <PaletteHighlightedText
                                text={palettePrimarySnippet(cmd, tokens)}
                                tokens={tokens}
                              />
                            </span>
                            {subtitleSnip ? (
                              <span
                                className={cn(
                                  "mt-0.5 block truncate text-xs opacity-80",
                                  selected
                                    ? "text-accent-foreground/90"
                                    : "text-muted-foreground"
                                )}
                              >
                                <PaletteHighlightedText
                                  text={subtitleSnip}
                                  tokens={tokens}
                                />
                              </span>
                            ) : null}
                          </span>
                          {cmd.shortcutLabel ? (
                            <kbd className="shrink-0 rounded border border-border/80 bg-background/50 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                              {cmd.shortcutLabel}
                            </kbd>
                          ) : null}
                        </button>
                      );
                    })}
                    {viewAllHref ? (
                      <Link
                        href={viewAllHref}
                        onClick={() => setOpen(false)}
                        className="rounded-md px-3 py-1.5 text-left text-xs font-medium text-primary underline-offset-2 hover:bg-muted hover:underline"
                      >
                        View all {totalInSection}
                      </Link>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border/60 bg-muted/20 px-3 py-2 text-[10px] text-muted-foreground">
            {projectCtx && indexLoading ? (
              <span className="text-muted-foreground/90">Indexing…</span>
            ) : null}
            {projectCtx && !indexLoading && !indexError && projectIndex ? (
              <span>
                {indexItemCount} indexed
                {tokens.length > 0
                  ? ` · ${filteredVisible.length} shown (max ${PALETTE_PER_GROUP_LIMIT} per group)`
                  : ""}
              </span>
            ) : null}
            <span>
              <kbd className="rounded border border-border px-1 font-mono">
                ↑↓
              </kbd>{" "}
              navigate
            </span>
            <span>
              <kbd className="rounded border border-border px-1 font-mono">
                ↵
              </kbd>{" "}
              open
            </span>
            <span>
              <kbd className="rounded border border-border px-1 font-mono">
                {mod}K
              </kbd>{" "}
              toggle
            </span>
          </div>
            </div>
        </Dialog.Popup>

        {showTextPreview && selectedCmd && previewLayout ? (
          <aside
            className={cn(
              "pointer-events-none fixed z-[51] flex flex-col overflow-hidden rounded-xl border border-border/50",
              "bg-card/95 text-card-foreground shadow-[0_12px_40px_-12px_hsl(0_0%_0%/0.45)] backdrop-blur-sm",
              "dark:bg-card/90 dark:shadow-[0_16px_48px_-12px_hsl(0_0%_0%/0.55)]"
            )}
            style={{
              left: previewLayout.left,
              top: previewLayout.top,
              width: previewLayout.width,
              height: previewHeightPx
            }}
            aria-hidden
          >
            <div className="shrink-0 border-b border-border/40 px-3 py-2 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
              Source
            </div>
            {selectedCmd.paletteSessionPreview ? (
              <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-hidden px-3 py-2.5 text-xs leading-relaxed text-muted-foreground">
                <div className="shrink-0 space-y-1.5">
                  <div className="break-words">
                    <span className="font-semibold text-foreground/90">
                      Date
                    </span>
                    <span className="mx-1.5 text-border">·</span>
                    <PaletteHighlightedText
                      text={selectedCmd.paletteSessionPreview.dateLine}
                      tokens={tokens}
                    />
                  </div>
                  <div className="break-words">
                    <span className="font-semibold text-foreground/90">
                      Participants
                    </span>
                    <span className="mx-1.5 text-border">·</span>
                    <PaletteHighlightedText
                      text={selectedCmd.paletteSessionPreview.participantsLine}
                      tokens={tokens}
                    />
                  </div>
                </div>
                <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-hidden">
                  <div className="shrink-0 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                    Transcript
                  </div>
                  <div
                    ref={previewSessionTranscriptRef}
                    className="min-h-0 flex-1 overflow-hidden"
                  >
                    <div
                      className="break-words"
                      style={{
                        display: "-webkit-box",
                        WebkitBoxOrient: "vertical",
                        WebkitLineClamp: previewLineClamp,
                        overflow: "hidden",
                        wordBreak: "break-word"
                      }}
                    >
                      {selectedCmd.paletteSessionPreview.transcript.trim() ? (
                        <PaletteHighlightedText
                          text={buildKeywordPreviewExcerpt(
                            selectedCmd.paletteSessionPreview.transcript,
                            tokens,
                            previewTextMaxChars
                          )}
                          tokens={tokens}
                        />
                      ) : (
                        <span className="italic opacity-70">
                          No transcript text yet.
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div
                ref={previewTextBoxRef}
                className="min-h-0 flex-1 overflow-hidden px-3 py-2.5 text-xs leading-relaxed text-muted-foreground"
              >
                <div
                  className="break-words"
                  style={{
                    display: "-webkit-box",
                    WebkitBoxOrient: "vertical",
                    WebkitLineClamp: previewLineClamp,
                    overflow: "hidden",
                    wordBreak: "break-word"
                  }}
                >
                  <PaletteHighlightedText
                    text={palettePreviewSnippet(
                      selectedCmd,
                      tokens,
                      previewTextMaxChars
                    )}
                    tokens={tokens}
                  />
                </div>
              </div>
            )}
          </aside>
        ) : null}
      </Dialog.Portal>
    </Dialog.Root>
  );
}
