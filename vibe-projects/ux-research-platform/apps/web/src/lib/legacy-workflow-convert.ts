import type { PersistedWorkbenchGraph } from "@ux-platform/synthesis-workflow";
import { DEFAULT_SHARED_LLM_MODEL_ID } from "@ai/llm-model-registry";
import { recommendedMaxTokensForWorkflowTasks } from "@ai/llm-model-profiles";

function legacyOpenProWorkflowTasks(task: string): string[] {
  const normalizedTask = task === "extract-themes" ? "extract-observations" : task;
  if (
    normalizedTask === "extract-observations" ||
    task === "extract-themes" ||
    task === "generate-insights"
  ) {
    return ["extract-observations"];
  }
  if (
    task === "summarize-findings" ||
    task === "create-roadmap-recommendations"
  ) {
    return ["synthesis-long"];
  }
  return ["journey-steps", "synthesis-long"];
}

/** Map saved graphs from pre-observations node ids to current registry types. */
export function migratePersistedWorkbenchGraph(
  g: PersistedWorkbenchGraph
): PersistedWorkbenchGraph {
  const nodes = g.nodes.map(n => {
    const t = n.type;
    const data = { ...((n.data ?? {}) as Record<string, unknown>) };
    if (t === "input.themes") {
      if (Array.isArray(data.themeIds) && !Array.isArray(data.observationIds)) {
        data.observationIds = data.themeIds;
      }
      delete data.themeIds;
      return { ...n, type: "input.observations", data };
    }
    if (t === "input.insights") {
      if (Array.isArray(data.insightIds)) {
        data.observationIds = data.insightIds;
        delete data.insightIds;
      }
      return { ...n, type: "input.observations", data };
    }
    if (
      t === "output.themes" ||
      t === "output.insights" ||
      t === "output.highlights"
    ) {
      return { ...n, type: "output.observations", data };
    }
    if (t === "process.llmcode" && Array.isArray(data.codes) && !Array.isArray(data.codebook)) {
      data.codebook = data.codes;
      delete data.codes;
    }
    return n;
  });
  return { ...g, nodes };
}

/** Build a minimal Pro graph from the standard synthesis form (Open in Pro). */
export function legacyFormToWorkflowGraph(input: {
  interviewIds: string[];
  observationIds: string[];
  task: string;
  roleProfileId: string | null;
}): PersistedWorkbenchGraph {
  const { interviewIds, observationIds, task, roleProfileId } = input;

  const nodes: PersistedWorkbenchGraph["nodes"] = [
    {
      id: "sessions",
      type: "input.sessions",
      position: { x: 40, y: 100 },
      data: {
        label: "Sessions",
        interviewIds: [...interviewIds]
      }
    },
    {
      id: "role",
      type: "process.role",
      position: { x: 280, y: 220 },
      data: {
        label: "Role",
        persona: "ux_researcher",
        ...(roleProfileId ? { roleProfileId } : {})
      }
    },
    {
      id: "engine",
      type: "engine.llm",
      position: { x: 520, y: 140 },
      data: {
        label: "LLM Engine",
        temperature: 0.4,
        maxTokens: recommendedMaxTokensForWorkflowTasks(
          DEFAULT_SHARED_LLM_MODEL_ID,
          legacyOpenProWorkflowTasks(task)
        )
      }
    }
  ];

  const edges: PersistedWorkbenchGraph["edges"] = [
    { id: "e1", source: "sessions", target: "engine" },
    {
      id: "e2",
      source: "role",
      target: "engine",
      targetHandle: "role"
    }
  ];

  const y = 40;
  if (observationIds.length) {
    nodes.push({
      id: "ext-observations",
      type: "input.observations",
      position: { x: 40, y: y + 160 },
      data: { label: "Existing observations", observationIds: [...observationIds] }
    });
    edges.push({
      id: "eo1",
      source: "ext-observations",
      target: "engine"
    });
  }

  const out: PersistedWorkbenchGraph["nodes"] = [];
  const normalizedTask =
    task === "extract-themes" ? "extract-observations" : task;

  if (
    normalizedTask === "extract-observations" ||
    task === "extract-themes"
  ) {
    out.push({
      id: "out-obs",
      type: "output.observations",
      position: { x: 780, y: 120 },
      data: { label: "Observations" }
    });
    edges.push({ id: "o1", source: "engine", target: "out-obs" });
  } else if (task === "generate-insights") {
    out.push({
      id: "out-obs",
      type: "output.observations",
      position: { x: 780, y: 120 },
      data: { label: "Observations (insights removed)" }
    });
    edges.push({ id: "o1", source: "engine", target: "out-obs" });
  } else if (task === "summarize-findings") {
    out.push({
      id: "out-syn",
      type: "output.synthesis",
      position: { x: 780, y: 120 },
      data: { label: "Executive document" }
    });
    edges.push({ id: "o1", source: "engine", target: "out-syn" });
  } else if (task === "create-roadmap-recommendations") {
    out.push({
      id: "out-syn",
      type: "output.synthesis",
      position: { x: 780, y: 120 },
      data: { label: "Executive document" }
    });
    edges.push({ id: "o1", source: "engine", target: "out-syn" });
  } else {
    out.push(
      {
        id: "out-j",
        type: "output.journey",
        position: { x: 780, y: 80 },
        data: { label: "Journey" }
      },
      {
        id: "out-syn",
        type: "output.synthesis",
        position: { x: 780, y: 200 },
        data: { label: "Executive document" }
      }
    );
    edges.push(
      { id: "o1", source: "engine", target: "out-j" },
      { id: "o2", source: "engine", target: "out-syn" }
    );
  }

  nodes.push(...out);

  return { version: 1, nodes, edges };
}

export const HYDRATE_STORAGE_KEY = "ux-pro-workbench-hydrate";
