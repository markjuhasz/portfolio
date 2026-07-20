"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type MouseEvent, type KeyboardEvent } from "react";
import Link from "next/link";
import { SourceLink } from "@web/components/source-links";
import { ChevronDown, ChevronUp, Info } from "lucide-react";
import type { ProjectMapData, ProjectMapNode } from "@web/lib/project-map-data";
import { ProjectMapCanvas } from "@web/components/project-map/project-map-canvas";
import {
  AddEvidenceMapButton,
  AddObservationMapButton,
  AddRecommendationMapButton,
  refreshProjectMapData
} from "@web/components/project-map/project-outcome-modals";
import { ProjectMapFilterBar } from "@web/components/project-map/project-map-filter-bar";
import {
  clampScoreFilter,
  computeScoreBounds,
  defaultScoreFilter,
  passesScoreFilter,
  type ProjectMapScoreFilterState
} from "@web/lib/project-map-filter-utils";
import { cn } from "@web/lib/utils";
import { Tooltip, TooltipContent, TooltipTrigger } from "@web/components/ui/tooltip";

type LinkPolarity = "PROVES" | "DISPROVES" | "NEUTRAL";
type ColumnFocus = "evidence" | "observations" | "recommendations";

const LANE_COLORED_SHADOW: Record<ColumnFocus, string> = {
  evidence:
    "shadow-[0_2px_22px_-6px_rgba(56,189,233,0.14)] dark:shadow-[0_2px_22px_-6px_rgba(56,189,233,0.18)]",
  observations:
    "shadow-[0_2px_22px_-6px_rgba(139,92,246,0.12)] dark:shadow-[0_2px_22px_-6px_rgba(139,92,246,0.16)]",
  recommendations:
    "shadow-[0_2px_22px_-6px_rgba(251,191,36,0.14)] dark:shadow-[0_2px_22px_-6px_rgba(251,191,36,0.18)]"
};

/** Lane: subtle tinted shadow; focused keeps the same shadow and adds a ring stroke. */
const COLUMN_LANE_UI: Record<
  ColumnFocus,
  {
    idleChrome: string;
    focusedChrome: string;
    /** 2px vertical bar on cards (square left edge on card) */
    cardAccentBar: string;
    /** Selected card ring */
    selectedCardRing: string;
    radioAccent: string;
  }
> = {
  evidence: {
    idleChrome: cn(
      "rounded-xl bg-muted/8 ring-1 ring-border/10",
      LANE_COLORED_SHADOW.evidence
    ),
    focusedChrome: cn(
      "rounded-xl bg-muted/12 ring-[1.5px] ring-sky-500/40 dark:ring-sky-400/38",
      LANE_COLORED_SHADOW.evidence
    ),
    cardAccentBar: "bg-sky-500/80 dark:bg-sky-400/85",
    selectedCardRing: "ring-[2.5px] ring-sky-500/38 dark:ring-sky-400/34",
    radioAccent: "accent-sky-400"
  },
  observations: {
    idleChrome: cn(
      "rounded-xl bg-muted/8 ring-1 ring-border/10",
      LANE_COLORED_SHADOW.observations
    ),
    focusedChrome: cn(
      "rounded-xl bg-muted/12 ring-[1.5px] ring-violet-500/40 dark:ring-violet-400/38",
      LANE_COLORED_SHADOW.observations
    ),
    cardAccentBar: "bg-violet-500/80 dark:bg-violet-400/85",
    selectedCardRing: "ring-[2.5px] ring-violet-500/38 dark:ring-violet-400/34",
    radioAccent: "accent-violet-400"
  },
  recommendations: {
    idleChrome: cn(
      "rounded-xl bg-muted/8 ring-1 ring-border/10",
      LANE_COLORED_SHADOW.recommendations
    ),
    focusedChrome: cn(
      "rounded-xl bg-muted/12 ring-[1.5px] ring-amber-400/45 dark:ring-amber-300/40",
      LANE_COLORED_SHADOW.recommendations
    ),
    cardAccentBar: "bg-amber-400/90 dark:bg-amber-300/88",
    selectedCardRing: "ring-[2.5px] ring-amber-400/42 dark:ring-amber-300/38",
    radioAccent: "accent-amber-400"
  }
};

type DisplayNode = ProjectMapNode & {
  synthetic?: boolean;
  relatedNodeIds?: string[];
  syntheticKind?: "spacer";
  spacerHeightPx?: number;
  groupObservationId?: string;
  evidenceChildren?: ProjectMapNode[];
};

const EVIDENCE_FOCUS_CARD_MIN_H = 116;
/** Minimum vertical space between stacked cards (must stay in sync across columns). */
const MIN_VERTICAL_CARD_GAP_PX = 24;
const EVIDENCE_FOCUS_GAP = MIN_VERTICAL_CARD_GAP_PX;
const CARD_COLLAPSED_MIN_H = 72;
/** Layout estimate for map rows when ResizeObserver has not measured yet. */
const EVIDENCE_CARD_LAYOUT_DEFAULT_H = 148;
const OBS_REC_CARD_LAYOUT_DEFAULT_H = 128;

function evidenceGroupHeaderId(nodeId: string): string {
  return `${nodeId}:header`;
}

function isLeafEvidenceProjectNode(node: ProjectMapNode): boolean {
  if (node.kind !== "evidence") return false;
  const st = node.meta.sourceType;
  return (
    st === "analysis-chunk" ||
    st === "highlight" ||
    st === "manual-evidence" ||
    st === "survey-aggregate" ||
    st === "survey-response"
  );
}

function isLeafEvidenceCardId(nodeId: string): boolean {
  return (
    /^evidence:(analysis-chunk|highlight|manual-evidence|survey-aggregate|survey-response):/.test(
      nodeId
    ) || nodeId.startsWith("evidence-copy:")
  );
}

/** One DOM row per slice; connectors use this id (canvas matches `data-node-id`). */
function evidenceDisplaySlice(ev: ProjectMapNode, sliceId: string): DisplayNode {
  return {
    ...ev,
    id: `evidence-copy:${sliceId}`,
    synthetic: true,
    relatedNodeIds: [ev.id]
  };
}

function canonicalAnalysisChunkNodeId(node: DisplayNode | ProjectMapNode | null): string | null {
  if (!node || node.kind !== "evidence") return null;
  const st = String(node.meta?.sourceType ?? "");
  if (st !== "analysis-chunk") return null;
  const d = node as DisplayNode;
  const fromRelated = d.relatedNodeIds?.find(id =>
    id.startsWith("evidence:analysis-chunk:")
  );
  const canon =
    fromRelated ??
    (!d.synthetic && node.id.startsWith("evidence:analysis-chunk:")
      ? node.id
      : "");
  if (canon.startsWith("evidence:analysis-chunk:")) return canon;
  if (node.id.startsWith("evidence:analysis-chunk:")) return node.id;
  return null;
}

type EvidenceObservationLinkTarget = {
  entityType:
    | "analysis-chunk"
    | "highlight"
    | "manual-evidence"
    | "survey-aggregate"
    | "survey-response";
  entityId: string;
  /** Matches `ProjectMapEdge.fromNodeId` in loaded data. */
  graphFromNodeId: string;
};

/** Chunks and/or highlights that can be linked to observations from the panel (including all members of a grouped row). */
function evidenceLinkTargetsForObservationUI(
  node: DisplayNode | ProjectMapNode | null
): EvidenceObservationLinkTarget[] {
  if (!node || node.kind !== "evidence") return [];
  const st = String(node.meta?.sourceType ?? "");
  if (st === "grouped-evidence") {
    const d = node as DisplayNode;
    const out: EvidenceObservationLinkTarget[] = [];
    for (const id of d.relatedNodeIds ?? []) {
      if (id.startsWith("evidence:analysis-chunk:")) {
        out.push({
          entityType: "analysis-chunk",
          entityId: parseNodeEntityId(id),
          graphFromNodeId: id
        });
      } else if (id.startsWith("evidence:highlight:")) {
        out.push({
          entityType: "highlight",
          entityId: parseNodeEntityId(id),
          graphFromNodeId: id
        });
      } else if (id.startsWith("evidence:manual-evidence:")) {
        out.push({
          entityType: "manual-evidence",
          entityId: parseNodeEntityId(id),
          graphFromNodeId: id
        });
      } else if (id.startsWith("evidence:survey-aggregate:")) {
        out.push({
          entityType: "survey-aggregate",
          entityId: parseNodeEntityId(id),
          graphFromNodeId: id
        });
      } else if (id.startsWith("evidence:survey-response:")) {
        out.push({
          entityType: "survey-response",
          entityId: parseNodeEntityId(id),
          graphFromNodeId: id
        });
      }
    }
    return out;
  }
  const chunk = canonicalAnalysisChunkNodeId(node);
  if (chunk) {
    return [
      {
        entityType: "analysis-chunk",
        entityId: parseNodeEntityId(chunk),
        graphFromNodeId: chunk
      }
    ];
  }
  const hl = canonicalHighlightNodeId(node);
  if (hl) {
    return [
      {
        entityType: "highlight",
        entityId: parseNodeEntityId(hl),
        graphFromNodeId: hl
      }
    ];
  }
  if (String(node.meta?.sourceType ?? "") === "manual-evidence" && node.id.startsWith("evidence:manual-evidence:")) {
    return [
      {
        entityType: "manual-evidence",
        entityId: parseNodeEntityId(node.id),
        graphFromNodeId: node.id
      }
    ];
  }
  const stSurvey = String(node.meta?.sourceType ?? "");
  if (stSurvey === "survey-aggregate" && node.id.startsWith("evidence:survey-aggregate:")) {
    return [
      {
        entityType: "survey-aggregate",
        entityId: parseNodeEntityId(node.id),
        graphFromNodeId: node.id
      }
    ];
  }
  if (stSurvey === "survey-response" && node.id.startsWith("evidence:survey-response:")) {
    return [
      {
        entityType: "survey-response",
        entityId: parseNodeEntityId(node.id),
        graphFromNodeId: node.id
      }
    ];
  }
  return [];
}

function canonicalHighlightNodeId(node: DisplayNode | ProjectMapNode | null): string | null {
  if (!node || node.kind !== "evidence") return null;
  if (String(node.meta?.sourceType ?? "") !== "highlight") return null;
  const d = node as DisplayNode;
  const fromRelated = d.relatedNodeIds?.find(id => id.startsWith("evidence:highlight:"));
  const canon =
    fromRelated ??
    (!d.synthetic && node.id.startsWith("evidence:highlight:") ? node.id : "");
  if (canon.startsWith("evidence:highlight:")) return canon;
  if (node.id.startsWith("evidence:highlight:")) return node.id;
  return null;
}

function EvidenceMapMetaDetails({
  meta,
  projectBasePath
}: {
  meta: ProjectMapNode["meta"];
  projectBasePath?: string;
}) {
  const date = meta.evidenceDateLabel;
  const sourceLabel = meta.sourceLabel != null ? String(meta.sourceLabel) : "";
  const interview = meta.interview != null ? String(meta.interview) : "";
  const interviewId = meta.interviewId != null ? String(meta.interviewId) : "";
  const participant = meta.participantLabel != null ? String(meta.participantLabel) : "";
  const surveyName = meta.surveyName != null ? String(meta.surveyName) : "";
  const surveyId = meta.surveyId != null ? String(meta.surveyId) : "";
  const questionKey = meta.questionKey != null ? String(meta.questionKey) : "";
  const sessionHref =
    projectBasePath && interviewId
      ? `${projectBasePath}/interviews/${interviewId}`
      : null;
  const surveyHref =
    projectBasePath && surveyId
      ? `${projectBasePath}/collecting/evidence/surveys/${surveyId}?mode=view`
      : null;
  return (
    <div className="mt-2 space-y-1 border-t border-border/40 pt-2 text-[10px] text-muted-foreground">
      {date ? (
        <div>
          <span className="text-muted-foreground">Created</span>{" "}
          <span className="text-foreground/90">{date}</span>
        </div>
      ) : null}
      {sourceLabel || interview ? (
        <div>
          <span className="text-muted-foreground">Source</span>{" "}
          {sourceLabel ? (
            <span className="text-foreground/90">{sourceLabel}</span>
          ) : null}
          {sourceLabel && interview ? <span className="text-foreground/70"> · </span> : null}
          {interview && sessionHref ? (
            <Link
              href={sessionHref}
              className="text-primary underline-offset-2 hover:underline"
            >
              {interview}
            </Link>
          ) : interview ? (
            <span className="text-foreground/90">{interview}</span>
          ) : null}
        </div>
      ) : null}
      {participant ? (
        <div>
          <span className="text-muted-foreground">Participant</span>{" "}
          <span className="text-foreground/90">{participant}</span>
        </div>
      ) : null}
      {questionKey ? (
        <div>
          <span className="text-muted-foreground">Question</span>{" "}
          <span className="text-foreground/90">{questionKey}</span>
        </div>
      ) : null}
      {surveyName && surveyHref ? (
        <div>
          <span className="text-muted-foreground">Survey</span>{" "}
          <Link
            href={surveyHref}
            className="text-primary underline-offset-2 hover:underline"
          >
            {surveyName}
          </Link>
        </div>
      ) : surveyName ? (
        <div>
          <span className="text-muted-foreground">Survey</span>{" "}
          <span className="text-foreground/90">{surveyName}</span>
        </div>
      ) : null}
    </div>
  );
}

