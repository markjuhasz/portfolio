"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useTheme } from "next-themes";
import {
  ReactFlow,
  Panel,
  addEdge,
  useEdgesState,
  useNodesState,
  ReactFlowProvider,
  type Connection,
  type Edge,
  type Node,
  type NodeChange,
  type ReactFlowInstance,
  type OnSelectionChangeParams
} from "@xyflow/react";
import { ChevronRight, Play, Square } from "lucide-react";
import "@xyflow/react/dist/style.css";
import {
  DEFAULT_SHARED_LLM_MODEL_ID,
  isLegacyGeminiWorkflowModelId
} from "@ai/llm-model-registry";
import {
  DEFAULT_WORKFLOW_PRESET_TASKS,
  maxAllowedMaxTokens,
  recommendedMaxTokensForWorkflowTasks,
  workflowEngineMaxTokenPresetOptions,
  workbenchOutputNodeTypeToWorkflowTask
} from "@ai/llm-model-profiles";
import {
  NODE_REGISTRY,
  compileToExecutionPlan,
  executionPlanToJson,
  DEFAULT_WORKBENCH_TEMPLATE_ID,
  getWorkbenchTemplate,
  zPersistedWorkbenchGraph,
  type PersistedWorkbenchGraph,
  WORKBENCH_TEMPLATE_IDS,
  type WorkbenchTemplateId
} from "@ux-platform/synthesis-workflow";
import { WORKBENCH_TEMPLATE_LABELS } from "@web/lib/workbench-template-labels";
import { WorkbenchCanvasToolbar } from "./workbench-canvas-toolbar";
import { WorkbenchFlowMinimap } from "./workbench-flow-minimap";
import { WorkbenchSafeFlowBackground } from "./workbench-safe-flow-background";
import { WorkbenchFlowNode } from "./workbench-flow-node";
import { WORKBENCH_NODE_LIBRARY } from "./workbench-node-library";
import { WorkbenchOutputNode } from "./workbench-output-node";
import { WorkbenchOutputNodeProperties } from "./workbench-output-node-properties";
import {
  HYDRATE_STORAGE_KEY,
  migratePersistedWorkbenchGraph
} from "@web/lib/legacy-workflow-convert";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from "@web/components/ui/dropdown-menu";
import { Button, buttonVariants } from "@web/components/ui/button";
import { cn } from "@web/lib/utils";
import { LlmModelFilterablePicker } from "@web/components/llm-model-filterable-picker";
import { ChunkSessionChunkPicker } from "@web/components/chunk-session-chunk-picker";
import type { LlmCatalogProviderKind } from "@ai/llm-model-catalog";


type InterviewOpt = { id: string; title: string | null };
type RoleOpt = { id: string; name: string };
type ModelOpt = {
  id: string;
  label: string;
  providerKind?: LlmCatalogProviderKind;
  recommended?: boolean;
};
type ObservationOpt = { id: string; name: string; summary: string | null };
type DocumentOpt = { id: string; title: string; kind: string };
type SurveyInstanceOpt = {
  id: string;
  name: string;
  sourceFileName: string | null;
  responseCount: number;
  columnKeys: string[];
};
type CodebookOpt = {
  id: string;
  name: string;
  codeCount: number;
  sampleCount: number;
};

const USER_TEMPLATE_ID_PREFIX = "user:";

type UserWorkbenchTemplate = {
  id: string;
  name: string;
  graph: PersistedWorkbenchGraph;
  updatedAt: string;
};

type ChunkOpt = {
  id: string;
  textPreview: string;
  interviewTitle: string | null;
  interviewId: string | null;
  feedbackItemId?: string | null;
  sequenceIndex: number | null;
};

type ChecklistRow = { id: string; primary: string; secondary?: string | null };

function SearchableChecklist({
  placeholder,
  items,
  selectedIds,
  onChangeIds
}: {
  placeholder: string;
  items: ChecklistRow[];
  selectedIds: string[];
  onChangeIds: (ids: string[]) => void;
}) {
  const [q, setQ] = useState("");
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return items;
    return items.filter(i => {
      if (i.primary.toLowerCase().includes(s)) return true;
      if (i.secondary?.toLowerCase().includes(s)) return true;
      if (i.id.toLowerCase().includes(s)) return true;
      return false;
    });
  }, [items, q]);

  const toggle = (id: string) => {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChangeIds([...next]);
  };

  return (
    <div className="space-y-2">
      <input
        type="search"
        value={q}
        onChange={e => setQ(e.target.value)}
        placeholder={placeholder}
        autoComplete="off"
        className="w-full rounded border border-border/50 bg-background px-2 py-1.5 text-[11px] text-foreground placeholder:text-muted-foreground"
      />
      <div className="max-h-52 space-y-1 overflow-y-auto rounded border border-border/30 bg-background/40 p-1.5">
        {filtered.length === 0 ? (
          <p className="px-1 py-2 text-[11px] text-muted-foreground">
            {items.length === 0
              ? "Nothing in this project yet."
              : "No matches."}
          </p>
        ) : (
          filtered.map(i => {
            const checked = selectedIds.includes(i.id);
            return (
              <label
                key={i.id}
                className="flex cursor-pointer items-start gap-2 rounded px-1 py-1 text-foreground/90 hover:bg-muted/80"
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggle(i.id)}
                  className="mt-0.5 shrink-0"
                />
                <span className="min-w-0 leading-tight">
                  <span className="block text-[11px] font-medium text-foreground">
                    {i.primary}
                  </span>
                  {i.secondary ? (
                    <span className="line-clamp-2 text-[10px] text-muted-foreground">
                      {i.secondary}
                    </span>
                  ) : null}
                </span>
              </label>
            );
          })
        )}
      </div>
    </div>
  );
}

