/**
 * Resolve default and task-specific chat model ids (OpenAI-compatible local server).
 * Deprecated: `GROQ_MODEL` — use `LLM_MODEL`.
 */

let warnedGroqModel = false;

/** Default local fallback when no `LLM_MODEL` / `LLM_FALLBACK_MODEL` (Workbench + worker). */
export const DEFAULT_LLM_FALLBACK_MODEL_ID = "gemma4:e4b";

/** Local OpenAI-compat fallback when a cloud-only model id cannot run on Ollama (`LLM_FALLBACK_MODEL`). */
export function resolveLlmFallbackModelId(): string {
  return (
    process.env.LLM_FALLBACK_MODEL?.trim() || DEFAULT_LLM_FALLBACK_MODEL_ID
  );
}

/** `GOOGLE_API_KEY` / `GOOGLE_AI_API_KEY` for Gemini (Generative Language API). */
export function resolveGoogleGenerativeLanguageApiKey(): string | undefined {
  const a = process.env.GOOGLE_API_KEY?.trim();
  const b = process.env.GOOGLE_AI_API_KEY?.trim();
  return a || b;
}

export function resolvePrimaryLlmModelId(): string {
  const fromLlm = process.env.LLM_MODEL?.trim();
  if (fromLlm) return fromLlm;
  const legacy = process.env.GROQ_MODEL?.trim();
  if (legacy) {
    if (!warnedGroqModel) {
      warnedGroqModel = true;
      console.warn(
        "[ux-platform/ai] GROQ_MODEL is deprecated; set LLM_MODEL instead."
      );
    }
    return legacy;
  }
  return resolveLlmFallbackModelId();
}

/** Fast/cheap model for tight structured extraction (chunk notes, JSON repair). */
export function resolveSmallLlmModelId(): string {
  const small =
    process.env.LLM_MODEL_SMALL?.trim() ||
    process.env.LLM_MODEL_EXTRACTION?.trim();
  if (small) return small;
  return resolvePrimaryLlmModelId();
}

/** Interview pipeline: final narrative step (defaults to primary). */
export function resolveInterviewReduceModelId(): string {
  return (
    process.env.INTERVIEW_LLM_MODEL?.trim() || resolvePrimaryLlmModelId()
  );
}

/** Interview pipeline: per-chunk structured extraction (defaults to small tier). */
export function resolveInterviewChunkModelId(): string {
  return (
    process.env.INTERVIEW_CHUNK_LLM_MODEL?.trim() ||
    resolveSmallLlmModelId()
  );
}
