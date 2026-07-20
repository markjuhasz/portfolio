import type { LlmTaskKind } from "./llm-task-routing.js";

/** Local-friendly token / temperature / size defaults per task (overridable via env where noted). */
export type LlmJobBudget = {
  maxTokens: number;
  temperature: number;
  /** Transcript or user text cap (chars) when applicable. */
  maxInputChars?: number;
  /** Map/reduce: chunk size in characters. */
  chunkChars?: number;
};

function nFromEnv(key: string, fallback: number): number {
  const raw = process.env[key]?.trim();
  if (!raw) return fallback;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

const DEFAULT_BUDGET = (): LlmJobBudget => ({
  maxTokens: nFromEnv("WORKER_LLM_MAX_TOKENS_DEFAULT", 2048),
  temperature: 0.25
});

const BUDGET_OVERRIDES: Partial<Record<LlmTaskKind, () => LlmJobBudget>> = {
  interview_chunk_map: () => ({
    maxTokens: nFromEnv("INTERVIEW_MAP_MAX_TOKENS", 512),
    temperature: 0.15,
    chunkChars: nFromEnv("INTERVIEW_SUMMARY_CHUNK_CHARS", 2200)
  }),
  interview_reduce: () => ({
    maxTokens: nFromEnv("INTERVIEW_REDUCE_MAX_TOKENS", 900),
    temperature: 0.25
  }),
  interview_highlights: () => ({
    maxTokens: nFromEnv("INTERVIEW_HIGHLIGHTS_MAX_TOKENS", 1024),
    temperature: 0.3,
    maxInputChars: 30_000,
    chunkChars: nFromEnv("INTERVIEW_ANALYSIS_CHUNK_CHARS", 6000)
  }),
  interview_themes: () => ({
    maxTokens: nFromEnv("INTERVIEW_THEMES_MAX_TOKENS", 1024),
    temperature: 0.3,
    maxInputChars: 30_000,
    chunkChars: nFromEnv("INTERVIEW_ANALYSIS_CHUNK_CHARS", 6000)
  }),
  speaker_segmentation: () => ({
    maxTokens: nFromEnv("SPEAKER_SEGMENT_MAX_TOKENS", 8192),
    temperature: 0.2,
    maxInputChars: 28_000
  }),
  readme_refresh: () => ({
    maxTokens: nFromEnv("README_LLM_MAX_TOKENS", 8192),
    temperature: 0.25
  }),
  evidence_selection: () => ({
    maxTokens: nFromEnv("EVIDENCE_SELECTION_MAX_TOKENS", 1200),
    temperature: 0.2
  }),
  synthesis_workflow: () => ({
    maxTokens: nFromEnv("SYNTHESIS_LLM_MAX_TOKENS", 4096),
    temperature: 0.25
  }),
  llmcode_batch: () => ({
    maxTokens: nFromEnv("LLMCODE_LLM_MAX_TOKENS", 2048),
    temperature: 0.2
  }),
  cluster_themes: () => ({
    maxTokens: nFromEnv("CLUSTER_THEMES_MAX_TOKENS", 2048),
    temperature: 0.25
  }),
  json_repair: () => ({
    maxTokens: nFromEnv("JSON_REPAIR_MAX_TOKENS", 512),
    temperature: 0.05
  }),
  workflow_evidence: () => ({
    maxTokens: nFromEnv("EVIDENCE_SELECTION_MAX_TOKENS", 1200),
    temperature: 0.2
  }),
  default: DEFAULT_BUDGET
};

export function budgetForTask(kind: LlmTaskKind): LlmJobBudget {
  const fn = BUDGET_OVERRIDES[kind] ?? DEFAULT_BUDGET;
  return fn();
}
