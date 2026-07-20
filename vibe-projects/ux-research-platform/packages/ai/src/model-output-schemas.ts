import { z, type ZodTypeAny } from "zod";
import { zodToJsonSchema } from "zod-to-json-schema";
import type { JsonSchemaObject } from "./llm-output-contract.js";

/** Avoid TS2589 from `zodToJsonSchema` generic depth on complex Zod objects. */
function zodSchemaToJsonSchema(schema: ZodTypeAny, name: string): Record<string, unknown> {
  const toJson = zodToJsonSchema as unknown as (
    s: ZodTypeAny,
    o: Record<string, unknown>
  ) => Record<string, unknown>;
  return toJson(schema, {
    $refStrategy: "none",
    name
  });
}

export const interviewThemeRowSchema = z.object({
  name: z.string().min(1),
  summary: z.string(),
  confidence: z.number().min(0).max(1).optional()
});

export const interviewThemesOutputSchema = z.object({
  themes: z.array(interviewThemeRowSchema).min(0).max(20)
});

export const interviewHighlightsOutputSchema = z.object({
  quotes: z.array(z.string()).max(50)
});

export const interviewChunkNotesOutputSchema = z.object({
  facts: z.array(z.string()).default([]),
  painPoints: z.array(z.string()).default([]),
  needs: z.array(z.string()).default([]),
  quotes: z.array(z.string()).default([])
});

export const speakerTurnRowSchema = z.object({
  speaker: z.string().min(1),
  text: z.string().min(1)
});

export const speakerTurnsOutputSchema = z.object({
  turns: z.array(speakerTurnRowSchema).min(1)
});

export const clusterDraftThemeSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string(),
  observationIds: z.array(z.string()).min(1),
  confidence: z.number().min(0).max(1).optional()
});

export const clusterThemesOutputSchema = z.object({
  draftThemes: z.array(clusterDraftThemeSchema).min(0)
});

/** LLMCode batch: one row per chunk with assigned codes. */
export const llmcodeBatchResultRowSchema = z.object({
  chunkIndex: z.number().int().min(0),
  codes: z
    .array(
      z.union([
        z.string(),
        z.object({
          label: z.string().optional(),
          code: z.string().optional(),
          confidence: z.number().optional()
        })
      ])
    )
    .min(0)
});

export const llmcodeBatchOutputSchema = z.object({
  results: z.array(llmcodeBatchResultRowSchema).min(0)
});

export function speakerRoleMapOutputSchema(expectedKeys: string[]) {
  const keySet = new Set(expectedKeys.map(k => k.trim()).filter(Boolean));
  return z
    .record(z.string(), z.string())
    .superRefine((rec, ctx) => {
      for (const k of Object.keys(rec)) {
        if (!keySet.has(k)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `Unexpected key "${k}"; allowed: ${[...keySet].join(", ")}`
          });
        }
      }
      for (const req of keySet) {
        if (!(req in rec) || typeof rec[req] !== "string" || !rec[req]!.trim()) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `Missing or empty value for required key "${req}"`
          });
        }
      }
    });
}

export const interviewThemesJsonSchema = zodSchemaToJsonSchema(
  interviewThemesOutputSchema,
  "InterviewThemesOutput"
);

export const interviewHighlightsJsonSchema = zodSchemaToJsonSchema(
  interviewHighlightsOutputSchema,
  "InterviewHighlightsOutput"
);

export const interviewChunkNotesJsonSchema = zodSchemaToJsonSchema(
  interviewChunkNotesOutputSchema,
  "InterviewChunkNotesOutput"
);

export const speakerTurnsJsonSchema = zodSchemaToJsonSchema(speakerTurnsOutputSchema, "SpeakerTurnsOutput");

export const clusterThemesJsonSchema = zodSchemaToJsonSchema(clusterThemesOutputSchema, "ClusterThemesOutput");

export const llmcodeBatchJsonSchema = zodSchemaToJsonSchema(llmcodeBatchOutputSchema, "LlmcodeBatchOutput");

export function speakerRoleMapJsonSchema(expectedKeys: string[]): Record<string, unknown> {
  const props: Record<string, unknown> = {};
  for (const k of expectedKeys) {
    props[k] = { type: "string" };
  }
  return {
    type: "object",
    properties: props,
    required: [...expectedKeys],
    additionalProperties: false
  };
}

export type InterviewThemesOutput = z.infer<typeof interviewThemesOutputSchema>;
export type InterviewHighlightsOutput = z.infer<typeof interviewHighlightsOutputSchema>;
export type InterviewChunkNotesOutput = z.infer<typeof interviewChunkNotesOutputSchema>;
export type SpeakerTurnsOutput = z.infer<typeof speakerTurnsOutputSchema>;

