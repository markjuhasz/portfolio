import {
  WORKBENCH_TEMPLATE_DEFAULT_ENGINE_MODEL_ID,
  recommendedMaxTokensForWorkflowTasks
} from "@ux-platform/ai";
import type { PersistedWorkbenchGraph } from "./graph.js";

/** WHA-20: exactly three built-in Pro Workbench presets (no `process.filter` in defaults). */
export const WORKBENCH_TEMPLATE_IDS = [
  "sessions-llmcode-chunks",
  "chunks-to-observations",
  "observations-to-recommendations"
] as const;

export type WorkbenchTemplateId = (typeof WORKBENCH_TEMPLATE_IDS)[number];

export const DEFAULT_WORKBENCH_TEMPLATE_ID: WorkbenchTemplateId =
  "sessions-llmcode-chunks";

function baseGraph(
  nodes: PersistedWorkbenchGraph["nodes"],
  edges: PersistedWorkbenchGraph["edges"]
): PersistedWorkbenchGraph {
  return { version: 1, nodes, edges };
}

/** Sessions → LLMCode → chunk output (no filter). */
const sessionsLlmcodeChunks: PersistedWorkbenchGraph = baseGraph(
  [
    {
      id: "sessions",
      type: "input.sessions",
      position: { x: 40, y: 140 },
      data: { interviewIds: [] as string[], label: "Sessions" }
    },
    {
      id: "llmcode",
      type: "process.llmcode",
      position: { x: 360, y: 140 },
      data: {
        label: "LLMCode (chunks)",
        codebookId: null,
        modelId: WORKBENCH_TEMPLATE_DEFAULT_ENGINE_MODEL_ID
      }
    },
    {
      id: "out-chunks",
      type: "output.llmcodeChunks",
      position: { x: 680, y: 140 },
      data: { label: "Chunk preview" }
    }
  ],
  [
    { id: "e1", source: "sessions", target: "llmcode" },
    { id: "e2", source: "llmcode", target: "out-chunks" }
  ]
);

/** Analysis chunks → LLM + role → observations. */
const chunksToObservations: PersistedWorkbenchGraph = baseGraph(
  [
    {
      id: "chunks",
      type: "input.chunks",
      position: { x: 40, y: 120 },
      data: { chunkIds: [] as string[], label: "Chunks" }
    },
    {
      id: "role",
      type: "process.role",
      position: { x: 280, y: 280 },
      data: { persona: "ux_researcher", label: "Role" }
    },
    {
      id: "engine",
      type: "engine.llm",
      position: { x: 520, y: 200 },
      data: {
        temperature: 0.4,
        maxTokens: recommendedMaxTokensForWorkflowTasks(
          WORKBENCH_TEMPLATE_DEFAULT_ENGINE_MODEL_ID,
          ["extract-observations"]
        ),
        label: "LLM Engine",
        modelId: WORKBENCH_TEMPLATE_DEFAULT_ENGINE_MODEL_ID
      }
    },
    {
      id: "out-observations",
      type: "output.observations",
      position: { x: 780, y: 120 },
      data: { label: "Observations" }
    }
  ],
  [
    { id: "e1", source: "chunks", target: "engine" },
    {
      id: "e2",
      source: "role",
      target: "engine",
      targetHandle: "role"
    },
    { id: "e3", source: "engine", target: "out-observations" }
  ]
);

/** Saved observations → LLM + role → recommendations. */
const observationsToRecommendations: PersistedWorkbenchGraph = baseGraph(
  [
    {
      id: "obs-in",
      type: "input.observations",
      position: { x: 40, y: 120 },
      data: { observationIds: [] as string[], label: "Observations" }
    },
    {
      id: "role",
      type: "process.role",
      position: { x: 280, y: 280 },
      data: { persona: "ux_researcher", label: "Role" }
    },
    {
      id: "engine",
      type: "engine.llm",
      position: { x: 520, y: 200 },
      data: {
        temperature: 0.4,
        maxTokens: recommendedMaxTokensForWorkflowTasks(
          WORKBENCH_TEMPLATE_DEFAULT_ENGINE_MODEL_ID,
          ["create-recommendations"]
        ),
        label: "LLM Engine",
        modelId: WORKBENCH_TEMPLATE_DEFAULT_ENGINE_MODEL_ID
      }
    },
    {
      id: "out-rec",
      type: "output.recommendations",
      position: { x: 780, y: 120 },
      data: { label: "Recommendations" }
    }
  ],
  [
    { id: "e1", source: "obs-in", target: "engine" },
    {
      id: "e2",
      source: "role",
      target: "engine",
      targetHandle: "role"
    },
    { id: "e3", source: "engine", target: "out-rec" }
  ]
);

const TEMPLATES: Record<WorkbenchTemplateId, PersistedWorkbenchGraph> = {
  "sessions-llmcode-chunks": sessionsLlmcodeChunks,
  "chunks-to-observations": chunksToObservations,
  "observations-to-recommendations": observationsToRecommendations
};

export function getWorkbenchTemplate(
  id: WorkbenchTemplateId
): PersistedWorkbenchGraph {
  const g = TEMPLATES[id];
  return {
    version: 1,
    nodes: g.nodes.map(n => ({
      ...n,
      data: n.data ? { ...n.data } : undefined
    })),
    edges: g.edges.map(e => ({ ...e }))
  };
}