/** One-line provenance for compact evidence cards on the map. */
function EvidenceCardSourceRow({ meta }: { meta: ProjectMapNode["meta"] }) {
  const sourceLabel = meta.sourceLabel != null ? String(meta.sourceLabel) : "";
  const interview = meta.interview != null ? String(meta.interview) : "";
  const date = meta.evidenceDateLabel != null ? String(meta.evidenceDateLabel) : "";
  const parts = [date, sourceLabel, interview].filter(Boolean);
  if (parts.length === 0) return null;
  const full = parts.join(" · ");
  return (
    <div className="mt-2 min-w-0 text-[10px] leading-snug text-muted-foreground">
      <span className="line-clamp-2 break-words" title={full}>
        {full}
      </span>
    </div>
  );
}

function formatRecommendationStatus(raw: unknown): string | null {
  if (raw == null || raw === "") return null;
  return String(raw).replace(/_/g, " ");
}

type Props = {
  spaceId: string;
  projectId: string;
  initialData: ProjectMapData;
};

type EntityRef = {
  entityType:
    | "analysis-chunk"
    | "highlight"
    | "manual-evidence"
    | "survey-aggregate"
    | "survey-response"
    | "observation"
    | "recommendation"
    | "roadmap-item";
  entityId: string;
};

function badgeTone(score: number): string {
  if (score > 0) return "border-emerald-700/60 text-tertiary";
  if (score < 0) return "border-rose-700/60 text-rose-200";
  return "border-border/50 text-foreground/90";
}

function scoreLabel(score: number): string {
  if (score > 0) return `+${score}`;
  return `${score}`;
}

function parseNodeEntityId(nodeId: string): string {
  const parts = nodeId.split(":");
  return parts[parts.length - 1] ?? "";
}

function entityRefForDisplayNode(node: DisplayNode): EntityRef | null {
  if (node.kind === "evidence") {
    const chunkCanon = canonicalAnalysisChunkNodeId(node);
    if (chunkCanon) {
      return { entityType: "analysis-chunk", entityId: parseNodeEntityId(chunkCanon) };
    }
    const highlightCanon = canonicalHighlightNodeId(node);
    if (highlightCanon) {
      return { entityType: "highlight", entityId: parseNodeEntityId(highlightCanon) };
    }
    if (
      String(node.meta?.sourceType ?? "") === "manual-evidence" &&
      node.id.startsWith("evidence:manual-evidence:")
    ) {
      return { entityType: "manual-evidence", entityId: parseNodeEntityId(node.id) };
    }
    const st = String(node.meta?.sourceType ?? "");
    if (st === "survey-aggregate" && node.id.startsWith("evidence:survey-aggregate:")) {
      return { entityType: "survey-aggregate", entityId: parseNodeEntityId(node.id) };
    }
    if (st === "survey-response" && node.id.startsWith("evidence:survey-response:")) {
      return { entityType: "survey-response", entityId: parseNodeEntityId(node.id) };
    }
    return null;
  }
  if (node.kind === "observation") {
    const baseId =
      node.relatedNodeIds?.[0] && node.relatedNodeIds[0].startsWith("observation:")
        ? node.relatedNodeIds[0]
        : node.id;
    if (!baseId.startsWith("observation:")) return null;
    return { entityType: "observation", entityId: parseNodeEntityId(baseId) };
  }
  if (node.kind === "recommendation") {
    const baseId =
      node.relatedNodeIds?.[0] && node.relatedNodeIds[0].startsWith("recommendation:")
        ? node.relatedNodeIds[0]
        : node.id;
    if (!baseId.startsWith("recommendation:")) return null;
    return { entityType: "recommendation", entityId: parseNodeEntityId(baseId) };
  }
  return null;
}

function evidenceObservationLinkCount(
  edges: ProjectMapData["edges"]
): Map<string, number> {
  const m = new Map<string, number>();
  for (const e of edges) {
    if (!e.fromNodeId.startsWith("evidence:")) continue;
    if (!e.toNodeId.startsWith("observation:")) continue;
    m.set(e.fromNodeId, (m.get(e.fromNodeId) ?? 0) + 1);
  }
  return m;
}

/** Linked evidence first; then more observation links; then more recent. */
function compareEvidenceForProjectMap(
  a: ProjectMapNode,
  b: ProjectMapNode,
  linkCounts: Map<string, number>
): number {
  const ca = linkCounts.get(a.id) ?? 0;
  const cb = linkCounts.get(b.id) ?? 0;
  const aLinked = ca > 0;
  const bLinked = cb > 0;
  if (aLinked !== bLinked) return aLinked ? -1 : 1;
  if (ca !== cb) return cb - ca;
  const ta =
    typeof a.meta.evidenceSortTimeMs === "number" ? a.meta.evidenceSortTimeMs : 0;
  const tb =
    typeof b.meta.evidenceSortTimeMs === "number" ? b.meta.evidenceSortTimeMs : 0;
  if (ta !== tb) return tb - ta;
  return a.id.localeCompare(b.id);
}

const EXPANDED_GROUP_HEADER_GAP_PX = EVIDENCE_FOCUS_GAP;

function layoutSpacer(
  kind: ProjectMapNode["kind"],
  id: string,
  heightPx: number
): DisplayNode {
  return {
    id,
    kind,
    title: "",
    summary: "",
    tags: [],
    confidence: null,
    meta: {},
    synthetic: true,
    syntheticKind: "spacer",
    spacerHeightPx: heightPx,
    signedScore: { proves: 0, disproves: 0, neutral: 0, score: 0 }
  };
}

function evidenceGroupStackHeight(
  nodeId: string,
  evidenceChildren: ProjectMapNode[],
  expandedEvidenceGroups: string[],
  getCardHeight: (id: string) => number
): number {
  const isExpanded =
    expandedEvidenceGroups.includes(nodeId) && evidenceChildren.length > 1;
  if (!isExpanded) return CARD_COLLAPSED_MIN_H;
  const headerH = Math.max(getCardHeight(evidenceGroupHeaderId(nodeId)), CARD_COLLAPSED_MIN_H);
  const body =
    evidenceChildren.reduce((sum, c) => sum + getCardHeight(c.id), 0) +
    (evidenceChildren.length - 1) * EVIDENCE_FOCUS_GAP;
  return headerH + EXPANDED_GROUP_HEADER_GAP_PX + body;
}

/** If stacking evidence cards without a group would exceed this height, use collapsed group UI. */
const COLLAPSE_GROUP_MIN_STACK_PX = 200;

function estimatedUngroupedEvidenceStackHeight(
  evidenceChildren: ProjectMapNode[],
  getCardHeight: (id: string) => number,
  rowGap: number
): number {
  if (evidenceChildren.length === 0) return 0;
  let h = 0;
  for (let i = 0; i < evidenceChildren.length; i++) {
    h += getCardHeight(evidenceChildren[i].id);
    if (i > 0) h += rowGap;
  }
  return h;
}

function shouldUseCollapsedEvidenceGroup(
  evidenceChildren: ProjectMapNode[],
  getCardHeight: (id: string) => number,
  rowGap: number
): boolean {
  if (evidenceChildren.length <= 1) return false;
  return (
    estimatedUngroupedEvidenceStackHeight(evidenceChildren, getCardHeight, rowGap) >
    COLLAPSE_GROUP_MIN_STACK_PX
  );
}

