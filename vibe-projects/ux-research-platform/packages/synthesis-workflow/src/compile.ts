import type { PersistedWorkbenchGraph, WorkbenchEdge } from "./graph.js";
import { isRegisteredNodeType, validateEdgeWire } from "./registry.js";
import { topologicalSort } from "./topo.js";

export type ExecutionEdgeRef = {
  sourceId: string;
  sourceHandle: string;
  targetHandle: string;
};

export type ExecutionPlanNode = {
  id: string;
  type: string;
  data: Record<string, unknown>;
  incoming: ExecutionEdgeRef[];
};

/** Worker-facing DAG (Comfy “prompt” / API graph). */
export type WorkflowExecutionPlan = {
  version: 1;
  orderedNodeIds: string[];
  nodes: Record<string, ExecutionPlanNode>;
};

export type CompileResult =
  | { ok: true; plan: WorkflowExecutionPlan }
  | { ok: false; errors: string[] };

export function compileToExecutionPlan(
  graph: PersistedWorkbenchGraph
): CompileResult {
  const errors: string[] = [];
  const nodeMap = new Map(graph.nodes.map(n => [n.id, n]));

  const hasEngineLlm = graph.nodes.some(n => n.type === "engine.llm");
  const hasLlmcode = graph.nodes.some(n => n.type === "process.llmcode");
  if (!hasEngineLlm && !hasLlmcode) {
    errors.push(
      "Workflow must include at least one engine.llm node or one process.llmcode node (required for synthesis runs)."
    );
  }

  for (const n of graph.nodes) {
    if (!isRegisteredNodeType(n.type)) {
      errors.push(`Unknown node type "${n.type}" on node ${n.id}`);
    }
  }

  for (const e of graph.edges) {
    if (!nodeMap.has(e.source)) {
      errors.push(`Edge ${e.id}: missing source node ${e.source}`);
      continue;
    }
    if (!nodeMap.has(e.target)) {
      errors.push(`Edge ${e.id}: missing target node ${e.target}`);
      continue;
    }
    const st = nodeMap.get(e.source)!.type;
    const tt = nodeMap.get(e.target)!.type;
    const w = validateEdgeWire(
      st,
      e.sourceHandle ?? undefined,
      tt,
      e.targetHandle ?? undefined
    );
    if (!w.ok) errors.push(`Edge ${e.id}: ${w.message}`);
  }

  const ids = graph.nodes.map(n => n.id);
  const order = topologicalSort(
    ids,
    graph.edges.map(e => ({ source: e.source, target: e.target }))
  );
  if (!order) {
    errors.push("Graph has a cycle (topological sort failed)");
  }

  if (errors.length) return { ok: false, errors };

  const incomingByTarget = new Map<string, ExecutionEdgeRef[]>();
  const norm = (h: string | null | undefined) =>
    h == null || h === "" ? "default" : h;

  for (const e of graph.edges) {
    const list = incomingByTarget.get(e.target) ?? [];
    list.push({
      sourceId: e.source,
      sourceHandle: norm(e.sourceHandle),
      targetHandle: norm(e.targetHandle)
    });
    incomingByTarget.set(e.target, list);
  }

  const nodes: Record<string, ExecutionPlanNode> = {};
  for (const n of graph.nodes) {
    nodes[n.id] = {
      id: n.id,
      type: n.type,
      data: (n.data ?? {}) as Record<string, unknown>,
      incoming: incomingByTarget.get(n.id) ?? []
    };
  }

  return {
    ok: true,
    plan: {
      version: 1,
      orderedNodeIds: order!,
      nodes
    }
  };
}

/** Serialize execution plan for “Export compiled JSON”. */
export function executionPlanToJson(plan: WorkflowExecutionPlan): string {
  return JSON.stringify(plan, null, 2);
}

export function edgesForTarget(
  edges: WorkbenchEdge[],
  targetId: string
): WorkbenchEdge[] {
  return edges.filter(e => e.target === targetId);
}