/** --- Workbench workflow `engine.llm` JSON outputs (per-task shapes) --- */

export const observationKindEnum = z.enum([
  "behavior",
  "friction",
  "need",
  "expectation",
  "mental_model",
  "pattern"
]);

export const observationConfidenceEnum = z.enum(["low", "medium", "high"]);

export const observationEvidenceStrengthEnum = z.enum(["weak", "moderate", "strong"]);

/** Single observation row for extract-observations / extract-themes (interpretation layer). */
export const workflowObservationOutputRowSchema = z
  .object({
    id: z.string().optional(),
    title: z.string().min(8).max(140),
    statement: z.string().min(40).max(420),
    kind: observationKindEnum,
    whyItMatters: z.string().min(20).max(240),
    confidence: observationConfidenceEnum,
    evidenceStrength: observationEvidenceStrengthEnum,
    uncertainty: z.string().max(200).optional(),
    themeIds: z.array(z.string()).optional(),
    codes: z.array(z.string()).optional(),
    chunkIds: z.array(z.string()).optional(),
    highlightIds: z.array(z.string()).optional()
  })
  .superRefine((val, ctx) => {
    const nChunk = val.chunkIds?.length ?? 0;
    const nHl = val.highlightIds?.length ?? 0;
    if (nChunk === 0 && nHl === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Each observation must include at least one chunkId and/or highlightId from the evidence pack"
      });
    }
  });

export const workflowEvidenceSuggestionRowSchema = z.object({
  itemId: z.string().min(1),
  chunkIds: z.array(z.string()).optional(),
  highlightIds: z.array(z.string()).optional()
});

export const workflowExtractObservationsOutputSchema = z
  .object({
    observations: z.array(workflowObservationOutputRowSchema).optional(),
    themes: z.array(workflowObservationOutputRowSchema).optional(),
    evidenceSuggestions: z.array(workflowEvidenceSuggestionRowSchema).optional()
  })
  .passthrough()
  .superRefine((val, ctx) => {
    const nObs = val.observations?.length ?? 0;
    const nThemes = val.themes?.length ?? 0;
    if (nObs === 0 && nThemes === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Provide a non-empty observations or themes array"
      });
    }
  });

function isIaTreeNode(n: unknown, depth: number): boolean {
  if (depth > 48) return false;
  if (!n || typeof n !== "object" || Array.isArray(n)) return false;
  const o = n as Record<string, unknown>;
  if (typeof o.label !== "string" || !o.label.trim()) return false;
  if (o.children === undefined) return true;
  if (!Array.isArray(o.children)) return false;
  for (const c of o.children) {
    if (!isIaTreeNode(c, depth + 1)) return false;
  }
  return true;
}

export const workflowIaTreeOutputSchema = z
  .object({
    tree: z.unknown()
  })
  .passthrough()
  .superRefine((val, ctx) => {
    if (!isIaTreeNode(val.tree, 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Expected { "tree": { "label": string, "children"?: same[] } }'
      });
    }
  });

export const workflowJourneyStepSchema = z
  .object({
    id: z.string().optional(),
    stage: z.string(),
    userGoal: z.string().optional(),
    touchpoints: z.union([z.array(z.string()), z.string()]).optional(),
    painPoints: z.union([z.array(z.string()), z.string()]).optional(),
    opportunities: z.union([z.array(z.string()), z.string()]).optional()
  })
  .passthrough();

export const workflowJourneyOutputSchema = z
  .object({
    journey: z.array(workflowJourneyStepSchema).min(1)
  })
  .passthrough();

export const workflowPersonaRowSchema = z
  .object({
    id: z.string().optional(),
    name: z.string(),
    demographics: z.string().optional(),
    behaviors: z.string().optional(),
    goals: z.array(z.string()).optional(),
    painPoints: z.array(z.string()).optional(),
    quoteHints: z.array(z.string()).optional()
  })
  .passthrough();

export const workflowPersonasOutputSchema = z
  .object({
    personas: z.array(workflowPersonaRowSchema).min(1)
  })
  .passthrough();

/** Recommendation row for create-recommendations (action layer; observation-linked). */
export const workflowRecommendationQualityRowSchema = z
  .object({
    id: z.string().optional(),
    title: z.string().min(8).max(140),
    action: z.string().min(20).max(240),
    surface: z.string().min(3).max(120),
    goal: z.string().min(12).max(200),
    rationale: z.string().min(20).max(280),
    confidence: z.enum(["low", "medium", "high"]).optional(),
    priority: z.enum(["low", "medium", "high"]).optional(),
    effort: z.enum(["low", "medium", "high"]).optional(),
    observationIds: z.array(z.string()).max(8).optional(),
    status: z.string().max(50).optional(),
    /** Legacy / composed body for storage and older UIs */
    description: z.string().max(8000).optional()
  })
  .passthrough();

