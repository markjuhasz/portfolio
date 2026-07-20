const BASE_SHARED_LLM_MODELS = [
  {
    id: "qwen3.5:2b",
    label: "qwen3.5:2b"
  },
  {
    id: "gemma4:e4b",
    label: "gemma4:e4b"
  }
] as const;

/** Curated ids used for “Recommended” hints in model discovery / pickers. */
export const CURATED_SHARED_LLM_MODEL_IDS: readonly string[] = BASE_SHARED_LLM_MODELS.map(
  m => m.id
);

/** First curated id — used for shipped workflow templates (not env-overridden). */
export const CURATED_DEFAULT_LLM_MODEL_ID: string = BASE_SHARED_LLM_MODELS[0].id;

/** Alias: default `modelId` baked into workbench graph templates. */
export const WORKBENCH_TEMPLATE_DEFAULT_ENGINE_MODEL_ID = CURATED_DEFAULT_LLM_MODEL_ID;

function lmChatIdFromEnv(): string | undefined {
  const fromNext = process.env.NEXT_PUBLIC_LM_CHAT_MODEL_ID?.trim();
  const fromPlain = process.env.LM_CHAT_MODEL_ID?.trim();
  return fromNext || fromPlain || undefined;
}

function showCuratedModelsEvenWhenEnvModelIsSet(): boolean {
  const raw =
    process.env.NEXT_PUBLIC_LM_CHAT_SHOW_CURATED_MODELS ??
    process.env.LM_CHAT_SHOW_CURATED_MODELS ??
    "";
  const v = String(raw).trim().toLowerCase();
  // Keep curated options visible by default so users can switch to real model ids
  // (for example `gemma4:e4b`) even when a local default model is configured.
  if (!v) return true;
  return !(v === "0" || v === "false" || v === "no" || v === "off");
}

function lmChatLabelFromEnv(lmChatId: string | undefined): string {
  if (!lmChatId) return "";
  const configuredLabel =
    process.env.NEXT_PUBLIC_LM_CHAT_LABEL?.trim() ??
    process.env.LM_CHAT_LABEL?.trim() ??
    "";
  if (!configuredLabel) return lmChatId;
  // Avoid generic labels like "Ollama local" that hide the real model id.
  if (
    /^(ollama|ollama local|lm studio|lm studio local|local)$/i.test(configuredLabel) &&
    !configuredLabel.toLowerCase().includes(lmChatId.toLowerCase())
  ) {
    return lmChatId;
  }
  return configuredLabel;
}

/**
 * Curated LLM options for project chat, synthesis UI, and Workbench Pro.
 * When `NEXT_PUBLIC_LM_CHAT_MODEL_ID` or `LM_CHAT_MODEL_ID` is set (match your server’s model id),
 * that entry is listed first and becomes the runtime default id.
 */
export function getSharedLlmModels(): { id: string; label: string }[] {
  const lmChatId = lmChatIdFromEnv();
  if (lmChatId) {
    const label = lmChatLabelFromEnv(lmChatId);
    const envEntry = {
      id: lmChatId,
      label: label || lmChatId
    };
    // Keep the env-configured model first, but still show curated ids by default.
    // This ensures model pickers expose explicit names everywhere.
    if (!showCuratedModelsEvenWhenEnvModelIsSet()) {
      return [envEntry];
    }
    const deduped = [envEntry, ...BASE_SHARED_LLM_MODELS].filter(
      (m, index, arr) => arr.findIndex(x => x.id === m.id) === index
    );
    return deduped;
  }
  return [...BASE_SHARED_LLM_MODELS];
}

export const SHARED_LLM_MODELS: readonly { id: string; label: string }[] = Object.freeze(
  getSharedLlmModels()
);

export const DEFAULT_SHARED_LLM_MODEL_ID: string = lmChatIdFromEnv() ?? BASE_SHARED_LLM_MODELS[0].id;

export function resolveSharedLlmModelId(
  input: unknown,
  options?: { allowUnknownModelId?: boolean }
): string {
  const value = typeof input === "string" ? input.trim() : "";
  if (!value) return DEFAULT_SHARED_LLM_MODEL_ID;
  if (SHARED_LLM_MODELS.some(m => m.id === value)) return value;
  if (
    options?.allowUnknownModelId &&
    /** Groq and other hosts use `org/model` paths; Ollama uses `name:tag`. */
    /^[a-zA-Z0-9_.:/-]{1,160}$/.test(value)
  ) {
    return value;
  }
  return DEFAULT_SHARED_LLM_MODEL_ID;
}

/**
 * Ids formerly remapped to {@link resolveLlmFallbackModelId} during preview churn.
 * Keep empty unless a Gemini id genuinely cannot run workflows and needs a deliberate local shim.
 */
export const LEGACY_GEMINI_WORKFLOW_MODEL_IDS = [] as const;

export function isLegacyGeminiWorkflowModelId(raw: string): boolean {
  const t = raw.trim().toLowerCase();
  return (LEGACY_GEMINI_WORKFLOW_MODEL_IDS as readonly string[]).some(
    id => id.toLowerCase() === t
  );
}
