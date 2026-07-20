import { z } from "zod";
import { groundingSourceSchema } from "./source-payload";

export const researchAiEnvelopeFields = {
  warnings: z.array(z.string()).optional()
};

export const searchChunksInputSchema = z.object({
  projectId: z.string(),
  query: z.string(),
  limit: z.number().int().min(1).max(100).optional().default(20),
  interviewId: z.string().optional(),
  participantId: z.string().optional(),
  transcriptId: z.string().optional(),
  codeIds: z.array(z.string()).optional()
});

export const searchChunksResultSchema = z.object({
  entity: z.array(
    z.object({
      chunkId: z.string().nullable(),
      embeddingId: z.string().optional(),
      sourceType: z.string(),
      sourceId: z.string(),
      score: z.number().optional(),
      text: z.string()
    })
  ),
  linkedSources: z.array(groundingSourceSchema),
  provenance: z.array(z.record(z.unknown())).optional(),
  display: z.record(z.unknown()).optional(),
  warnings: z.array(z.string()).optional()
});

export const getObservationEvidenceResultSchema = z.object({
  entity: z.object({
    observation: z.record(z.unknown()),
    chunkIds: z.array(z.string())
  }),
  linkedSources: z.array(groundingSourceSchema),
  provenance: z.array(z.record(z.unknown())).optional(),
  warnings: z.array(z.string()).optional()
});

export const getRecommendationChainResultSchema = z.object({
  entity: z.object({
    recommendation: z.record(z.unknown()),
    observations: z.array(z.record(z.unknown())),
    chunks: z.array(z.record(z.unknown()))
  }),
  linkedSources: z.array(groundingSourceSchema),
  provenance: z.array(z.record(z.unknown())).optional(),
  warnings: z.array(z.string()).optional()
});

export const getInsightBundleInputSchema = z.object({
  projectId: z.string(),
  query: z.string(),
  limit: z.number().int().min(1).max(50).optional().default(12)
});

export const getInsightBundleResultSchema = z.object({
  entity: z.object({
    chunks: z.array(z.record(z.unknown())),
    observations: z.array(z.record(z.unknown())),
    recommendations: z.array(z.record(z.unknown()))
  }),
  linkedSources: z.array(groundingSourceSchema),
  warnings: z.array(z.string()).optional()
});

export const exportEvidenceBundleInputSchema = z.object({
  projectId: z.string(),
  entityIds: z.array(
    z.object({
      kind: z.enum(["chunk", "observation", "recommendation"]),
      id: z.string()
    })
  )
});

export const exportEvidenceBundleResultSchema = z.object({
  entity: z.object({
    bundle: z.array(
      z.object({
        kind: z.string(),
        id: z.string(),
        payload: z.record(z.unknown())
      })
    )
  }),
  linkedSources: z.array(groundingSourceSchema),
  warnings: z.array(z.string()).optional()
});