/** @deprecated use workflowRecommendationQualityRowSchema */
export const workflowRecommendationRowSchema = workflowRecommendationQualityRowSchema;

export const workflowRecommendationsOutputSchema = z
  .object({
    recommendations: z.array(workflowRecommendationRowSchema).optional(),
    roadmapItems: z.array(workflowRecommendationRowSchema).optional()
  })
  .passthrough()
  .superRefine((val, ctx) => {
    const nr = val.recommendations?.length ?? 0;
    const nm = val.roadmapItems?.length ?? 0;
    if (nr === 0 && nm === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Provide recommendations or roadmapItems array"
      });
    }
  });

export const workflowRoadmapRowSchema = z
  .object({
    id: z.string().optional(),
    title: z.string(),
    description: z.string(),
    status: z.string().optional()
  })
  .passthrough();

export const workflowRoadmapOutputSchema = z
  .object({
    roadmapItems: z.array(workflowRoadmapRowSchema).min(1)
  })
  .passthrough();

export const workflowExtractObservationsJsonSchema = zodSchemaToJsonSchema(
  workflowExtractObservationsOutputSchema,
  "WorkflowExtractObservationsOutput"
);

export const workflowIaTreeJsonSchema = zodSchemaToJsonSchema(
  workflowIaTreeOutputSchema,
  "WorkflowIaTreeOutput"
);

export const workflowJourneyJsonSchema = zodSchemaToJsonSchema(
  workflowJourneyOutputSchema,
  "WorkflowJourneyOutput"
);

export const workflowPersonasJsonSchema = zodSchemaToJsonSchema(
  workflowPersonasOutputSchema,
  "WorkflowPersonasOutput"
);

export const workflowRecommendationsJsonSchema = zodSchemaToJsonSchema(
  workflowRecommendationsOutputSchema,
  "WorkflowRecommendationsOutput"
);

export const workflowRoadmapJsonSchema = zodSchemaToJsonSchema(
  workflowRoadmapOutputSchema,
  "WorkflowRoadmapOutput"
);

export type WorkflowExtractObservationsOutput = z.infer<
  typeof workflowExtractObservationsOutputSchema
>;
export type WorkflowObservationOutputRow = z.infer<typeof workflowObservationOutputRowSchema>;
export type WorkflowJourneyOutput = z.infer<typeof workflowJourneyOutputSchema>;
export type WorkflowPersonasOutput = z.infer<typeof workflowPersonasOutputSchema>;
export type WorkflowRecommendationsOutput = z.infer<typeof workflowRecommendationsOutputSchema>;
export type WorkflowRoadmapOutput = z.infer<typeof workflowRoadmapOutputSchema>;
export type WorkflowIaTreeOutput = z.infer<typeof workflowIaTreeOutputSchema>;

/** Maps synthesis workflow task id → Zod + JSON Schema for `completeStructuredJson`. */
export function workflowStructuredSchemasForTask(task: string): {
  schema: ZodTypeAny;
  jsonSchema: JsonSchemaObject;
  schemaName: string;
} | null {
  switch (task) {
    case "extract-observations":
    case "extract-themes":
      return {
        schema: workflowExtractObservationsOutputSchema,
        jsonSchema: workflowExtractObservationsJsonSchema as JsonSchemaObject,
        schemaName: "WorkflowExtractObservationsOutput"
      };
    case "journey-steps":
      return {
        schema: workflowJourneyOutputSchema,
        jsonSchema: workflowJourneyJsonSchema as JsonSchemaObject,
        schemaName: "WorkflowJourneyOutput"
      };
    case "create-personas":
      return {
        schema: workflowPersonasOutputSchema,
        jsonSchema: workflowPersonasJsonSchema as JsonSchemaObject,
        schemaName: "WorkflowPersonasOutput"
      };
    case "create-recommendations":
      return {
        schema: workflowRecommendationsOutputSchema,
        jsonSchema: workflowRecommendationsJsonSchema as JsonSchemaObject,
        schemaName: "WorkflowRecommendationsOutput"
      };
    case "create-roadmap-items":
      return {
        schema: workflowRoadmapOutputSchema,
        jsonSchema: workflowRoadmapJsonSchema as JsonSchemaObject,
        schemaName: "WorkflowRoadmapOutput"
      };
    case "ia-tree":
      return {
        schema: workflowIaTreeOutputSchema,
        jsonSchema: workflowIaTreeJsonSchema as JsonSchemaObject,
        schemaName: "WorkflowIaTreeOutput"
      };
    default:
      return null;
  }
}
