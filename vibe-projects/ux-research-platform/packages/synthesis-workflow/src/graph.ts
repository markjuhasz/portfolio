import { z } from "zod";

export const zWorkbenchEdge = z.object({
  id: z.string(),
  source: z.string(),
  target: z.string(),
  sourceHandle: z.string().nullable().optional(),
  targetHandle: z.string().nullable().optional()
});

export const zWorkbenchNode = z.object({
  id: z.string(),
  type: z.string(),
  position: z.object({ x: z.number(), y: z.number() }),
  data: z.record(z.string(), z.unknown()).optional()
});

/** Full graph persisted on `SynthesisJob.workflow` and in exports. */
export const zPersistedWorkbenchGraph = z.object({
  version: z.literal(1),
  nodes: z.array(zWorkbenchNode),
  edges: z.array(zWorkbenchEdge),
  viewport: z
    .object({ x: z.number(), y: z.number(), zoom: z.number() })
    .optional()
});

export type PersistedWorkbenchGraph = z.infer<typeof zPersistedWorkbenchGraph>;
export type WorkbenchNode = z.infer<typeof zWorkbenchNode>;
export type WorkbenchEdge = z.infer<typeof zWorkbenchEdge>;

export function parsePersistedWorkbenchGraph(
  raw: unknown
): PersistedWorkbenchGraph | null {
  const r = zPersistedWorkbenchGraph.safeParse(raw);
  return r.success ? r.data : null;
}