export function ProjectMapView({ spaceId, projectId, initialData }: Props) {
  const [data, setData] = useState(initialData);
  useEffect(() => {
    setData(initialData);
  }, [initialData]);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [columnFocus, setColumnFocus] = useState<ColumnFocus>("evidence");
  const [expandedEvidenceGroups, setExpandedEvidenceGroups] = useState<string[]>([]);
  const [selectedThemes, setSelectedThemes] = useState<string[]>([]);
  const [scoreFilter, setScoreFilter] = useState<ProjectMapScoreFilterState>(() =>
    defaultScoreFilter(computeScoreBounds(initialData.observations, initialData.recommendations))
  );
  const [panelLinkPolarity, setPanelLinkPolarity] = useState<LinkPolarity>("PROVES");
  const [observationLinkPolarity, setObservationLinkPolarity] =
    useState<LinkPolarity>("PROVES");
  const [recommendationLinkPolarity, setRecommendationLinkPolarity] =
    useState<LinkPolarity>("PROVES");
  /** Per-row pending toggle markers, e.g. "evidence-obs:observation:UUID". */
  const [togglingLinkIds, setTogglingLinkIds] = useState<Set<string>>(
    () => new Set()
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showUnlinkedEvidence, setShowUnlinkedEvidence] = useState(true);
  const [measuredCardHeights, setMeasuredCardHeights] = useState<Record<string, number>>({});
  const nodeElementRef = useRef(new Map<string, HTMLElement>());
  const nodeResizeObserverRef = useRef<ResizeObserver | null>(null);

  useEffect(() => {
    const ro = new ResizeObserver(entries => {
      setMeasuredCardHeights(prev => {
        let next = prev;
        for (const entry of entries) {
          const el = entry.target as HTMLElement;
          const nodeId = el.dataset.nodeId;
          if (!nodeId) continue;
          const nextHeight = Math.round(entry.contentRect.height);
          if (prev[nodeId] === nextHeight) continue;
          if (next === prev) next = { ...prev };
          next[nodeId] = nextHeight;
        }
        return next;
      });
    });
    nodeResizeObserverRef.current = ro;
    return () => {
      ro.disconnect();
      nodeResizeObserverRef.current = null;
      nodeElementRef.current.clear();
    };
  }, []);

  const registerMeasuredNode = useCallback((nodeId: string) => {
    return (el: HTMLDivElement | null) => {
      const ro = nodeResizeObserverRef.current;
      const prev = nodeElementRef.current.get(nodeId);
      if (prev && prev !== el) {
        ro?.unobserve(prev);
        nodeElementRef.current.delete(nodeId);
      }
      if (!el) return;
      nodeElementRef.current.set(nodeId, el);
      ro?.observe(el);
      const nextHeight = Math.round(el.getBoundingClientRect().height);
      setMeasuredCardHeights(prevHeights =>
        prevHeights[nodeId] === nextHeight
          ? prevHeights
          : { ...prevHeights, [nodeId]: nextHeight }
      );
    };
  }, []);

  const refreshMap = useCallback(async () => {
    try {
      setData(await refreshProjectMapData(projectId));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not refresh map");
    }
  }, [projectId]);

  const columnAddButtonClass =
    "inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-foreground/90 ring-1 ring-border/20 bg-muted/25 transition-[background-color,box-shadow,color] hover:bg-muted/45 hover:ring-border/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40";

  const getCardHeight = useCallback(
    (nodeId: string): number => {
      const measured = measuredCardHeights[nodeId];
      if (typeof measured === "number" && measured > 0) return measured;
      if (isLeafEvidenceCardId(nodeId)) {
        return EVIDENCE_CARD_LAYOUT_DEFAULT_H;
      }
      return OBS_REC_CARD_LAYOUT_DEFAULT_H;
    },
    [measuredCardHeights]
  );

  const observationLinkCountByEvidenceId = useMemo(
    () => evidenceObservationLinkCount(data.edges),
    [data.edges]
  );

  const scoreBounds = useMemo(
    () => computeScoreBounds(data.observations, data.recommendations),
    [data.observations, data.recommendations]
  );

  useEffect(() => {
    setScoreFilter(prev => clampScoreFilter(prev, scoreBounds));
  }, [scoreBounds.min, scoreBounds.max]);

  const visibleEvidence = useMemo(() => {
    const sorted = [...data.evidence].sort((a, b) =>
      compareEvidenceForProjectMap(a, b, observationLinkCountByEvidenceId)
    );
    if (showUnlinkedEvidence) return sorted;
    return sorted.filter(n => (observationLinkCountByEvidenceId.get(n.id) ?? 0) > 0);
  }, [data.evidence, observationLinkCountByEvidenceId, showUnlinkedEvidence]);

  const visibleObservations = useMemo(() => {
    const themeSet = selectedThemes.length > 0 ? new Set(selectedThemes) : null;
    return data.observations.filter(node => {
      if (themeSet && !node.tags.some(t => themeSet.has(t))) return false;
      const hasIncomingEvidence = data.edges.some(
        e => e.toNodeId === node.id && e.fromNodeId.startsWith("evidence:")
      );
      if (!hasIncomingEvidence) return true;
      if (!passesScoreFilter(node.signedScore, scoreFilter)) return false;
      return true;
    });
  }, [data.observations, data.edges, scoreFilter, selectedThemes]);

  const visibleRecommendations = useMemo(() => {
    return data.recommendations.filter(node => {
      if (!passesScoreFilter(node.signedScore, scoreFilter)) return false;
      return true;
    });
  }, [data.recommendations, scoreFilter]);

  const visibleNodeSet = useMemo(
    () => new Set([...visibleEvidence, ...visibleObservations, ...visibleRecommendations].map(n => n.id)),
    [visibleEvidence, visibleObservations, visibleRecommendations]
  );

  const visibleEdges = useMemo(
    () =>
      data.edges.filter(
        e => visibleNodeSet.has(e.fromNodeId) && visibleNodeSet.has(e.toNodeId)
      ),
    [data.edges, visibleNodeSet]
  );

  const evidenceById = useMemo(
    () => new Map(visibleEvidence.map(node => [node.id, node])),
    [visibleEvidence]
  );

  const focusGraph = useMemo(() => {
    const rowGap = MIN_VERTICAL_CARD_GAP_PX;

    if (columnFocus === "evidence") {
      const obsById = new Map(visibleObservations.map(obs => [obs.id, obs]));
      const recById = new Map(visibleRecommendations.map(rec => [rec.id, rec]));
      const evidenceToObs = visibleEdges.filter(
        edge =>
          edge.fromNodeId.startsWith("evidence:") &&
          edge.toNodeId.startsWith("observation:")
      );
      const obsToRec = visibleEdges.filter(
        edge =>
          edge.fromNodeId.startsWith("observation:") &&
          edge.toNodeId.startsWith("recommendation:")
      );

      const observationNodes: DisplayNode[] = [];
      const recommendationNodes: DisplayNode[] = [];
      const connectors: typeof visibleEdges = [];
      const evidenceNodes: DisplayNode[] = [];
      const evidenceEdgeMap = new Map<string, typeof evidenceToObs>();
      for (const edge of evidenceToObs) {
        const list = evidenceEdgeMap.get(edge.fromNodeId) ?? [];
        list.push(edge);
        evidenceEdgeMap.set(edge.fromNodeId, list);
      }

      const pushEvidenceBlockGap = (afterEvidenceId: string, vi: number) => {
        if (vi >= visibleEvidence.length - 1) return;
        const g = MIN_VERTICAL_CARD_GAP_PX;
        evidenceNodes.push(
          layoutSpacer("evidence", `ev-block-gap:${afterEvidenceId}:${vi}`, g)
        );
        observationNodes.push(
          layoutSpacer("observation", `obs-block-gap:${afterEvidenceId}:${vi}`, g)
        );
        recommendationNodes.push(
          layoutSpacer("recommendation", `rec-block-gap:${afterEvidenceId}:${vi}`, g)
        );
      };

      for (let vi = 0; vi < visibleEvidence.length; vi++) {
        const evidenceNode = visibleEvidence[vi];
        const incoming = [...(evidenceEdgeMap.get(evidenceNode.id) ?? [])].sort((a, b) =>
          a.id.localeCompare(b.id)
        );
        evidenceNodes.push(evidenceNode);
        const validIncoming = incoming.filter(e => obsById.has(e.toNodeId));
        if (validIncoming.length === 0) {
          pushEvidenceBlockGap(evidenceNode.id, vi);
          continue;
        }

        let blockHeight = 0;

        for (let i = 0; i < validIncoming.length; i++) {
          const evObsEdge = validIncoming[i];
          const baseObs = obsById.get(evObsEdge.toNodeId)!;

          const obsCopyId = `observation-copy:${evObsEdge.id}`;
          observationNodes.push({
            ...baseObs,
            id: obsCopyId,
            synthetic: true,
            relatedNodeIds: [baseObs.id]
          });
          connectors.push({
            ...evObsEdge,
            id: `copy-link:${evObsEdge.id}`,
            toNodeId: obsCopyId
          });

          const orEdges = obsToRec
            .filter(or => or.fromNodeId === baseObs.id)
            .sort((a, b) => a.id.localeCompare(b.id));

          let recPushIdx = 0;
          for (const orEdge of orEdges) {
            const rec = recById.get(orEdge.toNodeId);
            if (!rec) continue;
            if (recPushIdx > 0) {
              recommendationNodes.push(
                layoutSpacer(
                  "recommendation",
                  `rec-intra-ev:${evidenceNode.id}:${evObsEdge.id}:${recPushIdx}`,
                  rowGap
                )
              );
            }
            const recCopyId = `recommendation-copy:${evObsEdge.id}:${orEdge.id}`;
            recommendationNodes.push({
              ...rec,
              id: recCopyId,
              synthetic: true,
              relatedNodeIds: [rec.id]
            });
            connectors.push({
              ...orEdge,
              id: `copy-rec:${evObsEdge.id}:${orEdge.id}`,
              fromNodeId: obsCopyId,
              toNodeId: recCopyId
            });
            recPushIdx++;
          }

          const obsH = getCardHeight(obsCopyId);
          let recStackH = 0;
          let rIdx = 0;
          for (const orEdge of orEdges) {
            if (!recById.get(orEdge.toNodeId)) continue;
            const recCopyId = `recommendation-copy:${evObsEdge.id}:${orEdge.id}`;
            recStackH += getCardHeight(recCopyId);
            if (rIdx > 0) recStackH += rowGap;
            rIdx++;
          }
          const contentH = Math.max(obsH, recStackH, CARD_COLLAPSED_MIN_H);

          const obsPad = contentH - obsH;
          if (obsPad > 0) {
            observationNodes.push(
              layoutSpacer("observation", `obs-rowpad:${evObsEdge.id}`, obsPad)
            );
          }
          const recPad = contentH - recStackH;
          if (recPad > 0) {
            recommendationNodes.push(
              layoutSpacer("recommendation", `rec-rowpad:${evObsEdge.id}`, recPad)
            );
          }

          blockHeight += contentH;
          if (i < validIncoming.length - 1) {
            blockHeight += rowGap;
            observationNodes.push(
              layoutSpacer("observation", `obs-between:${evidenceNode.id}:${i}`, rowGap)
            );
            recommendationNodes.push(
              layoutSpacer("recommendation", `rec-between:${evidenceNode.id}:${i}`, rowGap)
            );
          }
        }

        const evH = getCardHeight(evidenceNode.id);
        const totalBlockH = Math.max(blockHeight, evH);
        const evidencePad = Math.max(0, totalBlockH - evH);
        if (evidencePad > 0) {
          evidenceNodes.push(
            layoutSpacer("evidence", `spacer:${evidenceNode.id}`, evidencePad)
          );
        }
        const sidePad = Math.max(0, totalBlockH - blockHeight);
        if (sidePad > 0) {
          observationNodes.push(
            layoutSpacer("observation", `obs-blockpad:${evidenceNode.id}`, sidePad)
          );
          recommendationNodes.push(
            layoutSpacer("recommendation", `rec-blockpad:${evidenceNode.id}`, sidePad)
          );
        }

        pushEvidenceBlockGap(evidenceNode.id, vi);
      }

      return {
        evidenceNodes,
        observationNodes,
        recommendationNodes,
        connectors
      };
    }

    const evidenceByObservation = new Map<string, typeof visibleEdges>();
    for (const edge of visibleEdges) {
      if (!edge.toNodeId.startsWith("observation:")) continue;
      if (!edge.fromNodeId.startsWith("evidence:")) continue;
      const list = evidenceByObservation.get(edge.toNodeId) ?? [];
      list.push(edge);
      evidenceByObservation.set(edge.toNodeId, list);
    }

    const obsToRec = visibleEdges.filter(
      edge =>
        edge.fromNodeId.startsWith("observation:") &&
        edge.toNodeId.startsWith("recommendation:")
    );

    const targetObservations =
      columnFocus === "recommendations"
        ? visibleObservations.filter(obs =>
            obsToRec.some(edge => edge.fromNodeId === obs.id)
          )
        : visibleObservations;

    const targetObsSet = new Set(targetObservations.map(o => o.id));
    const obsById = new Map(visibleObservations.map(o => [o.id, o]));
    const recById = new Map(visibleRecommendations.map(r => [r.id, r]));

    /** Observations column lists every target observation, including those with no evidence links. */
    const obsBlocks = targetObservations;

    if (columnFocus === "observations") {
      const evidenceNodes: DisplayNode[] = [];
      const observationNodes: DisplayNode[] = [];
      const recommendationNodes: DisplayNode[] = [];
      const connectors: typeof visibleEdges = [];

      for (let oi = 0; oi < obsBlocks.length; oi++) {
        const obs = obsBlocks[oi];
        const incoming = (evidenceByObservation.get(obs.id) ?? []).filter(edge =>
          edge.fromNodeId.startsWith("evidence:")
        );
        const evidenceChildren = incoming
          .map(edge => evidenceById.get(edge.fromNodeId))
          .filter((node): node is ProjectMapNode => Boolean(node))
          .sort((a, b) => compareEvidenceForProjectMap(a, b, observationLinkCountByEvidenceId));
        const sortedIncoming = [...incoming].sort((a, b) => a.id.localeCompare(b.id));
        const orEdges = obsToRec
          .filter(e => e.fromNodeId === obs.id)
          .sort((a, b) => a.id.localeCompare(b.id));

        const useCollapsedGroup = shouldUseCollapsedEvidenceGroup(
          evidenceChildren,
          getCardHeight,
          rowGap
        );

        const pushBetweenObsBlocks = () => {
          if (oi >= obsBlocks.length - 1) return;
          evidenceNodes.push(
            layoutSpacer("evidence", `ev-between-obs:${obs.id}`, rowGap)
          );
          observationNodes.push(
            layoutSpacer("observation", `obs-between-obs:${obs.id}`, rowGap)
          );
          recommendationNodes.push(
            layoutSpacer("recommendation", `rec-between-obs:${obs.id}`, rowGap)
          );
        };

        const pushRecRow = (fromObsNodeId: string, evKey: string) => {
          let rpi = 0;
          for (const orEdge of orEdges) {
            const rec = recById.get(orEdge.toNodeId);
            if (!rec) continue;
            if (rpi > 0) {
              recommendationNodes.push(
                layoutSpacer(
                  "recommendation",
                  `rec-intra-obsrow:${evKey}:${rpi}`,
                  rowGap
                )
              );
            }
            const recCopyId = `recommendation-copy:obs:${evKey}:${orEdge.id}`;
            recommendationNodes.push({
              ...rec,
              id: recCopyId,
              synthetic: true,
              relatedNodeIds: [rec.id]
            });
            connectors.push({
              ...orEdge,
              id: `obs-rec:${evKey}:${orEdge.id}`,
              fromNodeId: fromObsNodeId,
              toNodeId: recCopyId
            });
            rpi++;
          }
        };

        const recStackHeightForRow = (evKey: string) => {
          let recStackH = 0;
          let rIdx = 0;
          for (const orEdge of orEdges) {
            if (!recById.get(orEdge.toNodeId)) continue;
            const recCopyId = `recommendation-copy:obs:${evKey}:${orEdge.id}`;
            recStackH += getCardHeight(recCopyId);
            if (rIdx > 0) recStackH += rowGap;
            rIdx++;
          }
          return recStackH;
        };

        if (incoming.length === 0) {
          observationNodes.push(obs);
          pushRecRow(obs.id, obs.id);
          const obsSegH = getCardHeight(obs.id);
          const recStackH = recStackHeightForRow(obs.id);
          const contentH = Math.max(obsSegH, recStackH, CARD_COLLAPSED_MIN_H);
          evidenceNodes.push(layoutSpacer("evidence", `ev-empty-for-obs:${obs.id}`, contentH));
          const oPad = contentH - obsSegH;
          if (oPad > 0) {
            observationNodes.push(
              layoutSpacer("observation", `obs-rowpad-nolink:${obs.id}`, oPad)
            );
          }
          const rPad = contentH - recStackH;
          if (rPad > 0) {
            recommendationNodes.push(
              layoutSpacer("recommendation", `rec-rowpad-nolink:${obs.id}`, rPad)
            );
          }
          pushBetweenObsBlocks();
          continue;
        }

        if (incoming.length === 1) {
          observationNodes.push(obs);
          const evEdge = sortedIncoming[0];
          const ev = evidenceById.get(evEdge.fromNodeId);
          if (!ev) {
            pushBetweenObsBlocks();
            continue;
          }
          const evDisplay = evidenceDisplaySlice(ev, `obs-single:${obs.id}:${evEdge.id}`);
          evidenceNodes.push(evDisplay);
          connectors.push({
            id: `obs-direct:${evEdge.id}`,
            fromNodeId: evDisplay.id,
            toNodeId: obs.id,
            polarity: evEdge.polarity,
            weight: evEdge.weight,
            source: "evidence-link"
          });
          pushRecRow(obs.id, obs.id);

          const evH = getCardHeight(evDisplay.id);
          let obsSegH = getCardHeight(obs.id);
          const recStackH = recStackHeightForRow(obs.id);
          const contentH = Math.max(evH, obsSegH, recStackH, CARD_COLLAPSED_MIN_H);

          const ePad = contentH - evH;
          if (ePad > 0) {
            evidenceNodes.push(layoutSpacer("evidence", `ev-rowpad:${obs.id}:single`, ePad));
          }
          const oPad = contentH - obsSegH;
          if (oPad > 0) {
            observationNodes.push(layoutSpacer("observation", `obs-rowpad:${obs.id}:single`, oPad));
          }
          const rPad = contentH - recStackH;
          if (rPad > 0) {
            recommendationNodes.push(
              layoutSpacer("recommendation", `rec-rowpad:${obs.id}:single`, rPad)
            );
          }
          pushBetweenObsBlocks();
          continue;
        }

        if (!useCollapsedGroup) {
          const recStackKey = obs.id;
          for (let ei = 0; ei < sortedIncoming.length; ei++) {
            const evEdge = sortedIncoming[ei];
            const ev = evidenceById.get(evEdge.fromNodeId);
            if (!ev) continue;
            const evDisplay = evidenceDisplaySlice(ev, `obsflat:${obs.id}:${evEdge.id}`);
            const recStackH =
              ei === 0 ? recStackHeightForRow(recStackKey) : 0;
            const evH = getCardHeight(evDisplay.id);
            const obsCardH = ei === 0 ? getCardHeight(obs.id) : 0;
            const contentH = Math.max(evH, obsCardH, recStackH, CARD_COLLAPSED_MIN_H);

            evidenceNodes.push(evDisplay);
            if (ei === 0) {
              observationNodes.push(obs);
              const oPad = contentH - getCardHeight(obs.id);
              if (oPad > 0) {
                observationNodes.push(
                  layoutSpacer("observation", `obs-rowpad:${obs.id}:${evEdge.id}:base`, oPad)
                );
              }
            } else {
              observationNodes.push(
                layoutSpacer("observation", `obs-flat-row:${obs.id}:${evEdge.id}`, contentH)
              );
            }
            connectors.push({
              id: `obs-flat:${evEdge.id}`,
              fromNodeId: evDisplay.id,
              toNodeId: obs.id,
              polarity: evEdge.polarity,
              weight: evEdge.weight,
              source: "evidence-link"
            });
            if (ei === 0) {
              pushRecRow(obs.id, recStackKey);
            }

            const ePad = contentH - evH;
            if (ePad > 0) {
              evidenceNodes.push(
                layoutSpacer("evidence", `ev-rowpad:${obs.id}:${evEdge.id}`, ePad)
              );
            }
            const rPad = contentH - recStackH;
            if (rPad > 0) {
              recommendationNodes.push(
                layoutSpacer("recommendation", `rec-rowpad:${obs.id}:${evEdge.id}`, rPad)
              );
            }

            if (ei < sortedIncoming.length - 1) {
              evidenceNodes.push(
                layoutSpacer("evidence", `ev-flat-between:${obs.id}:${ei}`, rowGap)
              );
              observationNodes.push(
                layoutSpacer("observation", `obs-flat-between:${obs.id}:${ei}`, rowGap)
              );
              recommendationNodes.push(
                layoutSpacer("recommendation", `rec-flat-between:${obs.id}:${ei}`, rowGap)
              );
            }
          }
          pushBetweenObsBlocks();
          continue;
        }

        const proves = incoming.filter(i => i.polarity === "PROVES").length;
        const disproves = incoming.filter(i => i.polarity === "DISPROVES").length;
        const neutral = incoming.filter(i => i.polarity === "NEUTRAL").length;
        const score = proves - disproves;
        const nodeId = `evidence-group:${obs.id}`;
        const isExpanded = expandedEvidenceGroups.includes(nodeId);

        observationNodes.push(obs);

        evidenceNodes.push({
          id: nodeId,
          kind: "evidence",
          title: `${incoming.length} evidence`,
          summary:
            proves + disproves > 0
              ? `${proves} proves, ${disproves} disproves`
              : `${neutral} neutral`,
          tags: ["grouped"],
          confidence: null,
          meta: { sourceType: "grouped-evidence" },
          synthetic: true,
          relatedNodeIds: incoming.map(edge => edge.fromNodeId),
          groupObservationId: obs.id,
          evidenceChildren,
          signedScore: { proves, disproves, neutral, score }
        });

        connectors.push({
          id: `group:${obs.id}`,
          fromNodeId: nodeId,
          toNodeId: obs.id,
          polarity: score > 0 ? "PROVES" : score < 0 ? "DISPROVES" : "NEUTRAL",
          weight: Math.max(incoming.length, 1),
          source: "evidence-link"
        });

        const groupStackH = evidenceGroupStackHeight(
          nodeId,
          evidenceChildren,
          expandedEvidenceGroups,
          getCardHeight
        );

        const obsBaseH = getCardHeight(obs.id);
        let obsSegH = obsBaseH;
        if (isExpanded && incoming.length > 1) {
          const spacerHeight = Math.max(0, groupStackH - obsBaseH);
          observationNodes.push(
            layoutSpacer("observation", `obs-spacer:${obs.id}`, spacerHeight)
          );
          obsSegH = obsBaseH + spacerHeight;
        }

        pushRecRow(obs.id, obs.id);

        let recStackH = 0;
        let rIdx = 0;
        for (const orEdge of orEdges) {
          if (!recById.get(orEdge.toNodeId)) continue;
          const recCopyId = `recommendation-copy:obs:${obs.id}:${orEdge.id}`;
          recStackH += getCardHeight(recCopyId);
          if (rIdx > 0) recStackH += rowGap;
          rIdx++;
        }

        const contentH = Math.max(groupStackH, obsSegH, recStackH, CARD_COLLAPSED_MIN_H);

        const gPad = contentH - groupStackH;
        if (gPad > 0) {
          evidenceNodes.push(layoutSpacer("evidence", `ev-rowpad:${obs.id}`, gPad));
        }
        const oPad = contentH - obsSegH;
        if (oPad > 0) {
          observationNodes.push(layoutSpacer("observation", `obs-rowpad:${obs.id}`, oPad));
        }
        const rPad = contentH - recStackH;
        if (rPad > 0) {
          recommendationNodes.push(layoutSpacer("recommendation", `rec-rowpad:${obs.id}`, rPad));
        }

        pushBetweenObsBlocks();
      }

      return {
        evidenceNodes,
        observationNodes,
        recommendationNodes,
        connectors
      };
    }

    // Recommendations column focus: one recommendation card, then stacked (group | obs copy) rows.
    const recNodesFiltered = visibleRecommendations.filter(rec =>
      obsToRec.some(
        edge => edge.toNodeId === rec.id && targetObsSet.has(edge.fromNodeId)
      )
    );

    const evidenceNodes: DisplayNode[] = [];
    const observationNodes: DisplayNode[] = [];
    const recommendationNodes: DisplayNode[] = [];
    const connectors: typeof visibleEdges = [];

    for (let ri = 0; ri < recNodesFiltered.length; ri++) {
      const rec = recNodesFiltered[ri];
      const incomingObs = obsToRec
        .filter(e => e.toNodeId === rec.id)
        .sort((a, b) => a.id.localeCompare(b.id));

      recommendationNodes.push(rec);

      let blockHeight = 0;

      for (let i = 0; i < incomingObs.length; i++) {
        const oe = incomingObs[i];
        const baseObs = obsById.get(oe.fromNodeId);
        if (!baseObs) continue;

        const incEv = (evidenceByObservation.get(baseObs.id) ?? []).filter(e =>
          e.fromNodeId.startsWith("evidence:")
        );
        if (incEv.length === 0) continue;

        const evidenceChildren = incEv
          .map(edge => evidenceById.get(edge.fromNodeId))
          .filter((node): node is ProjectMapNode => Boolean(node))
          .sort((a, b) => compareEvidenceForProjectMap(a, b, observationLinkCountByEvidenceId));
        const sortedIncEv = [...incEv].sort((a, b) => a.id.localeCompare(b.id));
        const obsCopyId = `observation-copy:rec:${rec.id}:${oe.id}`;
        const useCollapsedGroup = shouldUseCollapsedEvidenceGroup(
          evidenceChildren,
          getCardHeight,
          rowGap
        );

        const pushObsAndRecFlat = (
          ev: ProjectMapNode,
          evEdge: (typeof incEv)[number],
          ocid: string
        ): string => {
          const evDisplay = evidenceDisplaySlice(ev, `recflat:${rec.id}:${oe.id}:${evEdge.id}`);
          evidenceNodes.push(evDisplay);
          observationNodes.push({
            ...baseObs,
            id: ocid,
            synthetic: true,
            relatedNodeIds: [baseObs.id]
          });
          connectors.push({
            id: `rec-flat-ev:${rec.id}:${evEdge.id}`,
            fromNodeId: evDisplay.id,
            toNodeId: ocid,
            polarity: evEdge.polarity,
            weight: evEdge.weight,
            source: "evidence-link"
          });
          connectors.push({
            ...oe,
            id: `obs-rec-recflat:${rec.id}:${oe.id}:${evEdge.id}`,
            fromNodeId: ocid,
            toNodeId: rec.id
          });
          return evDisplay.id;
        };

        const rowHeightsFlat = (evLayoutId: string, ocid: string) => {
          const evH = getCardHeight(evLayoutId);
          const obsH = getCardHeight(ocid);
          return Math.max(evH, obsH, CARD_COLLAPSED_MIN_H);
        };

        if (incEv.length === 1) {
          const evEdge = sortedIncEv[0];
          const ev = evidenceById.get(evEdge.fromNodeId);
          if (!ev) continue;
          const evLayoutId = pushObsAndRecFlat(ev, evEdge, obsCopyId);
          const contentH = rowHeightsFlat(evLayoutId, obsCopyId);
          blockHeight += contentH;
        } else if (!useCollapsedGroup) {
          for (let ei = 0; ei < sortedIncEv.length; ei++) {
            const evEdge = sortedIncEv[ei];
            const ev = evidenceById.get(evEdge.fromNodeId);
            if (!ev) continue;
            const ocidFlat = `observation-copy:rec:${rec.id}:${oe.id}:ev:${evEdge.id}`;
            const evLayoutId = pushObsAndRecFlat(ev, evEdge, ocidFlat);
            const contentH = rowHeightsFlat(evLayoutId, ocidFlat);
            const ePad = contentH - getCardHeight(evLayoutId);
            if (ePad > 0) {
              evidenceNodes.push(
                layoutSpacer("evidence", `ev-rowpad-recflat:${rec.id}:${oe.id}:${ei}`, ePad)
              );
            }
            const oPad = contentH - getCardHeight(ocidFlat);
            if (oPad > 0) {
              observationNodes.push(
                layoutSpacer("observation", `obs-rowpad-recflat:${rec.id}:${oe.id}:${ei}`, oPad)
              );
            }
            blockHeight += contentH;
            if (ei < sortedIncEv.length - 1) {
              blockHeight += rowGap;
              evidenceNodes.push(
                layoutSpacer("evidence", `ev-intra-recflat:${rec.id}:${oe.id}:${ei}`, rowGap)
              );
              observationNodes.push(
                layoutSpacer("observation", `obs-intra-recflat:${rec.id}:${oe.id}:${ei}`, rowGap)
              );
            }
          }
        } else {
          const proves = incEv.filter(x => x.polarity === "PROVES").length;
          const disproves = incEv.filter(x => x.polarity === "DISPROVES").length;
          const neutral = incEv.filter(x => x.polarity === "NEUTRAL").length;
          const score = proves - disproves;
          const groupId = `evidence-group:rec:${rec.id}:${baseObs.id}`;
          const isExpanded = expandedEvidenceGroups.includes(groupId);

          evidenceNodes.push({
            id: groupId,
            kind: "evidence",
            title: `${incEv.length} evidence`,
            summary:
              proves + disproves > 0
                ? `${proves} proves, ${disproves} disproves`
                : `${neutral} neutral`,
            tags: ["grouped"],
            confidence: null,
            meta: { sourceType: "grouped-evidence" },
            synthetic: true,
            relatedNodeIds: incEv.map(edge => edge.fromNodeId),
            groupObservationId: baseObs.id,
            evidenceChildren,
            signedScore: { proves, disproves, neutral, score }
          });

          observationNodes.push({
            ...baseObs,
            id: obsCopyId,
            synthetic: true,
            relatedNodeIds: [baseObs.id]
          });

          connectors.push({
            id: `group-rec:${rec.id}:${oe.id}`,
            fromNodeId: groupId,
            toNodeId: obsCopyId,
            polarity: score > 0 ? "PROVES" : score < 0 ? "DISPROVES" : "NEUTRAL",
            weight: Math.max(incEv.length, 1),
            source: "evidence-link"
          });
          connectors.push({
            ...oe,
            id: `obs-rec-recfocus:${rec.id}:${oe.id}`,
            fromNodeId: obsCopyId,
            toNodeId: rec.id
          });

          const groupStackH = evidenceGroupStackHeight(
            groupId,
            evidenceChildren,
            expandedEvidenceGroups,
            getCardHeight
          );
          const obsH = getCardHeight(obsCopyId);
          let obsSegH = obsH;
          if (isExpanded && incEv.length > 1) {
            const spacerHeight = Math.max(0, groupStackH - obsH);
            observationNodes.push(
              layoutSpacer("observation", `obs-spacer-rec:${rec.id}:${baseObs.id}`, spacerHeight)
            );
            obsSegH = obsH + spacerHeight;
          }

          const contentH = Math.max(groupStackH, obsSegH, CARD_COLLAPSED_MIN_H);

          const gPad = contentH - groupStackH;
          if (gPad > 0) {
            evidenceNodes.push(
              layoutSpacer("evidence", `ev-rowpad-rec:${rec.id}:${oe.id}`, gPad)
            );
          }
          const oPad = contentH - obsSegH;
          if (oPad > 0) {
            observationNodes.push(
              layoutSpacer("observation", `obs-rowpad-rec:${rec.id}:${oe.id}`, oPad)
            );
          }

          blockHeight += contentH;
        }

        if (i < incomingObs.length - 1) {
          blockHeight += rowGap;
          evidenceNodes.push(
            layoutSpacer("evidence", `ev-between-rec:${rec.id}:${i}`, rowGap)
          );
          observationNodes.push(
            layoutSpacer("observation", `obs-between-rec:${rec.id}:${i}`, rowGap)
          );
        }
      }

      const recH = getCardHeight(rec.id);
      const totalBlockH = Math.max(blockHeight, recH);
      const recPad = Math.max(0, totalBlockH - recH);
      if (recPad > 0) {
        recommendationNodes.push(
          layoutSpacer("recommendation", `rec-blockpad:${rec.id}`, recPad)
        );
      }
      const sidePad = Math.max(0, totalBlockH - blockHeight);
      if (sidePad > 0) {
        evidenceNodes.push(layoutSpacer("evidence", `ev-blockpad:${rec.id}`, sidePad));
        observationNodes.push(layoutSpacer("observation", `obs-blockpad:${rec.id}`, sidePad));
      }

      if (ri < recNodesFiltered.length - 1) {
        evidenceNodes.push(layoutSpacer("evidence", `ev-after-rec:${rec.id}`, rowGap));
        observationNodes.push(layoutSpacer("observation", `obs-after-rec:${rec.id}`, rowGap));
        recommendationNodes.push(layoutSpacer("recommendation", `rec-after-rec:${rec.id}`, rowGap));
      }
    }

    return {
      evidenceNodes,
      observationNodes,
      recommendationNodes,
      connectors
    };
  }, [
    columnFocus,
    evidenceById,
    expandedEvidenceGroups,
    getCardHeight,
    observationLinkCountByEvidenceId,
    visibleEvidence,
    visibleEdges,
    visibleObservations,
    visibleRecommendations
  ]);

  const displayById = useMemo(() => {
    const pairs: Array<[string, DisplayNode]> = [
      ...focusGraph.evidenceNodes,
      ...focusGraph.observationNodes,
      ...focusGraph.recommendationNodes
    ].map(node => [node.id, node]);
    return new Map<string, DisplayNode>(pairs);
  }, [focusGraph]);

  const projectBasePath = `/spaces/${spaceId}/projects/${projectId}`;

  const panelEdgeEndpointSet = useCallback((node: DisplayNode) => {
    const s = new Set<string>([node.id]);
    if (node.relatedNodeIds) {
      for (const r of node.relatedNodeIds) s.add(r);
    }
    const cc = canonicalAnalysisChunkNodeId(node);
    if (cc) s.add(cc);
    const ch = canonicalHighlightNodeId(node);
    if (ch) s.add(ch);
    return s;
  }, []);

  const resolvePanelNode = useCallback(
    (nodeId: string): DisplayNode | null => {
      const direct = displayById.get(nodeId);
      if (direct) return direct;
      if (nodeId.startsWith("observation:")) {
        const n = data.observations.find(o => o.id === nodeId);
        return n ? { ...n } : null;
      }
      if (nodeId.startsWith("recommendation:")) {
        const n = data.recommendations.find(r => r.id === nodeId);
        return n ? { ...n } : null;
      }
      if (nodeId.startsWith("evidence:")) {
        const n = data.evidence.find(e => e.id === nodeId);
        return n ? { ...n } : null;
      }
      return null;
    },
    [displayById, data.evidence, data.observations, data.recommendations]
  );

  const selected =
    selectedNodeId != null
      ? displayById.get(selectedNodeId) ?? resolvePanelNode(selectedNodeId)
      : null;

  const panelLinkEvidenceTargets = selected
    ? evidenceLinkTargetsForObservationUI(selected as DisplayNode)
    : [];

  const selectedIncoming = useMemo(() => {
    if (!selected) return [];
    const endpoints = panelEdgeEndpointSet(selected as DisplayNode);
    const out: DisplayNode[] = [];
    const seen = new Set<string>();
    for (const edge of focusGraph.connectors) {
      if (!endpoints.has(edge.toNodeId)) continue;
      const n = resolvePanelNode(edge.fromNodeId);
      if (!n || seen.has(n.id)) continue;
      seen.add(n.id);
      out.push(n);
    }
    return out;
  }, [selected, focusGraph.connectors, panelEdgeEndpointSet, resolvePanelNode]);

  const panelChunkCanon =
    panelLinkEvidenceTargets.find(t => t.entityType === "analysis-chunk")?.graphFromNodeId ?? null;
  const panelHighlightCanon = selected
    ? canonicalHighlightNodeId(selected as DisplayNode)
    : null;
  const panelEntityRef = selected
    ? entityRefForDisplayNode(selected as DisplayNode)
    : null;

  const canLinkFromSelectedEvidence = panelLinkEvidenceTargets.length > 0;

  const linkedObservationIdsForSelectedEvidence = useMemo(() => {
    const targets = selected
      ? evidenceLinkTargetsForObservationUI(selected as DisplayNode)
      : [];
    if (targets.length === 0) return new Set<string>();
    const fromSet = new Set(targets.map(t => t.graphFromNodeId));
    const linked = new Set<string>();
    for (const e of data.edges) {
      if (fromSet.has(e.fromNodeId) && e.toNodeId.startsWith("observation:")) {
        linked.add(e.toNodeId);
      }
    }
    return linked;
  }, [selected, data.edges]);

  /** For an observation-kind selection: rec NodeIds that are currently linked downstream. */
  const linkedRecommendationIdsForSelectedObservation = useMemo(() => {
    if (!selected || selected.kind !== "observation") return new Set<string>();
    const linked = new Set<string>();
    for (const e of data.edges) {
      if (
        e.fromNodeId === selected.id &&
        e.toNodeId.startsWith("recommendation:")
      ) {
        linked.add(e.toNodeId);
      }
    }
    return linked;
  }, [selected, data.edges]);

  /** For a recommendation-kind selection: observation NodeIds currently feeding into it. */
  const linkedObservationIdsForSelectedRecommendation = useMemo(() => {
    if (!selected || selected.kind !== "recommendation") return new Set<string>();
    const linked = new Set<string>();
    for (const e of data.edges) {
      if (
        e.toNodeId === selected.id &&
        e.fromNodeId.startsWith("observation:")
      ) {
        linked.add(e.fromNodeId);
      }
    }
    return linked;
  }, [selected, data.edges]);

  const selectedIsLeafEvidence = selected != null && isLeafEvidenceProjectNode(selected);
  const selectedEvidenceTargetOptions = canLinkFromSelectedEvidence
    ? data.observations
    : [];

  const selectedObservationTargetOptions =
    selected?.kind === "observation" ? data.recommendations : [];

  const selectedRecommendationSourceOptions =
    selected?.kind === "recommendation" ? data.observations : [];

  async function refreshMapDataInPlace() {
    try {
      const mapRes = await fetch(`/api/v1/projects/${projectId}/project-map/data`);
      if (mapRes.ok) {
        const fresh = (await mapRes.json()) as ProjectMapData;
        setData(fresh);
      }
    } catch {
      // optimistic state remains
    }
  }

  async function postSingleLink(body: {
    fromEntityType: string;
    fromEntityId: string;
    toEntityType: string;
    toEntityId: string;
    polarity: LinkPolarity;
  }): Promise<void> {
    const res = await fetch(`/api/v1/projects/${projectId}/project-map/links`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body)
    });
    if (!res.ok) {
      const j = (await res.json().catch(() => null)) as { error?: string } | null;
      throw new Error(j?.error ?? "Failed to create link");
    }
  }

  async function deleteSingleLink(body: {
    fromEntityType: string;
    fromEntityId: string;
    toEntityType: string;
    toEntityId: string;
  }): Promise<void> {
    const res = await fetch(`/api/v1/projects/${projectId}/project-map/links`, {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body)
    });
    if (!res.ok) {
      const j = (await res.json().catch(() => null)) as { error?: string } | null;
      throw new Error(j?.error ?? "Failed to delete link");
    }
  }

  async function toggleEvidenceObservationLink(observationNodeId: string) {
    if (!selected || !canLinkFromSelectedEvidence) return;
    const linkTargets = evidenceLinkTargetsForObservationUI(selected as DisplayNode);
    if (linkTargets.length === 0) return;
    const observationId = parseNodeEntityId(observationNodeId);
    const currentlyLinked =
      linkedObservationIdsForSelectedEvidence.has(observationNodeId);
    const toggleKey = `evidence-obs:${observationNodeId}`;

    setError(null);
    setTogglingLinkIds(prev => {
      const next = new Set(prev);
      next.add(toggleKey);
      return next;
    });
    try {
      for (const tgt of linkTargets) {
        if (currentlyLinked) {
          await deleteSingleLink({
            fromEntityType: tgt.entityType,
            fromEntityId: tgt.entityId,
            toEntityType: "observation",
            toEntityId: observationId
          });
        } else {
          await postSingleLink({
            fromEntityType: tgt.entityType,
            fromEntityId: tgt.entityId,
            toEntityType: "observation",
            toEntityId: observationId,
            polarity: panelLinkPolarity
          });
        }
      }
      await refreshMapDataInPlace();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unexpected error");
    } finally {
      setTogglingLinkIds(prev => {
        const next = new Set(prev);
        next.delete(toggleKey);
        return next;
      });
    }
  }

  function resolveLinkDirection(
    fromNode: DisplayNode,
    toNode: DisplayNode
  ): { from: EntityRef; to: EntityRef } | null {
    const from = entityRefForDisplayNode(fromNode);
    const to = entityRefForDisplayNode(toNode);
    if (!from || !to) return null;
    const dirAllowed =
      (from.entityType === "analysis-chunk" && to.entityType === "observation") ||
      (from.entityType === "highlight" && to.entityType === "observation") ||
      (from.entityType === "manual-evidence" && to.entityType === "observation") ||
      (from.entityType === "survey-aggregate" && to.entityType === "observation") ||
      (from.entityType === "survey-response" && to.entityType === "observation") ||
      (from.entityType === "observation" && to.entityType === "recommendation");
    if (!dirAllowed) return null;
    return { from, to };
  }

  async function onUnlinkPair(fromNode: DisplayNode, toNode: DisplayNode) {
    const resolved = resolveLinkDirection(fromNode, toNode);
    if (!resolved) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch(
        `/api/v1/projects/${projectId}/project-map/links`,
        {
          method: "DELETE",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            fromEntityType: resolved.from.entityType,
            fromEntityId: resolved.from.entityId,
            toEntityType: resolved.to.entityType,
            toEntityId: resolved.to.entityId
          })
        }
      );
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error ?? "Failed to delete link");
      }

      const mapRes = await fetch(`/api/v1/projects/${projectId}/project-map/data`);
      if (mapRes.ok) {
        const fresh = (await mapRes.json()) as ProjectMapData;
        setData(fresh);
      } else {
        setData(prev => ({
          ...prev,
          edges: prev.edges.filter(edge => {
            if (
              resolved.from.entityType === "analysis-chunk" &&
              resolved.to.entityType === "observation"
            ) {
              return !(
                edge.fromNodeId === `evidence:analysis-chunk:${resolved.from.entityId}` &&
                edge.toNodeId === `observation:${resolved.to.entityId}`
              );
            }
            if (
              resolved.from.entityType === "highlight" &&
              resolved.to.entityType === "observation"
            ) {
              return !(
                edge.fromNodeId === `evidence:highlight:${resolved.from.entityId}` &&
                edge.toNodeId === `observation:${resolved.to.entityId}`
              );
            }
            if (
              resolved.from.entityType === "manual-evidence" &&
              resolved.to.entityType === "observation"
            ) {
              return !(
                edge.fromNodeId === `evidence:manual-evidence:${resolved.from.entityId}` &&
                edge.toNodeId === `observation:${resolved.to.entityId}`
              );
            }
            if (
              resolved.from.entityType === "survey-aggregate" &&
              resolved.to.entityType === "observation"
            ) {
              return !(
                edge.fromNodeId === `evidence:survey-aggregate:${resolved.from.entityId}` &&
                edge.toNodeId === `observation:${resolved.to.entityId}`
              );
            }
            if (
              resolved.from.entityType === "survey-response" &&
              resolved.to.entityType === "observation"
            ) {
              return !(
                edge.fromNodeId === `evidence:survey-response:${resolved.from.entityId}` &&
                edge.toNodeId === `observation:${resolved.to.entityId}`
              );
            }
            if (
              resolved.from.entityType === "observation" &&
              resolved.to.entityType === "recommendation"
            ) {
              return !(
                edge.fromNodeId === `observation:${resolved.from.entityId}` &&
                edge.toNodeId === `recommendation:${resolved.to.entityId}`
              );
            }
            return true;
          })
        }));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unexpected error");
    } finally {
      setSubmitting(false);
    }
  }

  async function toggleObservationRecommendationLink(recommendationNodeId: string) {
    if (!selected || selected.kind !== "observation") return;
    const obsRef = entityRefForDisplayNode(selected as DisplayNode);
    if (!obsRef || obsRef.entityType !== "observation") return;
    const recommendationId = parseNodeEntityId(recommendationNodeId);
    const currentlyLinked =
      linkedRecommendationIdsForSelectedObservation.has(recommendationNodeId);
    const toggleKey = `obs-rec:${recommendationNodeId}`;

    setError(null);
    setTogglingLinkIds(prev => {
      const next = new Set(prev);
      next.add(toggleKey);
      return next;
    });
    try {
      if (currentlyLinked) {
        await deleteSingleLink({
          fromEntityType: "observation",
          fromEntityId: obsRef.entityId,
          toEntityType: "recommendation",
          toEntityId: recommendationId
        });
      } else {
        await postSingleLink({
          fromEntityType: "observation",
          fromEntityId: obsRef.entityId,
          toEntityType: "recommendation",
          toEntityId: recommendationId,
          polarity: observationLinkPolarity
        });
      }
      await refreshMapDataInPlace();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unexpected error");
    } finally {
      setTogglingLinkIds(prev => {
        const next = new Set(prev);
        next.delete(toggleKey);
        return next;
      });
    }
  }

  async function toggleRecommendationObservationLink(observationNodeId: string) {
    if (!selected || selected.kind !== "recommendation") return;
    const recRef = entityRefForDisplayNode(selected as DisplayNode);
    if (!recRef || recRef.entityType !== "recommendation") return;
    const observationId = parseNodeEntityId(observationNodeId);
    const currentlyLinked =
      linkedObservationIdsForSelectedRecommendation.has(observationNodeId);
    const toggleKey = `rec-obs:${observationNodeId}`;

    setError(null);
    setTogglingLinkIds(prev => {
      const next = new Set(prev);
      next.add(toggleKey);
      return next;
    });
    try {
      if (currentlyLinked) {
        await deleteSingleLink({
          fromEntityType: "observation",
          fromEntityId: observationId,
          toEntityType: "recommendation",
          toEntityId: recRef.entityId
        });
      } else {
        await postSingleLink({
          fromEntityType: "observation",
          fromEntityId: observationId,
          toEntityType: "recommendation",
          toEntityId: recRef.entityId,
          polarity: recommendationLinkPolarity
        });
      }
      await refreshMapDataInPlace();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unexpected error");
    } finally {
      setTogglingLinkIds(prev => {
        const next = new Set(prev);
        next.delete(toggleKey);
        return next;
      });
    }
  }

  /** Resolve the DELETE endpoint for the currently-selected leaf evidence card. */
  const evidenceDeleteEndpoint = useMemo(() => {
    if (!selected || !selectedIsLeafEvidence) return null;
    const sourceType = String(selected.meta?.sourceType ?? "");
    const id = parseNodeEntityId(selected.id);
    if (!id) return null;
    if (sourceType === "analysis-chunk") {
      return `/api/v1/projects/${projectId}/chunks/${id}`;
    }
    if (sourceType === "highlight") {
      return `/api/v1/projects/${projectId}/highlights/${id}`;
    }
    if (sourceType === "manual-evidence") {
      return `/api/v1/projects/${projectId}/manual-evidence/${id}`;
    }
    // Survey-aggregate / survey-response live under their parent SurveyInstance and
    // are not deletable from this panel; manage them in Surveys.
    return null;
  }, [selected, selectedIsLeafEvidence, projectId]);

  async function onDeleteSelectedEvidence() {
    if (!selected || !evidenceDeleteEndpoint) return;
    if (
      typeof window !== "undefined" &&
      !window.confirm(
        "Delete this evidence and remove all of its links? This cannot be undone."
      )
    ) {
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch(evidenceDeleteEndpoint, { method: "DELETE" });
      if (!res.ok) {
        const j = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(j?.error ?? "Failed to delete evidence");
      }
      setSelectedNodeId(null);
      await refreshMapDataInPlace();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unexpected error");
    } finally {
      setSubmitting(false);
    }
  }

  const containerId = "project-map-canvas-root";

  return (
    <div className="space-y-4">
      <ProjectMapFilterBar
        scoreBounds={scoreBounds}
        scoreFilter={scoreFilter}
        onScoreFilterChange={setScoreFilter}
        showUnlinkedEvidence={showUnlinkedEvidence}
        onShowUnlinkedEvidenceChange={setShowUnlinkedEvidence}
        selectedThemes={selectedThemes}
        onSelectedThemesChange={setSelectedThemes}
        availableThemes={data.availableCodebookTags}
      />

      <div id={containerId} className="relative">
        <ProjectMapCanvas
          containerId={containerId}
          connectors={focusGraph.connectors.map(e => ({
            id: e.id,
            fromNodeId: e.fromNodeId,
            toNodeId: e.toNodeId,
            polarity: e.polarity
          }))}
        />
        <section className="relative z-10 grid items-start gap-5 md:grid-cols-3 md:gap-6">
          <Column
            title="Evidence"
            titleInfo={
              <ProjectMapColumnInfoTip label="What Evidence means on the map">
                Raw source material such as quotes, transcript snippets, feedback, and survey responses.
                Evidence shows what participants said or did; it does not interpret.
              </ProjectMapColumnInfoTip>
            }
            nodes={focusGraph.evidenceNodes}
            selectedNodeId={selectedNodeId}
            onSelect={setSelectedNodeId}
            focusKey="evidence"
            focused={columnFocus === "evidence"}
            onFocusSelect={() => setColumnFocus("evidence")}
            measureNodeRef={registerMeasuredNode}
            getCardHeight={getCardHeight}
            gapClass="space-y-0"
            cardMinHeightPx={CARD_COLLAPSED_MIN_H}
            expandedNodeIds={expandedEvidenceGroups}
            onToggleExpand={nodeId =>
              setExpandedEvidenceGroups(prev =>
                prev.includes(nodeId)
                  ? prev.filter(id => id !== nodeId)
                  : [...prev, nodeId]
              )
            }
            headerAction={
              <AddEvidenceMapButton
                spaceId={spaceId}
                projectId={projectId}
                className={columnAddButtonClass}
                label="+ Add"
                onDataUpdated={refreshMap}
              />
            }
            emptyLabel={
              !showUnlinkedEvidence
                ? 'No evidence is linked to an observation yet. Open Filters and turn off "Hide unlinked evidence" to browse unlinked items, or add a link with the button above.'
                : "No evidence in this project yet. Add an interview quote or feedback session above, promote answers from surveys, or create chunks and highlights from interviews."
            }
          />
          <Column
            title="Observations"
            titleInfo={
              <ProjectMapColumnInfoTip label="What Observations means on the map">
                Evidence-backed interpretations of user behavior, friction, needs, expectations, or mental models.
                Observations explain what is happening and why it matters; they do not prescribe a fix.
              </ProjectMapColumnInfoTip>
            }
            nodes={focusGraph.observationNodes}
            selectedNodeId={selectedNodeId}
            onSelect={setSelectedNodeId}
            focusKey="observations"
            focused={columnFocus === "observations"}
            onFocusSelect={() => setColumnFocus("observations")}
            measureNodeRef={registerMeasuredNode}
            getCardHeight={getCardHeight}
            gapClass="space-y-0"
            cardMinHeightPx={CARD_COLLAPSED_MIN_H}
            headerAction={
              <AddObservationMapButton
                projectId={projectId}
                className={columnAddButtonClass}
                label="+ Add"
                onDataUpdated={refreshMap}
              />
            }
          />
          <Column
            title="Recommendations"
            titleInfo={
              <ProjectMapColumnInfoTip label="What Recommendations means on the map">
                Actions the team could take in response to observations. Recommendations say what should change,
                where, and toward what goal, while staying linked to supporting observations.
              </ProjectMapColumnInfoTip>
            }
            nodes={focusGraph.recommendationNodes}
            selectedNodeId={selectedNodeId}
            onSelect={setSelectedNodeId}
            focusKey="recommendations"
            focused={columnFocus === "recommendations"}
            onFocusSelect={() => setColumnFocus("recommendations")}
            measureNodeRef={registerMeasuredNode}
            getCardHeight={getCardHeight}
            gapClass="space-y-0"
            cardMinHeightPx={CARD_COLLAPSED_MIN_H}
            headerAction={
              <AddRecommendationMapButton
                projectId={projectId}
                className={columnAddButtonClass}
                label="+ Add"
                onDataUpdated={refreshMap}
              />
            }
          />
        </section>
      </div>

      {selected && (
        <div className="fixed inset-0 z-40 flex">
          <button
            type="button"
            onClick={() => setSelectedNodeId(null)}
            className="h-full flex-1 bg-background/60"
            aria-label="Close details panel"
          />
          <aside className="flex h-full max-h-dvh w-full max-w-3xl shrink-0 flex-col overscroll-contain border-l border-border/40 bg-background/95 text-xs text-foreground">
            <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-4 [scrollbar-gutter:stable]">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  {selectedIsLeafEvidence ? (
                    <>
                      <h3 className="break-words text-sm font-semibold text-foreground">
                        {String(selected.meta.sourceLabel ?? "Evidence")}
                      </h3>
                      {selected.summary && (
                        <p className="mt-2 whitespace-pre-wrap break-words text-foreground/90 leading-relaxed">
                          {selected.summary}
                        </p>
                      )}
                      <EvidenceMapMetaDetails meta={selected.meta} projectBasePath={projectBasePath} />
                    </>
                  ) : (
                    <>
                      <h3 className="break-words text-sm font-semibold text-foreground">
                        {selected.title}
                      </h3>
                      {selected.summary && (
                        <p className="mt-1 whitespace-pre-wrap break-words text-foreground/90 leading-relaxed">
                          {selected.summary}
                        </p>
                      )}
                    </>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedNodeId(null)}
                  className="shrink-0 rounded border border-border/50 px-2 py-0.5 text-foreground/90 hover:bg-muted"
                >
                  x
                </button>
              </div>

              <div className="flex flex-wrap gap-2">
                {panelChunkCanon ? (
                  <SourceLink
                    spaceId={spaceId}
                    projectId={projectId}
                    sourceRef={{
                      kind: "chunk",
                      id: parseNodeEntityId(panelChunkCanon),
                      label: "Open chunk"
                    }}
                  >
                    Open chunk
                  </SourceLink>
                ) : null}
                {panelHighlightCanon && selected.meta.interviewId ? (
                  <SourceLink
                    spaceId={spaceId}
                    projectId={projectId}
                    sourceRef={{
                      kind: "highlight",
                      id: parseNodeEntityId(panelHighlightCanon),
                      interviewId: String(selected.meta.interviewId),
                      label: "Open interview"
                    }}
                  >
                    Open interview
                  </SourceLink>
                ) : null}
                {selected.kind === "observation" && panelEntityRef?.entityType === "observation" ? (
                  <SourceLink
                    spaceId={spaceId}
                    projectId={projectId}
                    sourceRef={{
                      kind: "observation",
                      id: panelEntityRef.entityId,
                      label: "Observation details"
                    }}
                  >
                    Observation details
                  </SourceLink>
                ) : null}
                {selected.kind === "recommendation" && panelEntityRef?.entityType === "recommendation" ? (
                  <SourceLink
                    spaceId={spaceId}
                    projectId={projectId}
                    sourceRef={{
                      kind: "recommendation",
                      id: panelEntityRef.entityId,
                      label: "Recommendation details"
                    }}
                  >
                    Recommendation details
                  </SourceLink>
                ) : null}
              </div>

              {selected.kind === "observation" && (
                <section>
                  <h4 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Codebook tags
                  </h4>
                  {selected.tags.length === 0 ? (
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      None yet. Link coded analysis chunks to this observation to add tags.
                    </p>
                  ) : (
                    <div className="mt-1 flex flex-wrap gap-1">
                      {selected.tags.map(tag => (
                        <span
                          key={tag}
                          className="rounded border border-border/50 px-1.5 py-0.5 text-[10px] text-foreground/90"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {!selectedIsLeafEvidence && (
                <div className="flex flex-wrap gap-2">
                  <span className={`rounded border px-2 py-0.5 ${badgeTone(selected.signedScore.score)}`}>
                    NET {scoreLabel(selected.signedScore.score)}
                  </span>
                  <span className="rounded border border-emerald-700/60 px-2 py-0.5 text-tertiary">
                    PROVES +{selected.signedScore.proves}
                  </span>
                  <span className="rounded border border-rose-700/60 px-2 py-0.5 text-rose-200">
                    DISPROVES -{selected.signedScore.disproves}
                  </span>
                </div>
              )}

              {canLinkFromSelectedEvidence && (
                <section className="flex min-h-0 flex-1 flex-col gap-2">
                  <h4 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Link to observations
                  </h4>
                  <p className="text-[11px] text-muted-foreground">
                    Tick to connect this evidence to an observation. Untick to remove the link.
                  </p>
                  <div className="flex min-h-32 flex-1 flex-col space-y-1 overflow-y-auto rounded border border-border/40 bg-card/40 p-2">
                    {selectedEvidenceTargetOptions.length === 0 && (
                      <p className="text-muted-foreground">No observations available.</p>
                    )}
                    {selectedEvidenceTargetOptions.map(obs => {
                      const isLinked = linkedObservationIdsForSelectedEvidence.has(obs.id);
                      const isPending = togglingLinkIds.has(`evidence-obs:${obs.id}`);
                      return (
                        <label
                          key={obs.id}
                          className="flex items-start gap-2 rounded px-1 py-0.5 hover:bg-muted/70"
                        >
                          <input
                            type="checkbox"
                            checked={isLinked}
                            disabled={isPending || submitting}
                            onChange={() => void toggleEvidenceObservationLink(obs.id)}
                            className="mt-0.5 h-3 w-3 accent-sky-400"
                          />
                          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                            <span className="line-clamp-2 text-[11px] text-foreground">
                              {obs.title}
                            </span>
                            {isPending ? (
                              <span className="text-[10px] text-muted-foreground">Saving…</span>
                            ) : null}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] uppercase tracking-wide text-muted-foreground">
                      New link polarity
                    </span>
                    <select
                      value={panelLinkPolarity}
                      onChange={e => setPanelLinkPolarity(e.target.value as LinkPolarity)}
                      className="rounded border border-border/50 bg-background px-2 py-1 text-xs"
                    >
                      <option value="PROVES">PROVES</option>
                      <option value="DISPROVES">DISPROVES</option>
                      <option value="NEUTRAL">NEUTRAL</option>
                    </select>
                  </div>
                </section>
              )}

              {selected?.kind === "observation" && (
                <section className="flex min-h-0 flex-1 flex-col gap-2">
                  <h4 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Link to recommendations
                  </h4>
                  <p className="text-[11px] text-muted-foreground">
                    Tick to connect this observation to a recommendation. Untick to remove the link.
                  </p>
                  <div className="flex min-h-32 flex-1 flex-col space-y-1 overflow-y-auto rounded border border-border/40 bg-card/40 p-2">
                    {selectedObservationTargetOptions.length === 0 && (
                      <p className="text-muted-foreground">No recommendations available.</p>
                    )}
                    {selectedObservationTargetOptions.map(rec => {
                      const isLinked =
                        linkedRecommendationIdsForSelectedObservation.has(rec.id);
                      const isPending = togglingLinkIds.has(`obs-rec:${rec.id}`);
                      return (
                        <label
                          key={rec.id}
                          className="flex items-start gap-2 rounded px-1 py-0.5 hover:bg-muted/70"
                        >
                          <input
                            type="checkbox"
                            checked={isLinked}
                            disabled={isPending || submitting}
                            onChange={() =>
                              void toggleObservationRecommendationLink(rec.id)
                            }
                            className="mt-0.5 h-3 w-3 accent-violet-400"
                          />
                          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                            <span className="line-clamp-2 text-[11px] text-foreground">
                              {rec.title}
                            </span>
                            {isPending ? (
                              <span className="text-[10px] text-muted-foreground">Saving…</span>
                            ) : null}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] uppercase tracking-wide text-muted-foreground">
                      New link polarity
                    </span>
                    <select
                      value={observationLinkPolarity}
                      onChange={e =>
                        setObservationLinkPolarity(e.target.value as LinkPolarity)
                      }
                      className="rounded border border-border/50 bg-background px-2 py-1 text-xs"
                    >
                      <option value="PROVES">PROVES</option>
                      <option value="DISPROVES">DISPROVES</option>
                      <option value="NEUTRAL">NEUTRAL</option>
                    </select>
                  </div>
                </section>
              )}

              {selected?.kind === "recommendation" && (
                <section className="flex min-h-0 flex-1 flex-col gap-2">
                  <h4 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Link from observations
                  </h4>
                  <p className="text-[11px] text-muted-foreground">
                    Tick to connect an observation to this recommendation. Untick to remove the link.
                  </p>
                  <div className="flex min-h-32 flex-1 flex-col space-y-1 overflow-y-auto rounded border border-border/40 bg-card/40 p-2">
                    {selectedRecommendationSourceOptions.length === 0 && (
                      <p className="text-muted-foreground">No observations available.</p>
                    )}
                    {selectedRecommendationSourceOptions.map(obs => {
                      const isLinked =
                        linkedObservationIdsForSelectedRecommendation.has(obs.id);
                      const isPending = togglingLinkIds.has(`rec-obs:${obs.id}`);
                      return (
                        <label
                          key={obs.id}
                          className="flex items-start gap-2 rounded px-1 py-0.5 hover:bg-muted/70"
                        >
                          <input
                            type="checkbox"
                            checked={isLinked}
                            disabled={isPending || submitting}
                            onChange={() =>
                              void toggleRecommendationObservationLink(obs.id)
                            }
                            className="mt-0.5 h-3 w-3 accent-emerald-400"
                          />
                          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                            <span className="line-clamp-2 text-[11px] text-foreground">
                              {obs.title}
                            </span>
                            {isPending ? (
                              <span className="text-[10px] text-muted-foreground">Saving…</span>
                            ) : null}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] uppercase tracking-wide text-muted-foreground">
                      New link polarity
                    </span>
                    <select
                      value={recommendationLinkPolarity}
                      onChange={e =>
                        setRecommendationLinkPolarity(e.target.value as LinkPolarity)
                      }
                      className="rounded border border-border/50 bg-background px-2 py-1 text-xs"
                    >
                      <option value="PROVES">PROVES</option>
                      <option value="DISPROVES">DISPROVES</option>
                      <option value="NEUTRAL">NEUTRAL</option>
                    </select>
                  </div>
                </section>
              )}

              {selected?.kind === "observation" && (
                <section className="space-y-2">
                  <h4 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Linked from
                  </h4>
                  <div className="space-y-1 rounded border border-border/40 bg-card/40 p-2">
                    {selectedIncoming.length === 0 && (
                      <p className="text-muted-foreground">No incoming links.</p>
                    )}
                    {selectedIncoming.map(item => {
                      const canUnlink = resolveLinkDirection(item, selected) != null;
                      return (
                        <div
                          key={item.id}
                          className="flex items-center justify-between gap-2"
                        >
                          <button
                            type="button"
                            onClick={() => setSelectedNodeId(item.id)}
                            className="flex-1 truncate text-left text-sky-300 hover:underline"
                          >
                            {item.title}
                          </button>
                          {canUnlink && (
                            <button
                              type="button"
                              onClick={() => onUnlinkPair(item, selected)}
                              className="shrink-0 rounded border border-border/55 px-1.5 py-0.5 text-[10px] text-foreground hover:bg-muted"
                            >
                              Unlink
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}
            </div>

            <div className="flex shrink-0 items-center justify-between gap-3 border-t border-border/40 bg-background/95 px-4 py-3">
              <div className="flex min-w-0 flex-1 items-center gap-3">
                {evidenceDeleteEndpoint ? (
                  <button
                    type="button"
                    onClick={() => void onDeleteSelectedEvidence()}
                    disabled={submitting}
                    className="rounded border border-rose-500/55 bg-rose-500/10 px-3 py-1.5 text-[11px] font-medium text-rose-300 hover:bg-rose-500/20 disabled:opacity-60"
                  >
                    {submitting ? "Deleting…" : "Delete evidence"}
                  </button>
                ) : null}
                {error && (
                  <p className="truncate text-[11px] text-rose-300" title={error}>
                    {error}
                  </p>
                )}
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}

function ProjectMapColumnInfoTip({
  label,
  children
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        type="button"
        aria-label={label}
        onClick={e => {
          e.preventDefault();
          e.stopPropagation();
        }}
        className="inline-flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-muted/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
      >
        <Info className="size-3.5" aria-hidden />
      </TooltipTrigger>
      <TooltipContent className="max-w-xs text-xs leading-snug" side="bottom">
        {children}
      </TooltipContent>
    </Tooltip>
  );
}

function Column({
  title,
  nodes,
  selectedNodeId,
  onSelect,
  focusKey,
  focused,
  onFocusSelect,
  measureNodeRef,
  getCardHeight,
  gapClass,
  cardMinHeightPx,
  expandedNodeIds,
  onToggleExpand,
  headerAction,
  emptyLabel,
  titleInfo
}: {
  title: string;
  nodes: ProjectMapNode[];
  selectedNodeId: string | null;
  onSelect: (id: string) => void;
  focusKey: ColumnFocus;
  focused: boolean;
  onFocusSelect: () => void;
  measureNodeRef?: (nodeId: string) => (el: HTMLDivElement | null) => void;
  getCardHeight: (nodeId: string) => number;
  gapClass?: string;
  cardMinHeightPx?: number;
  expandedNodeIds?: string[];
  onToggleExpand?: (nodeId: string) => void;
  headerAction?: ReactNode;
  emptyLabel?: string;
  titleInfo?: ReactNode;
}) {
  const lane = COLUMN_LANE_UI[focusKey];

  function cardShellClass(nodeId: string): string {
    const selected = selectedNodeId === nodeId;
    return cn(
      "relative w-full cursor-pointer overflow-hidden rounded-r-lg py-2.5 pl-3 pr-2.5 text-left transition-[background-color,box-shadow]",
      "bg-card ring-1 ring-border/25 hover:bg-muted/25 hover:ring-border/35",
      "dark:ring-border/30 dark:hover:bg-muted/28 dark:hover:ring-border/40",
      selected ? cn(lane.selectedCardRing, "bg-card") : ""
    );
  }

  /** Expanded group title row: neutral toolbar, no coloured left bar. */
  function evidenceGroupHeaderShellClass(groupNodeId: string): string {
    const selected = selectedNodeId === groupNodeId;
    return cn(
      "relative w-full cursor-pointer overflow-hidden rounded-r-lg px-3 py-2.5 text-left transition-[background-color,box-shadow]",
      "border-b border-border/30 bg-muted/40 ring-1 ring-border/20 hover:bg-muted/50 dark:bg-muted/32 dark:hover:bg-muted/42 dark:ring-border/25",
      selected ? cn(lane.selectedCardRing, "bg-muted/45 dark:bg-muted/38") : ""
    );
  }

  return (
    <div
      onClick={onFocusSelect}
      className={cn(
        "p-3 transition-[box-shadow,background-color]",
        focused ? lane.focusedChrome : lane.idleChrome
      )}
    >
      <div className="mb-3 flex items-center gap-2">
        <label
          className="inline-flex shrink-0 cursor-pointer items-center"
          onClick={e => {
            e.stopPropagation();
            onFocusSelect();
          }}
        >
          <input
            type="radio"
            name="project-map-focus"
            checked={focused}
            onChange={onFocusSelect}
            value={focusKey}
            className={cn("h-3.5 w-3.5", lane.radioAccent)}
            aria-label={`Map column focus: ${title}`}
          />
          <span className="sr-only">Focus {title} column</span>
        </label>
        <div className="flex min-w-0 flex-1 items-center gap-1">
          <h3 className="min-w-0 flex-1 text-sm font-semibold tracking-tight text-foreground">
            {title}
          </h3>
          {titleInfo}
        </div>
        {headerAction ? (
          <span className="shrink-0" onClick={e => e.stopPropagation()}>
            {headerAction}
          </span>
        ) : null}
      </div>
      <div className={gapClass ?? "space-y-3"}>
        {nodes.map(node => {
          const display = node as DisplayNode;
          if (display.syntheticKind === "spacer") {
            return (
              <div
                key={node.id}
                style={{ height: `${display.spacerHeightPx ?? 0}px` }}
                aria-hidden
              />
            );
          }
          const isGroupedEvidence =
            display.synthetic === true && display.meta.sourceType === "grouped-evidence";
          const isExpanded = isGroupedEvidence
            ? (expandedNodeIds ?? []).includes(display.id)
            : false;
          const expandedHeight =
            isExpanded && display.evidenceChildren && display.evidenceChildren.length > 1
              ? evidenceGroupStackHeight(
                  display.id,
                  display.evidenceChildren,
                  expandedNodeIds ?? [],
                  getCardHeight
                )
              : undefined;

          if (isGroupedEvidence && isExpanded && display.evidenceChildren) {
            return (
              <div
                key={node.id}
                ref={measureNodeRef?.(node.id)}
                style={
                  expandedHeight != null
                    ? { minHeight: `${expandedHeight}px`, gap: EVIDENCE_FOCUS_GAP }
                    : undefined
                }
                className="flex flex-col"
              >
                <div
                  data-node-id={node.id}
                  ref={measureNodeRef?.(evidenceGroupHeaderId(node.id))}
                  className={cn(evidenceGroupHeaderShellClass(display.id), "min-h-16 shrink-0")}
                >
                  <div className="relative flex items-start justify-between gap-2">
                    <div
                      className="min-w-0 flex-1 cursor-pointer rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                      role="button"
                      tabIndex={0}
                      aria-label={`Select evidence group: ${display.title}`}
                      onClick={event => {
                        event.stopPropagation();
                        onSelect(display.id);
                      }}
                      onKeyDown={event => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          onSelect(display.id);
                        }
                      }}
                    >
                      <div className="text-xs font-semibold text-foreground">{display.title}</div>
                      {display.summary ? (
                        <div className="mt-1 line-clamp-2 text-[11px] leading-snug text-muted-foreground">
                          {display.summary}
                        </div>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      onClick={event => {
                        event.stopPropagation();
                        onToggleExpand?.(display.id);
                      }}
                      className="relative z-10 shrink-0 rounded-md p-1 text-muted-foreground ring-1 ring-border/20 transition-colors hover:bg-muted/50 hover:text-foreground"
                      aria-label="Collapse evidence group"
                    >
                      <ChevronUp className="h-4 w-4" aria-hidden />
                    </button>
                  </div>
                </div>
                {display.evidenceChildren.map(child => (
                  <div
                    key={child.id}
                    data-node-id={child.id}
                    ref={measureNodeRef?.(child.id)}
                    onClick={event => {
                      event.stopPropagation();
                      onSelect(child.id);
                    }}
                    role="button"
                    tabIndex={0}
                    onKeyDown={event => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        onSelect(child.id);
                      }
                    }}
                    className={cn(cardShellClass(child.id), "min-h-[4.5rem]")}
                  >
                    <span
                      className={cn(
                        "absolute bottom-0 left-0 top-0 w-[2px]",
                        lane.cardAccentBar
                      )}
                      aria-hidden
                    />
                    <div className="relative pl-0.5">
                      <p className="line-clamp-4 whitespace-pre-wrap text-[11px] leading-relaxed text-foreground/95">
                        {child.summary || child.title}
                      </p>
                      <EvidenceCardSourceRow meta={child.meta} />
                    </div>
                  </div>
                ))}
              </div>
            );
          }
          if (isLeafEvidenceProjectNode(node) && !isGroupedEvidence) {
            return (
              <div
                key={node.id}
                data-node-id={node.id}
                ref={measureNodeRef?.(node.id)}
                onClick={event => {
                  event.stopPropagation();
                  onSelect(node.id);
                }}
                role="button"
                tabIndex={0}
                onKeyDown={event => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    onSelect(node.id);
                  }
                }}
                className={cn(cardShellClass(node.id), "min-h-[4.5rem]")}
              >
                <span
                  className={cn(
                    "absolute bottom-0 left-0 top-0 w-[2px]",
                    lane.cardAccentBar
                  )}
                  aria-hidden
                />
                <div className="relative pl-0.5">
                  <p className="line-clamp-4 whitespace-pre-wrap text-[11px] leading-relaxed text-foreground/95">
                    {node.summary || node.title}
                  </p>
                  <EvidenceCardSourceRow meta={node.meta} />
                </div>
              </div>
            );
          }
          const splitGroupControls = Boolean(isGroupedEvidence && onToggleExpand);

          return (
            <div
              key={node.id}
              data-node-id={node.id}
              ref={measureNodeRef?.(node.id)}
              {...(splitGroupControls
                ? {}
                : {
                    onClick: (event: MouseEvent) => {
                      event.stopPropagation();
                      onSelect(node.id);
                    },
                    role: "button" as const,
                    tabIndex: 0,
                    onKeyDown: (event: KeyboardEvent) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        onSelect(node.id);
                      }
                    }
                  })}
              style={
                expandedHeight != null || cardMinHeightPx != null
                  ? {
                      minHeight: `${expandedHeight ?? cardMinHeightPx ?? CARD_COLLAPSED_MIN_H}px`
                    }
                  : undefined
              }
              className={cardShellClass(node.id)}
            >
              <span
                className={cn(
                  "absolute bottom-0 left-0 top-0 w-[2px]",
                  lane.cardAccentBar
                )}
                aria-hidden
              />
              <div className="relative flex items-start justify-between gap-2 pl-0.5">
                <div
                  className={cn(
                    "min-w-0 flex-1",
                    splitGroupControls &&
                      "cursor-pointer rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                  )}
                  {...(splitGroupControls
                    ? {
                        role: "button" as const,
                        tabIndex: 0,
                        onClick: (event: MouseEvent) => {
                          event.stopPropagation();
                          onSelect(node.id);
                        },
                        onKeyDown: (event: KeyboardEvent) => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            onSelect(node.id);
                          }
                        },
                        "aria-label": `Select: ${node.title}`
                      }
                    : {})}
                >
                  <div className="text-xs font-semibold text-foreground">{node.title}</div>
                  {isGroupedEvidence && display.summary ? (
                    <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-muted-foreground">
                      {display.summary}
                    </p>
                  ) : null}
                  {node.kind === "observation" && node.summary ? (
                    <p className="mt-1 line-clamp-3 text-[11px] leading-relaxed text-muted-foreground">
                      {node.summary}
                    </p>
                  ) : null}
                  {node.kind === "recommendation" && node.summary ? (
                    <p className="mt-1 line-clamp-3 text-[11px] leading-relaxed text-muted-foreground">
                      {node.summary}
                    </p>
                  ) : null}
                  {node.kind === "observation" && node.tags.length > 0 ? (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {node.tags.map(tag => (
                        <span
                          key={tag}
                          className="inline-flex max-w-full items-center rounded-full bg-muted/40 px-2 py-0.5 text-[9px] font-medium uppercase tracking-wide text-muted-foreground ring-1 ring-border/20"
                        >
                          <span className="truncate" title={tag}>
                            {tag}
                          </span>
                        </span>
                      ))}
                    </div>
                  ) : null}
                  {node.kind === "recommendation" ? (
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      {formatRecommendationStatus(node.meta.status) ? (
                        <span className="inline-flex items-center rounded-full bg-muted/40 px-2 py-0.5 text-[9px] font-medium text-foreground/90 ring-1 ring-border/20">
                          {formatRecommendationStatus(node.meta.status)}
                        </span>
                      ) : null}
                      {node.meta.priority ? (
                        <span className="text-[10px] text-muted-foreground">
                          Priority: {String(node.meta.priority)}
                        </span>
                      ) : null}
                    </div>
                  ) : null}
                  {(node.kind === "observation" || node.kind === "recommendation") && (
                    <div className="mt-2 flex flex-wrap items-center gap-1 text-[10px]">
                      <span
                        className={`rounded-md px-1.5 py-0.5 ring-1 ring-border/25 ${badgeTone(node.signedScore.score)}`}
                      >
                        NET {scoreLabel(node.signedScore.score)}
                      </span>
                      <span className="rounded-md px-1.5 py-0.5 text-tertiary ring-1 ring-emerald-700/35">
                        +{node.signedScore.proves}
                      </span>
                      <span className="rounded-md px-1.5 py-0.5 text-rose-200 ring-1 ring-rose-700/35">
                        -{node.signedScore.disproves}
                      </span>
                    </div>
                  )}
                </div>
                {isGroupedEvidence && onToggleExpand ? (
                  <button
                    type="button"
                    onClick={event => {
                      event.stopPropagation();
                      onToggleExpand(display.id);
                    }}
                    className="shrink-0 rounded-md p-1 text-muted-foreground ring-1 ring-border/20 transition-colors hover:bg-muted/50 hover:text-foreground"
                    aria-expanded={isExpanded}
                    aria-label={isExpanded ? "Collapse evidence group" : "Expand evidence group"}
                  >
                    {isExpanded ? (
                      <ChevronUp className="h-4 w-4" aria-hidden />
                    ) : (
                      <ChevronDown className="h-4 w-4" aria-hidden />
                    )}
                  </button>
                ) : null}
              </div>
            </div>
          );
        })}
        {nodes.length === 0 && (
          <p className="text-xs text-muted-foreground">
            {emptyLabel ?? "No items match current filters."}
          </p>
        )}
      </div>
    </div>
  );
}