function ObservationInputSelectAllRow({
  observations,
  selectedIds,
  onChangeIds
}: {
  observations: ObservationOpt[];
  selectedIds: string[];
  onChangeIds: (ids: string[]) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const allIds = useMemo(() => observations.map(o => o.id), [observations]);
  const allSelected =
    allIds.length > 0 &&
    allIds.length === selectedIds.length &&
    allIds.every(id => selectedIds.includes(id));
  const someSelected = selectedIds.length > 0 && !allSelected;

  useLayoutEffect(() => {
    const el = inputRef.current;
    if (el) el.indeterminate = someSelected;
  }, [someSelected]);

  return (
    <label className="flex cursor-pointer items-center gap-2 rounded border border-border/30 bg-background/40 px-2 py-1.5 text-[11px] text-foreground/90 hover:bg-muted/50">
      <input
        ref={inputRef}
        type="checkbox"
        checked={allSelected}
        disabled={allIds.length === 0}
        onChange={e =>
          onChangeIds(e.target.checked ? [...allIds] : [])
        }
        className="shrink-0"
      />
      <span>
        Select all
        {allIds.length > 0 ? (
          <span className="text-muted-foreground"> ({allIds.length})</span>
        ) : null}
      </span>
    </label>
  );
}

type LlmcodeCodeRow = { label: string; description: string };

/** Read codebook from node data (`codebook` or legacy `codes`). */
function getLlmcodeCodebookRows(data: Record<string, unknown>): LlmcodeCodeRow[] {
  const raw = Array.isArray(data.codebook)
    ? data.codebook
    : Array.isArray(data.codes)
      ? data.codes
      : undefined;
  if (raw === undefined) {
    return [{ label: "", description: "" }];
  }
  const rows: LlmcodeCodeRow[] = [];
  for (const x of raw) {
    if (!x || typeof x !== "object") continue;
    const o = x as Record<string, unknown>;
    rows.push({
      label: typeof o.label === "string" ? o.label : "",
      description: typeof o.description === "string" ? o.description : ""
    });
  }
  return rows.length > 0 ? rows : [{ label: "", description: "" }];
}

function LlmcodeCodebookEditor({
  data,
  onApply
}: {
  data: Record<string, unknown>;
  onApply: (rows: LlmcodeCodeRow[]) => void;
}) {
  const rows = getLlmcodeCodebookRows(data);
  const commit = (next: LlmcodeCodeRow[]) => {
    onApply(next.length > 0 ? next : [{ label: "", description: "" }]);
  };
  return (
    <div className="space-y-2">
      {rows.map((row, idx) => (
        <div
          key={idx}
          className="flex flex-col gap-1 rounded border border-border/40 bg-background/60 p-2"
        >
          <input
            className="w-full rounded border border-border/50 bg-background px-2 py-1 text-[11px] text-foreground"
            placeholder="Code label (required)"
            value={row.label}
            onChange={e => {
              const next = [...rows];
              next[idx] = { ...next[idx]!, label: e.target.value };
              commit(next);
            }}
          />
          <input
            className="w-full rounded border border-border/50 bg-background px-2 py-1 text-[11px] text-foreground"
            placeholder="Description (optional)"
            value={row.description}
            onChange={e => {
              const next = [...rows];
              next[idx] = { ...next[idx]!, description: e.target.value };
              commit(next);
            }}
          />
          <button
            type="button"
            className="self-start text-[10px] text-rose-400 hover:underline"
            onClick={() => {
              const next = rows.filter((_, i) => i !== idx);
              commit(next.length > 0 ? next : [{ label: "", description: "" }]);
            }}
          >
            Remove
          </button>
        </div>
      ))}
      <button
        type="button"
        className="text-[11px] text-sky-400 hover:underline"
        onClick={() => commit([...rows, { label: "", description: "" }])}
      >
        + Add code
      </button>
    </div>
  );
}

/** Stable reference for React Flow (avoid recreating nodeTypes each render). */
const WORKBENCH_NODE_TYPES: Record<
  string,
  typeof WorkbenchFlowNode | typeof WorkbenchOutputNode
> = (() => {
  const t: Record<
    string,
    typeof WorkbenchFlowNode | typeof WorkbenchOutputNode
  > = {};
  for (const k of Object.keys(NODE_REGISTRY)) {
    t[k] = k.startsWith("output.") ? WorkbenchOutputNode : WorkbenchFlowNode;
  }
  return t;
})();

function normalizeWorkflowNodes(nodes: Node[], defaultModelId: string): Node[] {
  if (!defaultModelId) return nodes;
  return nodes.map(n => {
    if (
      n.type !== "engine.llm" &&
      n.type !== "process.llmcode"
    ) {
      return n;
    }
    const d = (n.data ?? {}) as Record<string, unknown>;
    if (typeof d.modelId === "string" && d.modelId.trim()) return n;
    return { ...n, data: { ...d, modelId: defaultModelId } };
  });
}

function normalizeWorkflowModelIds(
  graph: PersistedWorkbenchGraph,
  defaultModelId: string
): PersistedWorkbenchGraph {
  const engineModel =
    graph.nodes.find(n => n.type === "engine.llm")?.data &&
    typeof (
      graph.nodes.find(n => n.type === "engine.llm")?.data as Record<string, unknown>
    )?.modelId === "string"
      ? String(
          (
            graph.nodes.find(n => n.type === "engine.llm")?.data as Record<
              string,
              unknown
            >
          ).modelId
        ).trim()
      : "";
  const fallback = engineModel || defaultModelId;
  if (!fallback) return graph;
  const outNodes = graph.nodes.map(n => {
    if (n.type !== "process.llmcode") {
      return n;
    }
    const d = (n.data ?? {}) as Record<string, unknown>;
    const raw = typeof d.modelId === "string" ? d.modelId.trim() : "";
    const isLegacyGemini = isLegacyGeminiWorkflowModelId(raw);
    if (raw && !isLegacyGemini) return n;
    return { ...n, data: { ...d, modelId: fallback } };
  });
  return { ...graph, nodes: outNodes };
}

function graphToRf(graph: PersistedWorkbenchGraph): {
  nodes: Node[];
  edges: Edge[];
} {
  return {
    nodes: graph.nodes.map(n => ({
      id: n.id,
      type: n.type,
      position: n.position,
      data: { ...(n.data ?? {}), label: (n.data as any)?.label ?? n.type }
    })),
    edges: graph.edges.map(e => ({
      id: e.id,
      source: e.source,
      target: e.target,
      sourceHandle: e.sourceHandle ?? undefined,
      targetHandle: e.targetHandle ?? undefined
    }))
  };
}

type WorkflowNodeOutputEntry = {
  type: string;
  raw?: string;
  parsed?: unknown;
  persisted?: { kind: string; count?: number; ids?: string[] };
  sourceObservationIds?: string[];
};

function parseTabularExportNodeIds(outputData: unknown): string[] {
  if (!outputData || typeof outputData !== "object" || outputData === null) {
    return [];
  }
  const wm = (outputData as Record<string, unknown>).workflowTabularEvidenceByNode;
  if (!wm || typeof wm !== "object" || wm === null) return [];
  return Object.keys(wm).filter(k => {
    const v = (wm as Record<string, unknown>)[k];
    return Array.isArray(v) && v.length > 0;
  });
}

function extractOpenVikingTrace(od: unknown): unknown | null {
  if (!od || typeof od !== "object" || od === null) return null;
  return "openVikingTrace" in od
    ? (od as { openVikingTrace: unknown }).openVikingTrace
    : null;
}

function mergeWorkflowJobIntoNodes(
  nodes: Node[],
  workflowNodeOutputs: Record<string, WorkflowNodeOutputEntry> | undefined,
  jobStatus: string,
  options?: {
    jobId?: string;
    jobOutputData?: unknown | null;
    /** Worker / API error detail (shown when job failed). */
    statusDetail?: string | null;
  }
): Node[] {
  const uiStatus =
    jobStatus === "completed"
      ? "complete"
      : jobStatus === "failed"
        ? "failed"
        : jobStatus === "canceled"
          ? "canceled"
          : jobStatus === "running"
            ? "running"
            : jobStatus === "queued"
              ? "queued"
              : jobStatus;
  const jobId = options?.jobId;
  const statusDetail =
    typeof options?.statusDetail === "string" && options.statusDetail.trim()
      ? options.statusDetail.trim()
      : null;
  const optionsPassed = options !== undefined;
  const rawOd = optionsPassed ? options!.jobOutputData : undefined;
  const applyTraceFromJobEnvelope =
    rawOd != null && typeof rawOd === "object";
  return nodes.map(n => {
    if (!n.type?.startsWith("output.")) return n;
    const d = (n.data ?? {}) as Record<string, unknown>;
    const {
      workflowPersisted: _wper,
      workflowJobStatus: _ws,
      workflowNodeOutput: _wno,
      workflowSourceJobId: prevJobId,
      workflowOpenVikingTrace: prevTrace,
      workflowJobStatusDetail: _wdetail,
      ...restData
    } = d;
    const nextJobId =
      jobId != null && String(jobId)
        ? jobId
        : optionsPassed
          ? prevJobId
          : undefined;
    const nextOpenVikingTrace = applyTraceFromJobEnvelope
      ? extractOpenVikingTrace(rawOd)
      : optionsPassed
        ? prevTrace
        : undefined;
    const traceData =
      nextOpenVikingTrace != null
        ? { workflowOpenVikingTrace: nextOpenVikingTrace }
        : applyTraceFromJobEnvelope
          ? {}
          : {};
    const failureDetail =
      (uiStatus === "failed" || uiStatus === "canceled") && statusDetail
        ? { workflowJobStatusDetail: statusDetail }
        : {};
    const wo = workflowNodeOutputs?.[n.id];
    if (!wo) {
      return {
        ...n,
        data: {
          ...restData,
          workflowJobStatus: uiStatus,
          ...(nextJobId ? { workflowSourceJobId: String(nextJobId) } : {}),
          ...traceData,
          ...failureDetail
        }
      };
    }
    return {
      ...n,
      data: {
        ...restData,
        workflowJobStatus: uiStatus,
        ...(nextJobId ? { workflowSourceJobId: String(nextJobId) } : {}),
        ...traceData,
        ...failureDetail,
        workflowNodeOutput: {
          raw: wo.raw,
          parsed: wo.parsed
        },
        workflowPersisted: wo.persisted
      }
    };
  });
}

function rfToGraph(
  nodes: Node[],
  edges: Edge[],
  viewport?: { x: number; y: number; zoom: number }
): PersistedWorkbenchGraph {
  return {
    version: 1,
    nodes: nodes.map(n => ({
      id: n.id,
      type: n.type ?? "input.sessions",
      position: { ...n.position },
      data: (n.data as Record<string, unknown>) ?? {}
    })),
    edges: edges.map(e => ({
      id: e.id,
      source: e.source,
      target: e.target,
      sourceHandle: e.sourceHandle ?? null,
      targetHandle: e.targetHandle ?? null
    })),
    viewport
  };
}

function InnerWorkbench({
  spaceId,
  projectId,
  interviews,
  roleProfiles,
  models,
  modelCatalogHint,
  observations,
  documents,
  surveyInstances,
  codebooks,
  analysisChunks
}: {
  spaceId: string;
  projectId: string;
  interviews: InterviewOpt[];
  roleProfiles: RoleOpt[];
  models: ModelOpt[];
  modelCatalogHint?: string | null;
  observations: ObservationOpt[];
  documents: DocumentOpt[];
  surveyInstances: SurveyInstanceOpt[];
  codebooks: CodebookOpt[];
  analysisChunks: ChunkOpt[];
}) {
  const searchParams = useSearchParams();
  const { resolvedTheme } = useTheme();
  /** Stable for deps — `searchParams` object identity changes most renders and must not retrigger init. */
  const searchQueryKey = searchParams.toString();
  const baseDotColor =
    resolvedTheme === "light"
      ? "rgba(0, 0, 0, 0.32)"
      : "rgba(255, 255, 255, 0.22)";
  const storageKey = `pro-workbench-graph-${projectId}`;
  const lastJobStorageKey = `pro-workbench-last-job-${projectId}`;
  const lastTemplateStorageKey = `pro-workbench-last-template-${projectId}`;
  const namedTemplatesStorageKey = `pro-workbench-named-templates-${projectId}`;
  const defaultModelId = models[0]?.id ?? DEFAULT_SHARED_LLM_MODEL_ID;
  const [nodes, setNodes, onNodesChangeRf] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [libraryOpen, setLibraryOpen] = useState(false);
  /** `null` = pick category; number = index into `WORKBENCH_NODE_LIBRARY` */
  const [libraryCategoryIndex, setLibraryCategoryIndex] = useState<number | null>(
    null
  );
  const [libraryQuery, setLibraryQuery] = useState("");
  const [libraryPos, setLibraryPos] = useState<{ x: number; y: number } | null>(
    null
  );
  const [minimapVisible, setMinimapVisible] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const [spotlight, setSpotlight] = useState({ x: 0, y: 0 });
  const workbenchRootRef = useRef<HTMLDivElement>(null);
  const pointerInsideWorkbenchRef = useRef(false);
  const spotlightRef = useRef({ x: 0, y: 0 });
  const spotlightRafRef = useRef<number | null>(null);
  const [queueJobs, setQueueJobs] = useState<
    {
      id: string;
      status: string;
      task: string;
      createdAt: string;
      completedAt: string | null;
      templateId: string | null;
      statusDetail?: string | null;
    }[]
  >([]);
  const [queueOpen, setQueueOpen] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const [lastTemplateId, setLastTemplateId] = useState<string | null>(null);
  const [userTemplates, setUserTemplates] = useState<UserWorkbenchTemplate[]>([]);
  const [saveTemplateOpen, setSaveTemplateOpen] = useState(false);
  const [saveTemplateName, setSaveTemplateName] = useState("");
  const [activeWorkflowJobId, setActiveWorkflowJobId] = useState<string | null>(
    null
  );
  const [tabularExportJobId, setTabularExportJobId] = useState<string | null>(
    null
  );
  const [tabularExportNodeIds, setTabularExportNodeIds] = useState<string[]>(
    []
  );
  const [tabularExportPick, setTabularExportPick] = useState<string>("");
  const [rfi, setRfi] = useState<ReactFlowInstance<Node, Edge> | null>(null);
  const rfiRef = useRef<ReactFlowInstance<Node, Edge> | null>(null);
  useEffect(() => {
    rfiRef.current = rfi;
  }, [rfi]);

  const openLibraryAtCenter = useCallback(() => {
    setLibraryCategoryIndex(null);
    setLibraryPos({
      x: typeof window !== "undefined" ? window.innerWidth / 2 : 0,
      y: typeof window !== "undefined" ? window.innerHeight / 2 : 0
    });
    setLibraryOpen(true);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    const el = workbenchRootRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement === el) {
        await document.exitFullscreen();
      } else {
        await el.requestFullscreen();
        requestAnimationFrame(() => {
          rfiRef.current?.fitView({ padding: 0.2, duration: 200 });
        });
      }
    } catch {
      /* ignore fullscreen errors */
    }
  }, []);

  useEffect(() => {
    const onFs = () => {
      const el = workbenchRootRef.current;
      setIsFullscreen(el != null && document.fullscreenElement === el);
    };
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  useEffect(() => {
    const clearPan = () => setIsPanning(false);
    window.addEventListener("pointerup", clearPan);
    window.addEventListener("pointercancel", clearPan);
    return () => {
      window.removeEventListener("pointerup", clearPan);
      window.removeEventListener("pointercancel", clearPan);
    };
  }, []);

  useEffect(() => {
    if (!rfi) return;
    const root = workbenchRootRef.current;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest?.("input, textarea, select, [contenteditable=true]")) {
        return;
      }
      if (!root) return;
      const inScope =
        pointerInsideWorkbenchRef.current ||
        root.contains(document.activeElement);
      if (!inScope) return;

      if (e.altKey && (e.key === "=" || e.key === "+")) {
        e.preventDefault();
        rfi.zoomIn({ duration: 200 });
        return;
      }
      if (e.altKey && e.key === "-") {
        e.preventDefault();
        rfi.zoomOut({ duration: 200 });
        return;
      }
      if (
        e.key === "." &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !e.shiftKey
      ) {
        e.preventDefault();
        rfi.fitView({ padding: 0.2, duration: 200 });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [rfi]);

  const onInit = useCallback((instance: ReactFlowInstance<Node, Edge>) => {
    setRfi(instance);
    const vp = instance.getViewport();
    if (
      !Number.isFinite(vp.x) ||
      !Number.isFinite(vp.y) ||
      !Number.isFinite(vp.zoom) ||
      vp.zoom <= 0
    ) {
      instance.setViewport({ x: 0, y: 0, zoom: 1 });
    }
  }, []);

  const onNodesChange = useCallback(
    (changes: NodeChange<Node>[]) => {
      const filtered = changes.filter(ch => {
        if (ch.type !== "remove") return true;
        const victim = nodes.find(n => n.id === ch.id);
        return victim?.type !== "engine.llm";
      });
      onNodesChangeRf(filtered);
    },
    [nodes, onNodesChangeRf]
  );

  const onSelectionChange = useCallback((p: OnSelectionChangeParams<Node>) => {
    setSelectedId(p.nodes[0]?.id ?? null);
  }, []);

  useEffect(() => {
    let cancelled = false;

    const loadNamedTemplates = (): UserWorkbenchTemplate[] => {
      try {
        const raw = localStorage.getItem(namedTemplatesStorageKey);
        if (!raw) return [];
        const parsed = JSON.parse(raw) as unknown;
        if (!Array.isArray(parsed)) return [];
        return parsed.filter((x): x is UserWorkbenchTemplate => {
          if (!x || typeof x !== "object") return false;
          const o = x as Record<string, unknown>;
          return (
            typeof o.id === "string" &&
            typeof o.name === "string" &&
            o.graph != null &&
            typeof o === "object"
          );
        });
      } catch {
        return [];
      }
    };

    void (async () => {
      if (typeof window === "undefined") return;
      setUserTemplates(loadNamedTemplates());

      const savedTpl = localStorage.getItem(lastTemplateStorageKey);
      if (savedTpl && !cancelled) {
        const builtins = WORKBENCH_TEMPLATE_IDS as readonly string[];
        if (builtins.includes(savedTpl)) {
          setLastTemplateId(savedTpl as WorkbenchTemplateId);
        } else if (savedTpl.startsWith(USER_TEMPLATE_ID_PREFIX)) {
          setLastTemplateId(savedTpl);
        }
      }

      /**
       * Init precedence: hydrate session → ?template= → last completed job graph
       * (server) → local draft → default built-in.
       */
      const hydrate = searchParams.get("hydrate") === "1";
      let graph: PersistedWorkbenchGraph | null = null;
      let templateFromUrl: WorkbenchTemplateId | null = null;

      if (hydrate) {
        const raw = sessionStorage.getItem(HYDRATE_STORAGE_KEY);
        if (raw) {
          try {
            const parsed = JSON.parse(raw) as { graph?: PersistedWorkbenchGraph };
            if (parsed.graph) {
              const migrated = migratePersistedWorkbenchGraph(parsed.graph);
              const v = zPersistedWorkbenchGraph.safeParse(migrated);
              if (v.success) graph = v.data;
            }
          } catch {
            /* ignore */
          }
          sessionStorage.removeItem(HYDRATE_STORAGE_KEY);
        }
      }

      const templateParam = searchParams.get("template");
      if (
        !graph &&
        templateParam &&
        (WORKBENCH_TEMPLATE_IDS as readonly string[]).includes(templateParam)
      ) {
        templateFromUrl = templateParam as WorkbenchTemplateId;
        graph = getWorkbenchTemplate(templateFromUrl);
      }

      if (!graph) {
        try {
          const lr = await fetch(
            `/api/v1/projects/${projectId}/synthesis/last-workflow-graph`,
            { cache: "no-store" }
          );
          if (lr.ok && !cancelled) {
            const j = (await lr.json()) as {
              graph: PersistedWorkbenchGraph | null;
              jobId: string | null;
            };
            if (j.graph) {
              const migrated = migratePersistedWorkbenchGraph(j.graph);
              const v = zPersistedWorkbenchGraph.safeParse(migrated);
              if (v.success) {
                graph = v.data;
                if (j.jobId) {
                  try {
                    localStorage.setItem(lastJobStorageKey, j.jobId);
                  } catch {
                    /* ignore */
                  }
                }
              }
            }
          }
        } catch {
          /* ignore */
        }
      }

      if (!graph) {
        const saved = localStorage.getItem(storageKey);
        if (saved) {
          try {
            const g = migratePersistedWorkbenchGraph(
              JSON.parse(saved) as PersistedWorkbenchGraph
            );
            const v = zPersistedWorkbenchGraph.safeParse(g);
            if (v.success) graph = v.data;
          } catch {
            /* ignore */
          }
        }
      }

      if (!graph) {
        graph = getWorkbenchTemplate(DEFAULT_WORKBENCH_TEMPLATE_ID);
      }

      if (cancelled) return;
      if (templateFromUrl) {
        setLastTemplateId(templateFromUrl);
        try {
          localStorage.setItem(lastTemplateStorageKey, templateFromUrl);
        } catch {
          /* ignore */
        }
      }
      const { nodes: n, edges: e } = graphToRf(graph);
      setNodes(normalizeWorkflowNodes(n, defaultModelId));
      setEdges(e);

      const lastJobId = localStorage.getItem(lastJobStorageKey);
      if (!lastJobId) return;

      try {
        const res = await fetch(
          `/api/v1/projects/${projectId}/synthesis/job?jobId=${encodeURIComponent(lastJobId)}`,
          { cache: "no-store" }
        );
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as {
          id: string;
          status: string;
          statusDetail?: string | null;
          outputData?: {
            workflowNodeOutputs?: Record<string, WorkflowNodeOutputEntry>;
          } | null;
        };
        if (cancelled) return;
        if (
          data.status === "completed" ||
          data.status === "failed" ||
          data.status === "canceled"
        ) {
          const w = data.outputData?.workflowNodeOutputs;
          setNodes(nds =>
            mergeWorkflowJobIntoNodes(nds, w, data.status, {
              jobId: data.id,
              jobOutputData: data.outputData,
              statusDetail: data.statusDetail
            })
          );
          if (data.status === "completed") {
            const tIds = parseTabularExportNodeIds(data.outputData);
            if (tIds.length > 0) {
              setTabularExportJobId(data.id);
              setTabularExportNodeIds(tIds);
              setTabularExportPick("");
            }
          }
        }
      } catch {
        /* ignore */
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    searchQueryKey,
    setEdges,
    setNodes,
    storageKey,
    defaultModelId,
    projectId,
    lastJobStorageKey,
    lastTemplateStorageKey,
    namedTemplatesStorageKey
  ]);

  const onConnect = useCallback(
    (params: Connection) => setEdges(eds => addEdge(params, eds)),
    [setEdges]
  );

  const selected = nodes.find(n => n.id === selectedId);

  const engineLlmTokenHints = useMemo(() => {
    if (selected?.type !== "engine.llm") return null;
    const modelId =
      String(
        (selected.data as Record<string, unknown>)?.modelId ?? defaultModelId
      ).trim() || defaultModelId;
    const downstreamOutputTypes = edges
      .filter(e => e.source === selected.id)
      .map(e => nodes.find(n => n.id === e.target)?.type)
      .filter(
        (t): t is string =>
          typeof t === "string" && t.startsWith("output.")
      );
    const workflowTasks = [
      ...new Set(
        downstreamOutputTypes.map(t =>
          workbenchOutputNodeTypeToWorkflowTask(t)
        )
      )
    ];
    const tasksForSizing =
      workflowTasks.length > 0 ? workflowTasks : [...DEFAULT_WORKFLOW_PRESET_TASKS];
    const recommended = recommendedMaxTokensForWorkflowTasks(
      modelId,
      tasksForSizing
    );
    const cap = maxAllowedMaxTokens(modelId);
    const presets = workflowEngineMaxTokenPresetOptions(modelId, tasksForSizing);
    return {
      modelId,
      recommended,
      cap,
      presets,
      wiredOutputs: workflowTasks.length > 0,
      tasksSummary: tasksForSizing.join(", ")
    };
  }, [selected, defaultModelId, edges, nodes]);

  const tabularColumnUnion = useMemo(() => {
    if (!selected || selected.type !== "input.surveys") {
      return [] as string[];
    }
    const ids = Array.isArray(
      (selected.data as Record<string, unknown>)?.surveyInstanceIds
    )
      ? ((selected.data as Record<string, unknown>).surveyInstanceIds as string[])
      : [];
    const set = new Set<string>();
    for (const id of ids) {
      const inst = surveyInstances.find(x => x.id === id);
      for (const k of inst?.columnKeys ?? []) set.add(k);
    }
    return [...set].sort();
  }, [selected, surveyInstances]);

  const addNodeAt = useCallback(
    (nodeType: string, screenX: number, screenY: number) => {
      if (!rfi) return;
      const p = rfi.screenToFlowPosition({ x: screenX, y: screenY });
      const id = `n_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const label = nodeType.split(".").pop() ?? nodeType;
      const data: Record<string, unknown> = { label };
      if (nodeType === "input.chunks") {
        data.chunkIds = [] as string[];
        data.language = "en";
      }
      if (nodeType === "input.sessions") {
        data.interviewIds = [];
        data.language = "en";
      }
      if (nodeType === "input.observations") {
        data.observationIds = [];
        data.language = "en";
      }
      if (nodeType === "process.llmcode") {
        data.codebookId = codebooks[0]?.id ?? null;
        data.modelId = defaultModelId;
        data.codebookAdherence = "hybrid";
      }
      if (nodeType === "input.documents") {
        data.documentIds = [];
        data.language = "en";
      }
      if (nodeType === "process.role") {
        data.persona = "ux_researcher";
      }
      if (nodeType === "input.surveys") {
        data.surveyInstanceIds = [] as string[];
        data.language = "en";
      }
      if (nodeType === "process.filter") {
        data.keyword = "";
        data.interviewIds = [] as string[];
        data.surveyInstanceIds = [] as string[];
      }
      if (nodeType === "engine.llm") {
        data.temperature = 0.4;
        data.maxTokens = recommendedMaxTokensForWorkflowTasks(
          defaultModelId,
          [...DEFAULT_WORKFLOW_PRESET_TASKS]
        );
        data.modelId = defaultModelId;
      }
      setNodes(nds => [
        ...nds,
        {
          id,
          type: nodeType,
          position: p,
          data
        }
      ]);
      setLibraryOpen(false);
      setLibraryPos(null);
      setLibraryCategoryIndex(null);
    },
    [rfi, setNodes, defaultModelId, codebooks]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.shiftKey && (e.key === "n" || e.key === "N")) {
        e.preventDefault();
        setLibraryCategoryIndex(null);
        setLibraryPos({ x: window.innerWidth / 2, y: window.innerHeight / 2 });
        setLibraryOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const saveLocal = () => {
    const vp = rfi?.getViewport();
    const g = rfToGraph(nodes, edges, vp);
    localStorage.setItem(storageKey, JSON.stringify(g));
  };

  const applyBuiltinTemplate = useCallback(
    (tid: WorkbenchTemplateId) => {
      const g = getWorkbenchTemplate(tid);
      const { nodes: n, edges: e } = graphToRf(g);
      setNodes(normalizeWorkflowNodes(n, defaultModelId));
      setEdges(e);
      setLastTemplateId(tid);
      try {
        localStorage.setItem(lastTemplateStorageKey, tid);
      } catch {
        /* ignore */
      }
    },
    [
      defaultModelId,
      lastTemplateStorageKey,
      setEdges,
      setNodes
    ]
  );

  const applyUserTemplate = useCallback(
    (tpl: UserWorkbenchTemplate) => {
      const g = migratePersistedWorkbenchGraph(tpl.graph);
      const v = zPersistedWorkbenchGraph.safeParse(g);
      if (!v.success) return;
      const { nodes: n, edges: e } = graphToRf(v.data);
      setNodes(normalizeWorkflowNodes(n, defaultModelId));
      setEdges(e);
      const key = `${USER_TEMPLATE_ID_PREFIX}${tpl.id}`;
      setLastTemplateId(key);
      try {
        localStorage.setItem(lastTemplateStorageKey, key);
      } catch {
        /* ignore */
      }
    },
    [
      defaultModelId,
      lastTemplateStorageKey,
      setEdges,
      setNodes
    ]
  );

  const openSaveTemplateModal = () => {
    setRunError(null);
    const g = rfToGraph(nodes, edges);
    const parsed = zPersistedWorkbenchGraph.safeParse(g);
    if (!parsed.success) {
      setRunError("Fix the graph before saving as a template.");
      return;
    }
    setSaveTemplateName("");
    setSaveTemplateOpen(true);
  };

  const confirmSaveNamedTemplate = () => {
    const name = saveTemplateName.trim();
    if (!name) return;
    const vp = rfi?.getViewport();
    const g = rfToGraph(nodes, edges, vp);
    const parsed = zPersistedWorkbenchGraph.safeParse(g);
    if (!parsed.success) {
      setRunError("Invalid graph");
      return;
    }
    const id =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `u_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    const entry: UserWorkbenchTemplate = {
      id,
      name,
      graph: parsed.data,
      updatedAt: new Date().toISOString()
    };
    const next = [...userTemplates, entry];
    setUserTemplates(next);
    try {
      localStorage.setItem(namedTemplatesStorageKey, JSON.stringify(next));
    } catch {
      /* ignore */
    }
    setSaveTemplateOpen(false);
    setSaveTemplateName("");
    const key = `${USER_TEMPLATE_ID_PREFIX}${id}`;
    setLastTemplateId(key);
    try {
      localStorage.setItem(lastTemplateStorageKey, key);
    } catch {
      /* ignore */
    }
  };

  const exportFull = () => {
    const vp = rfi?.getViewport();
    const g = rfToGraph(nodes, edges, vp);
    const blob = new Blob([JSON.stringify(g, null, 2)], {
      type: "application/json"
    });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `workbench-${projectId}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const exportCompiled = () => {
    const g = rfToGraph(nodes, edges);
    const normalizedGraph = normalizeWorkflowModelIds(g, defaultModelId);
    const parsed = zPersistedWorkbenchGraph.safeParse(normalizedGraph);
    if (!parsed.success) return;
    const c = compileToExecutionPlan(parsed.data);
    if (!c.ok) {
      alert(c.errors.join("\n"));
      return;
    }
    const blob = new Blob([executionPlanToJson(c.plan)], {
      type: "application/json"
    });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `workbench-compiled-${projectId}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const runWorkflow = async () => {
    setRunError(null);
    const g = rfToGraph(nodes, edges);
    const parsed = zPersistedWorkbenchGraph.safeParse(g);
    if (!parsed.success) {
      setRunError("Invalid graph");
      return;
    }
    setNodes(nds => mergeWorkflowJobIntoNodes(nds, undefined, "running"));
    const res = await fetch(
      `/api/v1/projects/${projectId}/synthesis/run-workflow`,
      {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workflow: parsed.data,
          templateId: lastTemplateId
        })
      }
    );
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      setRunError(
        typeof j.error === "string" ? j.error : `HTTP ${res.status}`
      );
      setNodes(nds =>
        mergeWorkflowJobIntoNodes(nds, undefined, "failed")
      );
      return;
    }
    const j = (await res.json()) as { jobId?: string };
    if (j.jobId) {
      setActiveWorkflowJobId(j.jobId);
      localStorage.setItem(lastJobStorageKey, j.jobId);
    }
  };

  const stopWorkflow = async () => {
    if (!activeWorkflowJobId) return;
    try {
      await fetch(`/api/v1/projects/${projectId}/synthesis/job/cancel`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobId: activeWorkflowJobId })
      });
    } catch {
      /* ignore */
    }
  };

  const refreshQueue = async () => {
    const res = await fetch(`/api/v1/projects/${projectId}/synthesis/jobs`);
    if (!res.ok) return;
    const j = (await res.json()) as {
      jobs: {
        id: string;
        status: string;
        task: string;
        createdAt: string;
        completedAt: string | null;
        templateId: string | null;
        statusDetail?: string | null;
      }[];
    };
    setQueueJobs(j.jobs ?? []);
  };

  useEffect(() => {
    if (queueOpen) void refreshQueue();
  }, [queueOpen, projectId]);

  useEffect(() => {
    if (!activeWorkflowJobId) return;
    let cancelled = false;
    const tick = async () => {
      try {
        const res = await fetch(
          `/api/v1/projects/${projectId}/synthesis/job?jobId=${encodeURIComponent(
            activeWorkflowJobId
          )}`,
          { cache: "no-store" }
        );
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as {
          id: string;
          status: string;
          statusDetail?: string | null;
          outputData?: {
            workflowNodeOutputs?: Record<string, WorkflowNodeOutputEntry>;
          } | null;
        };
        if (cancelled) return;
        const w = data.outputData?.workflowNodeOutputs;
        const mergeOpts = {
          jobId: data.id,
          jobOutputData: data.outputData,
          statusDetail: data.statusDetail
        };
        if (data.status === "queued" || data.status === "running") {
          setNodes(nds =>
            mergeWorkflowJobIntoNodes(nds, w, data.status, mergeOpts)
          );
          return;
        }
        if (data.status === "completed" || data.status === "failed" || data.status === "canceled") {
          setNodes(nds =>
            mergeWorkflowJobIntoNodes(nds, w, data.status, mergeOpts)
          );
          setActiveWorkflowJobId(null);
          localStorage.setItem(lastJobStorageKey, data.id);
          if (data.status === "completed") {
            const tIds = parseTabularExportNodeIds(data.outputData);
            if (tIds.length > 0) {
              setTabularExportJobId(data.id);
              setTabularExportNodeIds(tIds);
              setTabularExportPick("");
            }
          }
        }
      } catch {
        /* ignore */
      }
    };
    void tick();
    const interval = setInterval(tick, 4000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [activeWorkflowJobId, projectId, spaceId, setNodes]);

  const updateSelectedData = (patch: Record<string, unknown>) => {
    if (!selectedId) return;
    setNodes(nds =>
      nds.map(n =>
        n.id === selectedId
          ? { ...n, data: { ...n.data, ...patch } }
          : n
      )
    );
  };

  const downloadTabularCsv = useCallback(async () => {
    if (!tabularExportJobId) return;
    const body: { jobId: string; nodeId?: string } = {
      jobId: tabularExportJobId
    };
    if (tabularExportPick) body.nodeId = tabularExportPick;
    const res = await fetch(
      `/api/v1/projects/${projectId}/synthesis/tabular-export`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      }
    );
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      alert(
        typeof (j as { error?: string }).error === "string"
          ? (j as { error: string }).error
          : `Export failed (${res.status})`
      );
      return;
    }
    const blob = await res.blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `tabular-${tabularExportJobId.slice(0, 8)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }, [projectId, tabularExportJobId, tabularExportPick]);

  const onCanvasPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const el = e.currentTarget;
      const rect = el.getBoundingClientRect();
      spotlightRef.current = {
        x: e.clientX - rect.left,
        y: e.clientY - rect.top
      };
      if (spotlightRafRef.current == null) {
        spotlightRafRef.current = requestAnimationFrame(() => {
          spotlightRafRef.current = null;
          setSpotlight({ ...spotlightRef.current });
        });
      }
    },
    []
  );

  return (
    <div
      ref={workbenchRootRef}
      onPointerEnter={() => {
        pointerInsideWorkbenchRef.current = true;
      }}
      onPointerLeave={() => {
        pointerInsideWorkbenchRef.current = false;
      }}
      className={cn(
        "flex flex-col gap-2",
        isFullscreen
          ? "h-full min-h-0 w-full flex-1 bg-background"
          : "h-[min(78vh,820px)] min-h-[480px]"
      )}
    >
      {modelCatalogHint ? (
        <div className="rounded-md border border-amber-600/35 bg-amber-500/10 px-2 py-1.5 text-[11px] text-amber-950 dark:text-amber-200">
          {modelCatalogHint}
        </div>
      ) : null}
      <div
        className={cn(
          "flex flex-wrap items-center gap-2 border-b border-border/40 pb-2",
          isFullscreen && "px-6 md:px-10"
        )}
      >
        <Button
          type="button"
          variant="default"
          size="sm"
          className="h-8 cursor-pointer text-xs hover:opacity-90 inline-flex items-center gap-1.5 disabled:opacity-50"
          disabled={Boolean(activeWorkflowJobId)}
          onClick={() => void runWorkflow()}
        >
          <Play className="h-3.5 w-3.5 shrink-0 fill-current" aria-hidden />
          Run
        </Button>
        {activeWorkflowJobId ? (
          <Button
            type="button"
            variant="destructive"
            size="sm"
            className="h-8 cursor-pointer text-xs hover:opacity-90 inline-flex items-center gap-1.5"
            onClick={() => void stopWorkflow()}
          >
            <Square className="h-3 w-3 shrink-0 fill-current" aria-hidden />
            Stop
          </Button>
        ) : null}
        <DropdownMenu>
          <DropdownMenuTrigger
            type="button"
            className={cn(
              buttonVariants({ variant: "outline", size: "sm" }),
              "h-8 cursor-pointer border-border/50 bg-card text-xs text-foreground hover:opacity-90"
            )}
          >
            Templates
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="border-border/50 bg-card max-h-[min(70vh,520px)] overflow-y-auto">
            <div className="px-2 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
              Built-in
            </div>
            {WORKBENCH_TEMPLATE_IDS.map(tid => (
              <DropdownMenuItem
                key={tid}
                className="text-xs text-foreground focus:bg-muted"
                onClick={() => applyBuiltinTemplate(tid)}
              >
                {WORKBENCH_TEMPLATE_LABELS[tid] ?? tid.replace(/-/g, " ")}
              </DropdownMenuItem>
            ))}
            {userTemplates.length > 0 ? (
              <>
                <div className="mt-1 border-t border-border/40 px-2 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                  My templates
                </div>
                {userTemplates.map(tpl => (
                  <DropdownMenuItem
                    key={tpl.id}
                    className="text-xs text-foreground focus:bg-muted"
                    onClick={() => applyUserTemplate(tpl)}
                  >
                    {tpl.name}
                  </DropdownMenuItem>
                ))}
              </>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 cursor-pointer border-border/50 bg-card text-xs hover:opacity-90"
          onClick={saveLocal}
        >
          Save
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 cursor-pointer border-border/50 bg-card text-xs hover:opacity-90"
          onClick={openSaveTemplateModal}
        >
          Save as template…
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 cursor-pointer border-border/50 bg-card text-xs hover:opacity-90"
          onClick={() => setQueueOpen(o => !o)}
        >
          Queue
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger
            type="button"
            className={cn(
              buttonVariants({ variant: "outline", size: "sm" }),
              "h-8 cursor-pointer border-border/50 bg-card text-xs text-foreground hover:opacity-90"
            )}
          >
            Export JSON
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="border-border/50 bg-card">
            <DropdownMenuItem
              className="text-xs text-foreground focus:bg-muted"
              onClick={exportFull}
            >
              Full graph (UI)
            </DropdownMenuItem>
            <DropdownMenuItem
              className="text-xs text-foreground focus:bg-muted"
              onClick={exportCompiled}
            >
              Compiled execution plan
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        {tabularExportJobId && tabularExportNodeIds.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <select
              className="h-8 max-w-[160px] rounded border border-border/50 bg-card px-2 text-[11px] text-foreground"
              value={tabularExportPick}
              onChange={e => setTabularExportPick(e.target.value)}
              aria-label="Tabular export scope"
            >
              <option value="">All tabular nodes</option>
              {tabularExportNodeIds.map(nid => {
                const nd = nodes.find(n => n.id === nid);
                const lab =
                  typeof nd?.data?.label === "string"
                    ? nd.data.label
                    : nid.slice(0, 8);
                return (
                  <option key={nid} value={nid}>
                    {lab} ({nid.slice(0, 6)}…)
                  </option>
                );
              })}
            </select>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 cursor-pointer border-border/50 bg-card text-xs hover:opacity-90"
              onClick={() => void downloadTabularCsv()}
            >
              CSV export
            </Button>
            <span className="text-[10px] text-muted-foreground">
              Last run · max 10k rows
            </span>
          </div>
        ) : null}
      </div>

      {runError && (
        <p className="text-[11px] text-red-400">{runError}</p>
      )}

      <div
        className={cn(
          "grid min-h-0 flex-1 gap-2",
          isFullscreen ? "md:grid-cols-[1fr_520px]" : "md:grid-cols-[1fr_260px]"
        )}
      >
        <div
          data-workbench-canvas
          className={cn(
            "workbench-pro-canvas relative min-h-[400px] min-h-0 flex-1 overflow-hidden rounded-md border border-border/40 bg-background",
            isPanning && "workbench-pro--panning"
          )}
          onPointerMove={onCanvasPointerMove}
        >
          <ReactFlow
            className="workbench-pro-flow h-full min-h-[400px]"
            nodes={nodes}
            edges={edges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            nodeTypes={WORKBENCH_NODE_TYPES}
            onSelectionChange={onSelectionChange}
            onNodeClick={(_, n) => setSelectedId(n.id)}
            onPaneClick={() => setSelectedId(null)}
            onPaneContextMenu={e => {
              e.preventDefault();
              setLibraryCategoryIndex(null);
              setLibraryPos({ x: e.clientX, y: e.clientY });
              setLibraryOpen(true);
            }}
            fitView
            onInit={onInit}
            onMoveStart={() => setIsPanning(true)}
            onMoveEnd={() => setIsPanning(false)}
            proOptions={{ hideAttribution: true }}
          >
            <WorkbenchSafeFlowBackground
              baseDotColor={baseDotColor}
              pointer={spotlight}
            />
            <Panel
              position="bottom-center"
              className="workbench-pro-bottom-panel-cluster m-3 box-border min-w-0 max-w-[calc(100%-1.5rem)]"
            >
              <div className="flex min-w-0 max-w-full flex-row items-end justify-center gap-2">
                <div className="shrink-0">
                  <WorkbenchCanvasToolbar
                    onOpenNodeLibrary={openLibraryAtCenter}
                    minimapVisible={minimapVisible}
                    onToggleMinimap={() => setMinimapVisible(v => !v)}
                    isFullscreen={isFullscreen}
                    onToggleFullscreen={() => void toggleFullscreen()}
                    menuPortalContainer={
                      isFullscreen ? workbenchRootRef : undefined
                    }
                  />
                </div>
                {minimapVisible ? (
                  <div className="min-h-0 min-w-0 max-w-[280px] shrink overflow-hidden">
                    <WorkbenchFlowMinimap
                      onClose={() => setMinimapVisible(false)}
                    />
                  </div>
                ) : null}
              </div>
            </Panel>
            <Panel
              position="top-left"
              className="rounded border border-border/50 bg-card/90 px-2 py-1 text-[10px] text-muted-foreground"
            >
              + below, right-click canvas, or Shift+N — add nodes
            </Panel>
          </ReactFlow>
        </div>

        <aside className="flex min-h-0 flex-col gap-2 overflow-auto rounded-md border border-border/40 bg-card/40 p-2 text-[11px]">
          <h3 className="font-semibold uppercase tracking-wide text-muted-foreground">
            Properties
          </h3>
          {!selected && (
            <p className="text-muted-foreground">Select a node to edit parameters.</p>
          )}
          {selected && (
            <div className="space-y-2">
              {selected.type?.startsWith("output.") ? (
                <WorkbenchOutputNodeProperties
                  spaceId={spaceId}
                  projectId={projectId}
                  selected={selected}
                />
              ) : (
                <div className="text-foreground/90">{selected.type}</div>
              )}
              {selected.type === "input.sessions" && (
                <SearchableChecklist
                  key={`${selected.id}-sessions`}
                  placeholder="Search interviews…"
                  items={interviews.map(iv => ({
                    id: iv.id,
                    primary: iv.title?.trim() || iv.id.slice(0, 10),
                    secondary: iv.title ? iv.id.slice(0, 12) : null
                  }))}
                  selectedIds={
                    Array.isArray((selected.data as Record<string, unknown>)?.interviewIds)
                      ? ((selected.data as Record<string, unknown>).interviewIds as string[])
                      : []
                  }
                  onChangeIds={ids => updateSelectedData({ interviewIds: ids })}
                />
              )}
              {selected.type === "input.observations" && (
                <div className="space-y-2">
                  <ObservationInputSelectAllRow
                    observations={observations}
                    selectedIds={
                      Array.isArray(
                        (selected.data as Record<string, unknown>)?.observationIds
                      )
                        ? ((selected.data as Record<string, unknown>)
                            .observationIds as string[])
                        : []
                    }
                    onChangeIds={ids =>
                      updateSelectedData({ observationIds: ids })
                    }
                  />
                  <SearchableChecklist
                    key={`${selected.id}-observations`}
                    placeholder="Search observations…"
                    items={observations.map(o => ({
                      id: o.id,
                      primary: o.name,
                      secondary: o.summary?.slice(0, 200) ?? null
                    }))}
                    selectedIds={
                      Array.isArray(
                        (selected.data as Record<string, unknown>)?.observationIds
                      )
                        ? ((selected.data as Record<string, unknown>)
                            .observationIds as string[])
                        : []
                    }
                    onChangeIds={ids =>
                      updateSelectedData({ observationIds: ids })
                    }
                  />
                </div>
              )}
              {selected.type === "input.chunks" && (
                <ChunkSessionChunkPicker
                  chunks={analysisChunks}
                  selectedChunkIds={
                    Array.isArray(
                      (selected.data as Record<string, unknown>)?.chunkIds
                    )
                      ? ((selected.data as Record<string, unknown>).chunkIds as string[])
                      : []
                  }
                  onChangeSelectedChunkIds={ids => updateSelectedData({ chunkIds: ids })}
                />
              )}
              {selected.type === "input.documents" && (
                <SearchableChecklist
                  key={`${selected.id}-documents`}
                  placeholder="Search documents…"
                  items={documents.map(d => ({
                    id: d.id,
                    primary: d.title,
                    secondary: d.kind
                  }))}
                  selectedIds={
                    Array.isArray((selected.data as Record<string, unknown>)?.documentIds)
                      ? ((selected.data as Record<string, unknown>).documentIds as string[])
                      : []
                  }
                  onChangeIds={ids => updateSelectedData({ documentIds: ids })}
                />
              )}
              {selected.type?.startsWith("input.") && (
                <div className="space-y-1">
                  <label className="block text-muted-foreground">Language</label>
                  <select
                    className="w-full rounded border border-border/50 bg-background px-2 py-1 text-[11px]"
                    value={String(
                      (selected.data as Record<string, unknown>)?.language ?? "en"
                    )}
                    onChange={e => updateSelectedData({ language: e.target.value })}
                  >
                    <option value="en">English</option>
                    <option value="hu">Hungarian</option>
                  </select>
                </div>
              )}
              {selected.type === "process.role" && (
                <div className="space-y-2">
                  <div className="space-y-1">
                    <label className="block text-muted-foreground">Persona</label>
                    <select
                      className="w-full rounded border border-border/50 bg-background px-2 py-1"
                      value={String(
                        (selected.data as any)?.persona ?? "ux_researcher"
                      )}
                      onChange={e =>
                        updateSelectedData({ persona: e.target.value })
                      }
                    >
                      <option value="ux_researcher">UX Researcher</option>
                      <option value="designer">Designer</option>
                      <option value="pm">PM</option>
                      <option value="stakeholder">Stakeholder</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="block text-muted-foreground">
                      Saved role profile (optional)
                    </label>
                    <select
                      className="w-full rounded border border-border/50 bg-background px-2 py-1"
                      value={String((selected.data as any)?.roleProfileId ?? "")}
                      onChange={e =>
                        updateSelectedData({
                          roleProfileId: e.target.value || null
                        })
                      }
                    >
                      <option value="">Use persona preset only</option>
                      {roleProfiles.map(r => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}
              {selected.type === "process.filter" && (
                <div className="space-y-2">
                  <label className="block text-muted-foreground">Keyword (line filter)</label>
                  <input
                    type="text"
                    className="w-full rounded border border-border/50 bg-background px-2 py-1"
                    placeholder="Substring match per line…"
                    value={String((selected.data as any)?.keyword ?? "")}
                    onChange={e =>
                      updateSelectedData({ keyword: e.target.value })
                    }
                  />
                  <label className="block text-muted-foreground">
                    Filter lines mentioning interview
                  </label>
                  <SearchableChecklist
                    key={`${selected.id}-filter-iv`}
                    placeholder="Search interviews…"
                    items={interviews.map(iv => ({
                      id: iv.id,
                      primary: iv.title?.trim() || iv.id.slice(0, 10),
                      secondary: iv.title ? iv.id.slice(0, 12) : null
                    }))}
                    selectedIds={
                      Array.isArray((selected.data as Record<string, unknown>)?.interviewIds)
                        ? ((selected.data as Record<string, unknown>).interviewIds as string[])
                        : []
                    }
                    onChangeIds={ids => updateSelectedData({ interviewIds: ids })}
                  />
                  <label className="block text-muted-foreground">
                    Restrict tabular rows (survey instances)
                  </label>
                  <p className="text-[10px] text-muted-foreground">
                    Keep only blocks whose{" "}
                    <code className="text-foreground/80">[survey_row:…]</code>{" "}
                    lines match these instances. Leave empty for all.
                  </p>
                  <SearchableChecklist
                    key={`${selected.id}-filter-survey`}
                    placeholder="Search survey instances…"
                    items={surveyInstances.map(s => ({
                      id: s.id,
                      primary: s.name,
                      secondary: `${s.responseCount} rows`
                    }))}
                    selectedIds={
                      Array.isArray(
                        (selected.data as Record<string, unknown>)?.surveyInstanceIds
                      )
                        ? ((selected.data as Record<string, unknown>)
                            .surveyInstanceIds as string[])
                        : []
                    }
                    onChangeIds={ids =>
                      updateSelectedData({ surveyInstanceIds: ids })
                    }
                  />
                  <label className="block text-muted-foreground">
                    Tabular row index range (optional)
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      min={0}
                      className="w-full rounded border border-border/50 bg-background px-2 py-1"
                      placeholder="min row"
                      value={
                        (selected.data as Record<string, unknown>)
                          .tabularRowIndexMin != null
                          ? String(
                              (selected.data as Record<string, unknown>)
                                .tabularRowIndexMin
                            )
                          : ""
                      }
                      onChange={e => {
                        const v = e.target.value;
                        updateSelectedData({
                          tabularRowIndexMin:
                            v === "" ? null : Math.max(0, Number(v))
                        });
                      }}
                    />
                    <input
                      type="number"
                      min={0}
                      className="w-full rounded border border-border/50 bg-background px-2 py-1"
                      placeholder="max row"
                      value={
                        (selected.data as Record<string, unknown>)
                          .tabularRowIndexMax != null
                          ? String(
                              (selected.data as Record<string, unknown>)
                                .tabularRowIndexMax
                            )
                          : ""
                      }
                      onChange={e => {
                        const v = e.target.value;
                        updateSelectedData({
                          tabularRowIndexMax:
                            v === "" ? null : Math.max(0, Number(v))
                        });
                      }}
                    />
                  </div>
                  <label className="block text-muted-foreground">Max items (char cap)</label>
                  <input
                    type="number"
                    min={1}
                    className="w-full rounded border border-border/50 bg-background px-2 py-1"
                    value={
                      (selected.data as any)?.maxItems != null
                        ? Number((selected.data as any).maxItems)
                        : ""
                    }
                    placeholder="optional"
                    onChange={e => {
                      const v = e.target.value;
                      updateSelectedData({
                        maxItems: v === "" ? null : Number(v)
                      });
                    }}
                  />
                </div>
              )}
              {selected.type === "process.llmcode" && (
                <div className="space-y-2">
                  <p className="text-[11px] text-muted-foreground">
                    Choose a reusable codebook. Manage codes and sample chunks in{" "}
                    <Link
                      href={`/spaces/${spaceId}/projects/${projectId}/processing/codebook`}
                      className="text-sky-400 underline"
                    >
                      Processing / Codebook
                    </Link>
                    .
                  </p>
                  <label className="block text-muted-foreground">Codebook</label>
                  <select
                    className="w-full rounded border border-border/50 bg-background px-2 py-1 text-[11px]"
                    value={String(
                      (selected.data as Record<string, unknown>)?.codebookId ?? ""
                    )}
                    onChange={e =>
                      updateSelectedData({ codebookId: e.target.value || null })
                    }
                  >
                    <option value="">(legacy inline/default codes)</option>
                    {codebooks.map(cb => (
                      <option key={cb.id} value={cb.id}>
                        {cb.name} ({cb.codeCount} codes, {cb.sampleCount} samples)
                      </option>
                    ))}
                  </select>
                  <label className="block text-muted-foreground">
                    Codebook adherence (how strictly the LLM sticks to existing codes)
                  </label>
                  <select
                    className="w-full rounded border border-border/50 bg-background px-2 py-1 text-[11px]"
                    value={String(
                      (selected.data as Record<string, unknown>)?.codebookAdherence ??
                        "strict"
                    )}
                    onChange={e =>
                      updateSelectedData({
                        codebookAdherence: e.target.value || "strict"
                      })
                    }
                  >
                    <option value="strict">
                      Only codebook — existing codes only
                    </option>
                    <option value="hybrid">
                      Hybrid — few codes: expand freely; many codes: reuse when it fits, new when distinct
                    </option>
                    <option value="free">
                      Free form — few codes: invent freely; many codes: prefer reuse, new codes when needed
                    </option>
                  </select>
                  <label className="block text-muted-foreground">Model (segmentation + coding)</label>
                  {models.length === 0 ? (
                    <select
                      className="w-full rounded border border-border/50 bg-background px-2 py-1 text-[11px]"
                      value={defaultModelId}
                      disabled
                    >
                      <option value={defaultModelId}>{defaultModelId}</option>
                    </select>
                  ) : (
                    <LlmModelFilterablePicker
                      models={models}
                      value={String(
                        (selected.data as Record<string, unknown>)?.modelId ??
                          defaultModelId
                      )}
                      onChange={v => updateSelectedData({ modelId: v })}
                      selectClassName="w-full rounded border border-border/50 bg-background px-2 py-1 text-[11px]"
                      filterInputClassName="text-[11px]"
                      filterPlaceholder="Filter models…"
                    />
                  )}
                  <p className="text-[10px] text-muted-foreground">
                    With a codebook, sample chunks set the target size: the segmenting pass must
                    match that scale or the run falls back to ~two-sentence slices (~230 chars,
                    bounded), cut at sentence or thought boundaries when possible. Evidence over ~26k
                    chars skips the segment LLM and uses that fallback only. Then codes are assigned
                    per chunk.
                    Wire{" "}
                    <span className="text-muted-foreground">Chunk preview</span> to inspect results. Wire{" "}
                    <span className="text-muted-foreground">Sessions</span> so each chunk links to an
                    interview. Open{" "}
                    <Link
                      href={`/spaces/${spaceId}/projects/${projectId}/analysis/coding`}
                      className="text-sky-400 underline"
                    >
                      Qualitative coding
                    </Link>{" "}
                    to view the heatmap.
                  </p>
                </div>
              )}
              {selected.type === "input.surveys" && (
                <div className="space-y-2">
                  <SearchableChecklist
                    key={`${selected.id}-surveys`}
                    placeholder="Search survey instances…"
                    items={surveyInstances.map(s => ({
                      id: s.id,
                      primary: s.name,
                      secondary: `${s.responseCount} rows${s.sourceFileName ? ` · ${s.sourceFileName}` : ""}`
                    }))}
                    selectedIds={
                      Array.isArray(
                        (selected.data as Record<string, unknown>)?.surveyInstanceIds
                      )
                        ? ((selected.data as Record<string, unknown>)
                            .surveyInstanceIds as string[])
                        : []
                    }
                    onChangeIds={ids =>
                      updateSelectedData({ surveyInstanceIds: ids })
                    }
                  />
                  <p className="text-[10px] text-muted-foreground leading-snug">
                    Rows are serialized with stable{" "}
                    <code className="text-foreground/80">[survey_row:id:index]</code>{" "}
                    markers (UTF-8 CSV with delimiter autodetect on upload). Default caps:
                    ~800 rows and ~220k characters — override below if needed.
                  </p>
                  <label className="block text-muted-foreground">Max rows in evidence</label>
                  <input
                    type="number"
                    min={1}
                    max={5000}
                    className="w-full rounded border border-border/50 bg-background px-2 py-1"
                    placeholder="800"
                    value={
                      (selected.data as Record<string, unknown>).maxTabularRows != null
                        ? String(
                            (selected.data as Record<string, unknown>).maxTabularRows
                          )
                        : ""
                    }
                    onChange={e => {
                      const v = e.target.value;
                      updateSelectedData({
                        maxTabularRows: v === "" ? null : Number(v)
                      });
                    }}
                  />
                  <label className="block text-muted-foreground">Max evidence characters</label>
                  <input
                    type="number"
                    min={10000}
                    max={500000}
                    step={1000}
                    className="w-full rounded border border-border/50 bg-background px-2 py-1"
                    placeholder="220000"
                    value={
                      (selected.data as Record<string, unknown>).maxTabularChars != null
                        ? String(
                            (selected.data as Record<string, unknown>).maxTabularChars
                          )
                        : ""
                    }
                    onChange={e => {
                      const v = e.target.value;
                      updateSelectedData({
                        maxTabularChars: v === "" ? null : Number(v)
                      });
                    }}
                  />
                  {tabularColumnUnion.length > 0 ? (
                    <div className="space-y-1">
                      <label className="block text-muted-foreground">
                        Column order (empty = saved per survey or A–Z)
                      </label>
                      <SearchableChecklist
                        key={`${selected.id}-cols`}
                        placeholder="Search columns…"
                        items={tabularColumnUnion.map(k => ({
                          id: k,
                          primary: k
                        }))}
                        selectedIds={
                          Array.isArray(
                            (selected.data as Record<string, unknown>)?.columnOrder
                          )
                            ? ((selected.data as Record<string, unknown>)
                                .columnOrder as string[])
                            : []
                        }
                        onChangeIds={ids =>
                          updateSelectedData({
                            columnOrder: tabularColumnUnion.filter(c =>
                              ids.includes(c)
                            )
                          })
                        }
                      />
                      <button
                        type="button"
                        className="text-[10px] text-sky-400 hover:underline"
                        onClick={() => {
                          const ids = Array.isArray(
                            (selected.data as Record<string, unknown>)
                              ?.surveyInstanceIds
                          )
                            ? ((selected.data as Record<string, unknown>)
                                .surveyInstanceIds as string[])
                            : [];
                          const order = Array.isArray(
                            (selected.data as Record<string, unknown>)?.columnOrder
                          )
                            ? ((selected.data as Record<string, unknown>)
                                .columnOrder as string[])
                            : [];
                          if (!ids.length || !order.length) return;
                          void (async () => {
                            for (const sid of ids) {
                              await fetch(
                                `/api/v1/projects/${projectId}/surveys/instances/${sid}`,
                                {
                                  method: "PATCH",
                                  headers: {
                                    "Content-Type": "application/json"
                                  },
                                  body: JSON.stringify({
                                    columnMapping: { columnOrder: order }
                                  })
                                }
                              );
                            }
                          })();
                        }}
                      >
                        Save column order to selected survey(s)
                      </button>
                    </div>
                  ) : null}
                </div>
              )}
              {selected.type === "engine.llm" && (
                <div className="space-y-2">
                  <div className="space-y-1">
                    <label className="block text-muted-foreground">Model</label>
                    {models.length === 0 ? (
                      <select
                        className="w-full rounded border border-border/50 bg-background px-2 py-1"
                        value={defaultModelId}
                        disabled
                      >
                        <option value={defaultModelId}>{defaultModelId}</option>
                      </select>
                    ) : (
                      <LlmModelFilterablePicker
                        models={models}
                        value={String(
                          (selected.data as Record<string, unknown>)?.modelId ??
                            defaultModelId
                        )}
                        onChange={v => updateSelectedData({ modelId: v })}
                        selectClassName="w-full rounded border border-border/50 bg-background px-2 py-1"
                        filterPlaceholder="Filter models…"
                      />
                    )}
                  </div>
                  <label className="block text-muted-foreground">Temperature</label>
                  <input
                    type="number"
                    step={0.1}
                    min={0}
                    max={2}
                    className="w-full rounded border border-border/50 bg-background px-2 py-1"
                    value={Number((selected.data as any)?.temperature ?? 0.4)}
                    onChange={e =>
                      updateSelectedData({
                        temperature: Number(e.target.value)
                      })
                    }
                  />
                  <div className="space-y-3">
                    <div className="space-y-1">
                      <label className="block text-muted-foreground">
                        Max output tokens
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={engineLlmTokenHints?.cap ?? 65536}
                        className="w-full rounded border border-border/50 bg-background px-2 py-1 font-mono text-sm tabular-nums"
                        value={Number(
                          (selected.data as Record<string, unknown>)?.maxTokens ??
                            engineLlmTokenHints?.recommended ??
                            2048
                        )}
                        onChange={e =>
                          updateSelectedData({
                            maxTokens: Number(e.target.value)
                          })
                        }
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-muted-foreground">
                        Apply preset
                      </label>
                      <select
                        className="w-full rounded border border-border/50 bg-background px-2 py-1"
                        aria-label="Apply max output tokens preset"
                        value=""
                        onChange={e => {
                          const v = e.target.value;
                          if (!v) return;
                          updateSelectedData({ maxTokens: Number(v) });
                          e.currentTarget.selectedIndex = 0;
                        }}
                      >
                        <option value="">Choose a value…</option>
                        {(engineLlmTokenHints?.presets ?? []).map(n => (
                          <option key={n} value={String(n)}>
                            {n}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  {engineLlmTokenHints ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-[10px] text-muted-foreground leading-snug">
                        Task-aware recommended {engineLlmTokenHints.recommended}{" "}
                        (profile max {engineLlmTokenHints.cap}) for{" "}
                        <span className="font-mono text-foreground/80">
                          {engineLlmTokenHints.modelId}
                        </span>
                        {engineLlmTokenHints.wiredOutputs
                          ? ` — outputs map to: ${engineLlmTokenHints.tasksSummary}.`
                          : " — no output nodes wired yet; presets cover common workflow outputs."}
                      </p>
                      <button
                        type="button"
                        className="text-[10px] text-sky-400 hover:underline"
                        onClick={() =>
                          updateSelectedData({
                            maxTokens: engineLlmTokenHints.recommended
                          })
                        }
                      >
                        Reset to recommended
                      </button>
                    </div>
                  ) : null}
                </div>
              )}
            </div>
          )}
        </aside>
      </div>

      {libraryOpen && libraryPos && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => {
            setLibraryOpen(false);
            setLibraryPos(null);
            setLibraryCategoryIndex(null);
            setLibraryQuery("");
          }}
        >
          <div
            className="flex h-[420px] w-full max-w-2xl flex-col overflow-hidden rounded-lg border border-border/55 bg-card shadow-xl"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex shrink-0 items-center justify-between border-b border-border/40 px-4 py-3">
              <h4 className="text-sm font-semibold text-foreground">Add node</h4>
              <button
                type="button"
                className="text-muted-foreground hover:text-foreground"
                onClick={() => {
                  setLibraryOpen(false);
                  setLibraryPos(null);
                  setLibraryCategoryIndex(null);
                  setLibraryQuery("");
                }}
              >
                ✕
              </button>
            </div>
            <div className="shrink-0 border-b border-border/40 px-4 py-2">
              <input
                type="search"
                value={libraryQuery}
                onChange={e => setLibraryQuery(e.target.value)}
                placeholder="Search nodes…"
                className="w-full rounded-md border border-border/40 bg-background px-2 py-1.5 text-xs text-foreground placeholder:text-muted-foreground"
                autoComplete="off"
              />
            </div>
            {/* `items-stretch` + `min-h-0` so columns get a bounded height and long lists scroll inside the modal. */}
            <div className="flex min-h-0 flex-1 flex-row items-stretch gap-0 overflow-hidden">
              <div
                className="min-h-0 w-[220px] shrink-0 overflow-y-auto border-r border-border/40 py-1"
                aria-label="Node categories"
              >
                {WORKBENCH_NODE_LIBRARY.map((section, idx) => {
                  const active = libraryCategoryIndex === idx;
                  return (
                    <button
                      key={section.title}
                      type="button"
                      className={cn(
                        "flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-sm font-medium text-foreground transition-colors",
                        active
                          ? "bg-violet-500/18 text-foreground ring-1 ring-inset ring-violet-500/35 dark:bg-violet-400/14 dark:ring-violet-400/40"
                          : "hover:bg-muted/50"
                      )}
                      onClick={() => setLibraryCategoryIndex(idx)}
                    >
                      <span>{section.title}</span>
                      <ChevronRight
                        className={cn(
                          "h-4 w-4 shrink-0 text-muted-foreground",
                          active &&
                            "text-violet-700 dark:text-violet-300"
                        )}
                        aria-hidden
                      />
                    </button>
                  );
                })}
              </div>
              <div
                className="min-h-0 min-w-[260px] max-w-md flex-1 overflow-y-auto p-3"
                role="region"
                aria-label={
                  libraryCategoryIndex != null
                    ? `${WORKBENCH_NODE_LIBRARY[libraryCategoryIndex]?.title ?? ""} node types`
                    : "Node types"
                }
              >
                {(() => {
                  const q = libraryQuery.trim().toLowerCase();
                  const category =
                    libraryCategoryIndex != null
                      ? WORKBENCH_NODE_LIBRARY[libraryCategoryIndex]
                      : null;

                  const allEntries = WORKBENCH_NODE_LIBRARY.flatMap(section =>
                    section.types.map(nt => ({
                      type: nt,
                      category: section.title,
                      label:
                        nt === "engine.llm"
                          ? "LLM engine"
                          : nt
                              .replace("input.", "")
                              .replace("process.", "")
                              .replace("output.", "")
                              .replace("engine.", "")
                    }))
                  );

                  const scopedEntries =
                    category == null
                      ? allEntries
                      : allEntries.filter(e => e.category === category.title);

                  const filtered =
                    q === ""
                      ? scopedEntries
                      : scopedEntries.filter(
                          e =>
                            e.label.toLowerCase().includes(q) ||
                            e.type.toLowerCase().includes(q)
                        );

                  if (category == null && q === "") {
                    return (
                      <p className="text-sm text-muted-foreground">
                        Select a category to see node types, or start typing to
                        search across all nodes.
                      </p>
                    );
                  }

                  if (filtered.length === 0) {
                    return (
                      <p className="text-sm text-muted-foreground">
                        No node types match “{libraryQuery.trim()}”.
                      </p>
                    );
                  }

                  const heading =
                    category == null
                      ? "All node types"
                      : category.title;

                  return (
                    <div className="flex flex-col gap-1">
                      <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                        {heading}
                      </p>
                      {filtered.map(entry => (
                        <button
                          key={`${entry.category}:${entry.type}`}
                          type="button"
                          className="rounded-md border border-border/50 bg-background/80 px-3 py-2 text-left text-xs text-foreground transition-colors hover:border-border/60 hover:bg-muted/40"
                          onClick={() =>
                            addNodeAt(entry.type, libraryPos.x, libraryPos.y)
                          }
                        >
                          <span className="block">
                            {entry.label}
                          </span>
                          {category == null && (
                            <span className="mt-0.5 block text-[10px] text-muted-foreground">
                              {entry.category}
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  );
                })()}
              </div>
            </div>
          </div>
        </div>
      )}

      {queueOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setQueueOpen(false)}
        >
          <div
            className="max-h-[70vh] w-full max-w-lg overflow-auto rounded-lg border border-border/55 bg-card p-4"
            onClick={e => e.stopPropagation()}
          >
            <h4 className="mb-2 text-sm font-semibold text-foreground">
              Recent synthesis jobs
            </h4>
            <ul className="space-y-2 text-xs text-foreground/90">
              {queueJobs.map(j => (
                <li key={j.id} className="rounded border border-border/40 p-2">
                  <div className="flex justify-between gap-2">
                    <span className="font-mono text-[10px] text-muted-foreground">
                      {j.id.slice(0, 12)}…
                    </span>
                    <span>{j.status}</span>
                  </div>
                  <div className="text-muted-foreground">
                    {j.task}
                    {j.templateId ? ` · ${j.templateId}` : ""}
                  </div>
                  {j.status === "failed" && j.statusDetail?.trim() ? (
                    <p
                      role="alert"
                      className="mt-1.5 rounded border border-rose-500/35 bg-rose-950/25 px-1.5 py-1 text-[10px] leading-snug text-rose-200/95"
                    >
                      {j.statusDetail.trim()}
                    </p>
                  ) : null}
                  <div className="mt-1 text-[10px] text-muted-foreground">
                    Started: {new Date(j.createdAt).toLocaleString()}
                    {j.completedAt
                      ? ` · Done: ${new Date(j.completedAt).toLocaleString()}`
                      : ""}
                  </div>
                  <Link
                    href={`/spaces/${spaceId}/projects/${projectId}/synthesis?jobId=${j.id}`}
                    className="text-sky-400 underline"
                  >
                    Open
                  </Link>
                </li>
              ))}
            </ul>
            {queueJobs.length === 0 && (
              <p className="text-muted-foreground">No jobs yet.</p>
            )}
          </div>
        </div>
      )}

      {saveTemplateOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setSaveTemplateOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-lg border border-border/55 bg-card p-4 shadow-lg"
            onClick={e => e.stopPropagation()}
          >
            <h4 className="mb-2 text-sm font-semibold text-foreground">
              Save as template
            </h4>
            <p className="mb-3 text-xs text-muted-foreground">
              Name this graph. It is stored in this browser for this project.
            </p>
            <label className="mb-1 block text-[11px] text-muted-foreground">
              Template name
            </label>
            <input
              className="mb-4 w-full rounded border border-border/50 bg-background px-2 py-2 text-sm text-foreground"
              value={saveTemplateName}
              onChange={e => setSaveTemplateName(e.target.value)}
              placeholder="e.g. Pilot synthesis pass"
              autoFocus
            />
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setSaveTemplateOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="default"
                size="sm"
                onClick={confirmSaveNamedTemplate}
              >
                Save
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function ProWorkbench(props: {
  spaceId: string;
  projectId: string;
  interviews: InterviewOpt[];
  roleProfiles: RoleOpt[];
  models: ModelOpt[];
  modelCatalogHint?: string | null;
  observations: ObservationOpt[];
  documents: DocumentOpt[];
  surveyInstances: SurveyInstanceOpt[];
  codebooks: CodebookOpt[];
  analysisChunks: ChunkOpt[];
}) {
  return (
    <ReactFlowProvider>
      <InnerWorkbench {...props} />
    </ReactFlowProvider>
  );
}
