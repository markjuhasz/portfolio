import { z } from "zod";
import { groundingSourceSchema } from "./source-payload";

export const chatAnswerSegmentTypeSchema = z.enum([
  "text",
  "quote",
  "bullets",
  "warning",
  "empty_state"
]);

export const chatAnswerSegmentSchema = z.object({
  id: z.string(),
  type: chatAnswerSegmentTypeSchema,
  content: z.string(),
  sources: z.array(groundingSourceSchema),
  confidence: z.enum(["high", "medium", "low"]).optional(),
  claimType: z
    .enum(["evidence", "insight", "recommendation", "summary"])
    .optional()
});

export type ChatAnswerSegment = z.infer<typeof chatAnswerSegmentSchema>;

export const groundedChatResponseSchema = z.object({
  answerText: z.string(),
  segments: z.array(chatAnswerSegmentSchema),
  retrieval: z.object({
    strategy: z.enum([
      "evidence_first",
      "observation_first",
      "recommendation_first",
      "mixed"
    ]),
    toolCalls: z.array(z.string())
  })
});

export type GroundedChatResponse = z.infer<typeof groundedChatResponseSchema>;

/** LLM-structured segment before resolving source refs to full GroundingSource objects. */
export const llmChatSegmentDraftSchema = z.object({
  id: z.string(),
  type: chatAnswerSegmentTypeSchema,
  content: z.string(),
  /** Keys into the retrieval bundle map (same format as SourceRefRegistry). */
  sourceRefIds: z.array(z.string()).default([]),
  confidence: z.enum(["high", "medium", "low"]).optional(),
  claimType: z
    .enum(["evidence", "insight", "recommendation", "summary"])
    .optional()
});

export const llmGroundedAnswerDraftSchema = z.object({
  answerText: z.string(),
  segments: z.array(llmChatSegmentDraftSchema)
});

export type LlmChatSegmentDraft = z.infer<typeof llmChatSegmentDraftSchema>;
export type LlmGroundedAnswerDraft = z.infer<typeof llmGroundedAnswerDraftSchema>;
