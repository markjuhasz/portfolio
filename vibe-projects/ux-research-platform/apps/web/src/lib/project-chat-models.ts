import {
  CURATED_SHARED_LLM_MODEL_IDS,
  DEFAULT_SHARED_LLM_MODEL_ID,
  getSharedLlmModels,
  resolveSharedLlmModelId,
  SHARED_LLM_MODELS
} from "@ai/llm-model-registry";

export { getSharedLlmModels, SHARED_LLM_MODELS, CURATED_SHARED_LLM_MODEL_IDS };

/** Backward-compatible alias for existing chat consumers. */
export const PROJECT_CHAT_MODELS = SHARED_LLM_MODELS;

export type ProjectChatModelId = string;

export const DEFAULT_PROJECT_CHAT_MODEL: ProjectChatModelId =
  DEFAULT_SHARED_LLM_MODEL_ID;

export function resolveProjectChatModelId(
  input: unknown,
  options?: { allowUnknownModelId?: boolean }
): ProjectChatModelId {
  return resolveSharedLlmModelId(input, options);
}
