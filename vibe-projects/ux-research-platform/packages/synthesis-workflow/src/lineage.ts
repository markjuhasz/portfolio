import type { WorkflowExecutionPlan } from "./compile.js";
import type { PersistedWorkbenchGraph } from "./graph.js";

/**
 * Walk backward from `startNodeId` along non-role incoming edges (same evidence
 * wiring rules as engine.llm). Collect observation row ids from every
 * `input.observations` node in that subgraph.
 */
export function collectObservationIdsFromEvidenceUpstream(
  plan: WorkflowExecutionPlan,
  startNodeId: string
): string[] {
  const ids = new Set<string>();
  const seen = new Set<string>();

  function visit(nodeId: string) {
    if (seen.has(nodeId)) return;
    seen.add(nodeId);
    const node = plan.nodes[nodeId];
    if (!node) return;

    if (node.type === "input.observations") {
      const arr = node.data?.observationIds;
      if (Array.isArray(arr)) {
        for (const id of arr) {
          if (typeof id === "string" && id.trim()) ids.add(id.trim());
        }
      }
    }

    for (const inc of node.incoming) {
      if (inc.targetHandle === "role") continue;
      visit(inc.sourceId);
    }
  }

  const start = plan.nodes[startNodeId];
  if (!start) return [];
  for (const inc of start.incoming) {
    if (inc.targetHandle === "role") continue;
    visit(inc.sourceId);
  }
  return [...ids];
}

/** True if evidence upstream of `startNodeId` includes input.observations with at least one id selected. */
export function evidenceUpstreamUsesObservationInput(
  plan: WorkflowExecutionPlan,
  startNodeId: string
): boolean {
  let found = false;
  const seen = new Set<string>();

  function visit(nodeId: string) {
    if (found || seen.has(nodeId)) return;
    seen.add(nodeId);
    const node = plan.nodes[nodeId];
    if (!node) return;

    if (node.type === "input.observations") {
      const arr = node.data?.observationIds;
      if (
        Array.isArray(arr) &&
        arr.some(x => typeof x === "string" && x.trim())
      ) {
        found = true;
        return;
      }
    }

    for (const inc of node.incoming) {
      if (inc.targetHandle === "role") continue;
      visit(inc.sourceId);
    }
  }

  const start = plan.nodes[startNodeId];
  if (!start) return false;
  for (const inc of start.incoming) {
    if (inc.targetHandle === "role") continue;
    visit(inc.sourceId);
  }
  return found;
}

/** BFS backward from an output node until an engine.llm source is found (JSON outputs typically sit directly on engine.llm). */
export function findUpstreamEngineLlmNodeId(
  graph: PersistedWorkbenchGraph,
  outputNodeId: string
): string | null {
  const nodeById = new Map(graph.nodes.map(n => [n.id, n]));
  const visited = new Set<string>();
  const queue: string[] = [outputNodeId];
  while (queue.length > 0) {
    const id = queue.shift()!;
    if (visited.has(id)) continue;
    visited.add(id);
    for (const e of graph.edges) {
      if (e.target !== id) continue;
      const srcNode = nodeById.get(e.source);
      if (!srcNode) continue;
      if (srcNode.type === "engine.llm") return srcNode.id;
      queue.push(srcNode.id);
    }
  }
  return null;
}
