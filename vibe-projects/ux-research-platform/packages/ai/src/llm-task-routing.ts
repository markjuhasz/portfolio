/**
 * Task → OpenAI-compatible model id resolution for local LLM routing.
 * Prefer explicit env overrides per pipeline; fall back to tier defaults from llm-env.
 */

import {
  resolveInterviewChunkModelId,
  resolveInterviewReduceModelId,
  resolvePrimaryLlmModelId,
  resolveSmallLlmModelId
} from "./llm-env.js";

/** Logical pipeline steps used for routing and telemetry. */
export type LlmTaskKind =
  | "interview_chunk_map"
  | "interview_reduce"
  | "interview_highlights"
  | "interview_themes"
  | "speaker_segmentation"
  | "synthesis_workflow"
  | "workflow_evidence"
  | "readme_refresh"
  | "llmcode_batch"
  | "cluster_themes"
  | "evidence_selection"
  | "json_repair"
  | "default";

/** Opt-in cascade: small model then primary on failure (default off; use strict gates when persisting). */
export function cascadeLlmOnFailureEnabled(): boolean {
  const v = process.env.LLM_CASCADE_ON_FAILURE?.toLowerCase().trim();
  return v === "1" || v === "true";
}

export function resolveLlmModelForTask(kind: LlmTaskKind): string {
  switch (kind) {
    case "interview_chunk_map":
      return resolveInterviewChunkModelId();
    case "interview_reduce":
      return resolveInterviewReduceModelId();
    case "interview_highlights":
    case "interview_themes":
      return (
        process.env.INTERVIEW_ANALYSIS_LLM_MODEL?.trim() ||
        resolvePrimaryLlmModelId()
      );
    case "speaker_segmentation":
      return (
        process.env.SPEAKER_SEGMENT_LLM_MODEL?.trim() ||
        resolveSmallLlmModelId()
      );
    case "readme_refresh":
      return process.env.README_LLM_MODEL?.trim() || resolvePrimaryLlmModelId();
    case "llmcode_batch":
      return process.env.LLMCODE_LLM_MODEL?.trim() || resolvePrimaryLlmModelId();
    case "cluster_themes":
      return process.env.CLUSTER_THEMES_LLM_MODEL?.trim() || resolvePrimaryLlmModelId();
    case "evidence_selection":
    case "workflow_evidence":
      return (
        process.env.EVIDENCE_SELECTION_LLM_MODEL?.trim() ||
        resolvePrimaryLlmModelId()
      );
    case "json_repair":
      return process.env.JSON_REPAIR_LLM_MODEL?.trim() || resolveSmallLlmModelId();
    case "synthesis_workflow":
      return process.env.SYNTHESIS_LLM_MODEL?.trim() || resolvePrimaryLlmModelId();
    case "default":
    default:
      return resolvePrimaryLlmModelId();
  }
}
