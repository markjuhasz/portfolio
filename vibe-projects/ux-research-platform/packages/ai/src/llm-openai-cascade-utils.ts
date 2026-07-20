import type { ChatCompletionEnv } from "./chat-completion-env.js";
import { isGeminiGenerativeLanguageModelId } from "./gemini-chat-model.js";
import { resolveLlmFallbackModelId } from "./llm-env.js";

/** Rough classification from model id shape (routing hints; not a guarantee of hosting). */
export type ClassifiedModelProvider = "groq" | "google" | "local";

/**
 * Classify model id for OpenAI-compat cascade routing.
 * - `gemini-*` → google (handled outside Groq/Ollama cascade).
 * - Slash ids (`meta-llama/...`, `openai/...`) → groq (cloud catalogue shape).
 * - Else → local (typical Ollama `model:tag` ids).
 */
export function classifyModelProvider(modelId: string): ClassifiedModelProvider {
  const t = modelId.trim();
  if (!t) return "local";
  if (isGeminiGenerativeLanguageModelId(t)) return "google";
  if (/\//.test(t)) return "groq";
  return "local";
}

/** Ollama-style `name:tag` ids are not hosted on Groq; used to avoid swapping real Groq plain-string ids. */
function looksLikeOllamaTaggedModelId(modelId: string): boolean {
  return modelId.trim().includes(":");
}

export type ResolveLlmModelForTargetOpts = {
  /** When false, never rewrite ids (for callers that pre-normalize). Default true. */
  allowFallbackSwap?: boolean;
};

/**
 * Map requested model id to what the given OpenAI-compat backend can run.
 * - Local (`ollama`): cloud catalogue ids → `LLM_FALLBACK_MODEL` (default `gemma4:e4b`).
 * - Groq: use the model string **exactly** as in the Groq console (often `meta-llama/llama-4-scout-17b-16e-instruct` or other `org/model` ids). **Ollama-tagged** local-shaped ids (`model:tag`, contains `:`) → `LLM_CLOUD_FALLBACK_MODEL` if set, else `llama-3.1-8b-instant`. Other ids pass through unchanged.
 */
export function resolveLlmModelForTarget(
  primaryModel: string,
  env: ChatCompletionEnv,
  opts?: ResolveLlmModelForTargetOpts
): string {
  const allowSwap = opts?.allowFallbackSwap !== false;
  const kind = classifyModelProvider(primaryModel);

  if (env.source === "groq") {
    if (kind === "local" && looksLikeOllamaTaggedModelId(primaryModel)) {
      const cloud = process.env.LLM_CLOUD_FALLBACK_MODEL?.trim();
      /** Groq does not host Ollama `name:tag` ids; avoid 404s when LLM_CHAT_PROVIDER=groq with a local default id. */
      return cloud || "llama-3.1-8b-instant";
    }
    return primaryModel;
  }

  // Local OpenAI-compat (Ollama / LM Studio / vLLM)
  if (kind === "groq" && allowSwap) {
    const fb = resolveLlmFallbackModelId();
    if (fb !== primaryModel) {
      console.warn(
        `[llm-route] swap requested=${primaryModel} → fallback=${fb} reason=cloud_id_on_local`
      );
    }
    return fb;
  }

  return primaryModel;
}

/** @deprecated Use `resolveLlmModelForTarget` */
export function resolveLlmModelForTransport(
  primaryModel: string,
  env: ChatCompletionEnv
): string {
  return resolveLlmModelForTarget(primaryModel, env);
}

export function errorMessageFromUnknown(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (e && typeof e === "object") {
    const o = e as Record<string, unknown>;
    const m = o.message ?? o.error;
    if (typeof m === "string") return m;
    if (m && typeof m === "object" && "message" in m) {
      const mm = (m as { message?: unknown }).message;
      if (typeof mm === "string") return mm;
    }
    try {
      return JSON.stringify(o).slice(0, 900);
    } catch {
      return String(e);
    }
  }
  return String(e);
}

/** HTTP / transport failures where trying the next OpenAI-compat backend may help. */
export function isOpenAiCascadeRetriableTransportError(error: unknown): boolean {
  const o = error as Record<string, unknown> | undefined;
  const status = typeof o?.status === "number" ? o.status : NaN;
  const typeStr = String(o?.type ?? "");
  const msg = errorMessageFromUnknown(error).toLowerCase();

  if (status === 401 || status === 402 || status === 403 || status === 413) return false;

  if (status === 404 || status === 429 || status === 502 || status === 503 || status === 524) return true;
  if (typeStr.includes("not_found")) return true;

  if (
    /\b(no such model|not[_\s]?found|model .*not found|'not_found')\b/i.test(msg) ||
    /\b502\b|\b503\b|\b524\b/.test(msg)
  ) {
    return true;
  }

  if (/\b(authentication|incorrect api key|billing|quota exhausted)\b/.test(msg)) {
    return false;
  }

  if (
    /\beconnrefused\b|\beconnreset\b|\betimedout\b|\btimeout\b|\bfetch failed\b|\bsocket\b|\benotfound\b|\benetunreach\b|\boverload\b|running requests/.test(msg)
  ) {
    return true;
  }

  return false;
}

export function structuredFailSuggestsTransportIssue(fail: {
  error: string;
  path: string;
}): boolean {
  const blob = `${fail.error}\n${fail.path}`.toLowerCase();
  return (
    /\b404\b|\b429\b|\b502\b|\b503\b|\b524\b|\bnot_found\b|econnrefused|fetch failed|etimedout|econnreset|network error/.test(
      blob
    ) || isOpenAiCascadeRetriableTransportError(new Error(fail.error))
  );
}
