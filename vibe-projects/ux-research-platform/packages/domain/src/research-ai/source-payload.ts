import { z } from "zod";

export const groundingSourceTypeSchema = z.enum([
  "chunk",
  "observation",
  "recommendation",
  "code",
  "report"
]);

export type GroundingSourceType = z.infer<typeof groundingSourceTypeSchema>;

export const provenanceStepSchema = z.object({
  entityType: z.enum([
    "chunk",
    "code",
    "observation",
    "recommendation",
    "report"
  ]),
  entityId: z.string(),
  relationship: z.string()
});

export type ProvenanceStep = z.infer<typeof provenanceStepSchema>;

export const groundingSourceSchema = z.object({
  sourceType: groundingSourceTypeSchema,
  sourceId: z.string(),
  label: z.string(),
  verbatimText: z.string().nullable().optional(),
  previewText: z.string().nullable().optional(),
  recordUrl: z.string(),
  linkedEntityIds: z.array(z.string()),
  metadata: z.object({
    projectId: z.string(),
    transcriptId: z.string().nullable().optional(),
    participantId: z.string().nullable().optional(),
    /** ISO datetime when known (e.g. chunk capturedAt) for UI meta lines */
    capturedAt: z.string().nullable().optional(),
    codeIds: z.array(z.string()).optional(),
    chunkId: z.string().nullable().optional(),
    observationId: z.string().nullable().optional(),
    recommendationId: z.string().nullable().optional()
  }),
  provenancePath: z.array(provenanceStepSchema)
});

export type GroundingSource = z.infer<typeof groundingSourceSchema>;

/** Stable ref id for linking LLM segment output back to hydrated sources (e.g. `chunk:abc`, `obs:def`). */
export const sourceRefIdSchema = z.string().min(1);
