"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode
} from "react";

export type ProjectChatSource = {
  uri: string;
  label: string;
  title: string | null;
  score: number | null;
  snippet: string;
  /** Short excerpt for hover card (when different from snippet). */
  previewSnippet?: string;
  chain?: { kind: string; id: string; title: string; quoteId?: string }[];
  links?: {
    chunkPath?: string;
    interviewPath?: string;
    recommendationPath?: string;
    synthesisWorkbenchPath?: string;
    chunksPath?: string;
    outcomesPath?: string;
  };
  sourceMeta?: {
    stableQuoteId?: string | null;
    pipelineType?: string | null;
    sourceRecordId?: string | null;
    method?: string | null;
    participantId?: string | null;
    capturedAt?: string | null;
    speakerSummary?: string | null;
  };
  /** Lazy-load full quote + chain from API. */
  fetchUri?: string;
};

export type SourcesPanelState =
  | { open: false }
  | {
      open: true;
      view: "list" | "detail";
      sources: ProjectChatSource[];
      detailIndex: number;
      contextLine: string;
    };

type SourcesPanelContextValue = {
  panel: SourcesPanelState;
  openSourcesPanel: (
    sources: ProjectChatSource[],
    contextLine: string,
    view?: "list" | "detail",
    detailIndex?: number
  ) => void;
  closeSourcesPanel: () => void;
  setPanelView: (patch: {
    view?: "list" | "detail";
    detailIndex?: number;
  }) => void;
};

const SourcesPanelContext = createContext<SourcesPanelContextValue | null>(null);

export function ProjectChatSourcesProvider({ children }: { children: ReactNode }) {
  const [panel, setPanel] = useState<SourcesPanelState>({ open: false });

  const openSourcesPanel = useCallback(
    (
      sources: ProjectChatSource[],
      contextLine: string,
      view: "list" | "detail" = "list",
      detailIndex = 0
    ) => {
      if (sources.length === 0) return;
      setPanel({
        open: true,
        view,
        sources,
        detailIndex: Math.min(Math.max(detailIndex, 0), sources.length - 1),
        contextLine
      });
    },
    []
  );

  const closeSourcesPanel = useCallback(() => setPanel({ open: false }), []);

  const setPanelView = useCallback(
    (patch: { view?: "list" | "detail"; detailIndex?: number }) => {
      setPanel(prev => {
        if (!prev.open) return prev;
        return { ...prev, ...patch };
      });
    },
    []
  );

  const value = useMemo(
    () => ({
      panel,
      openSourcesPanel,
      closeSourcesPanel,
      setPanelView
    }),
    [panel, openSourcesPanel, closeSourcesPanel, setPanelView]
  );

  return (
    <SourcesPanelContext.Provider value={value}>
      {children}
    </SourcesPanelContext.Provider>
  );
}

export function useProjectChatSources() {
  const ctx = useContext(SourcesPanelContext);
  if (!ctx) {
    throw new Error(
      "useProjectChatSources must be used within ProjectChatSourcesProvider"
    );
  }
  return ctx;
}
