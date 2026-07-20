import { isSafeLocalModeEnabled } from "./safe-local-mode.js";

export type ChatCompletionEnvSource = "ollama" | "groq";

export type ChatCompletionEnv = {
  baseUrl: string;
  apiKey: string;
  source: ChatCompletionEnvSource;
};

/** One OpenAI SDK client paired with its base URL/key (typically from `createChatCascade`). */
export type ChatCascadeTarget = { env: ChatCompletionEnv; client: unknown };

/** Default OpenAI-compatible chat target when unset: route per model in project chat (`auto`). */
export type LlmChatProviderMode = "local" | "groq" | "auto";

export function getLlmChatProvider(): LlmChatProviderMode {
  const v = process.env.LLM_CHAT_PROVIDER?.trim().toLowerCase();
  if (v === "groq" || v === "cloud") return "groq";
  if (
    v === "local" ||
    v === "ollama" ||
    v === "lmstudio" ||
    v === "lm-studio" ||
    v === "lm_studio"
  ) {
    return "local";
  }
  return "auto";
}

/** @deprecated Prefer `getLlmChatProvider() === "groq"` */
export function isLlmChatGroqMode(): boolean {
  return getLlmChatProvider() === "groq";
}

/** Local OpenAI-compatible server (`LM_SERVER_*`). */
export function getLocalLmChatEnv(): ChatCompletionEnv | null {
  const explicit = process.env.LLM_BACKEND?.toLowerCase()?.trim();
  if (explicit === "groq") {
    console.warn(
      "[ux-platform/ai] LLM_BACKEND=groq is deprecated; use LLM_CHAT_PROVIDER=groq with GROQ_API_KEY, or LM_SERVER_BASE_URL for local OpenAI-compatible chat."
    );
    return null;
  }
  const lmUrl = process.env.LM_SERVER_BASE_URL?.trim();
  if (
    explicit === "lmstudio" ||
    explicit === "lm_studio" ||
    explicit === "lm-studio" ||
    explicit === "ollama"
  ) {
    if (!lmUrl) return null;
    return {
      baseUrl: lmUrl.replace(/\/$/, ""),
      apiKey: process.env.LM_SERVER_API_KEY?.trim() || "ollama",
      source: "ollama"
    };
  }
  if (lmUrl) {
    return {
      baseUrl: lmUrl.replace(/\/$/, ""),
      apiKey: process.env.LM_SERVER_API_KEY?.trim() || "ollama",
      source: "ollama"
    };
  }
  return null;
}

/** Groq OpenAI-compatible API when `GROQ_API_KEY` is set. */
export function getGroqChatEnvIfConfigured(): ChatCompletionEnv | null {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) return null;
  const baseUrl = (
    process.env.GROQ_OPENAI_BASE_URL?.trim() || "https://api.groq.com/openai/v1"
  ).replace(/\/$/, "");
  return { baseUrl, apiKey, source: "groq" };
}

function isAutoCloudCascadeDisabled(): boolean {
  const v = process.env.LLM_AUTO_CLOUD_FALLBACK?.trim().toLowerCase();
  return v === "0" || v === "false" || v === "off" || v === "no";
}

/**
 * Ordered OpenAI-compat chat targets so worker flows can retry on the next backend.
 *
 * - `LLM_CHAT_PROVIDER=groq` → `[groq]` (or empty if no key).
 * - `local` → `[local]` (or empty).
 * - `auto` (default): when **`LM_AUTO_CLOUD_FALLBACK` is not disabled**, returns **\[local?, groq?\]**
 *   whenever both URL and **`GROQ_API_KEY`** are set (local first). If fallback is disabled, matches
 *   legacy **`getChatCompletionEnv()`**: a **single** target (local wins over Groq).
 */
export function getChatCompletionCascade(): ChatCompletionEnv[] {
  const mode = getLlmChatProvider();
  const groqOnly = (): ChatCompletionEnv[] => {
    const g = getGroqChatEnvIfConfigured();
    return g ? [g] : [];
  };
  const localOnly = (): ChatCompletionEnv[] => {
    const l = getLocalLmChatEnv();
    return l ? [l] : [];
  };
  if (mode === "groq") return groqOnly();
  if (mode === "local") return localOnly();

  const l = getLocalLmChatEnv();
  const g = getGroqChatEnvIfConfigured();
  if (isAutoCloudCascadeDisabled()) {
    const single = getChatCompletionEnv();
    return single ? [single] : [];
  }
  if (l && g) return [l, g];
  if (l) return [l];
  return g ? [g] : [];
}

/**
 * Default OpenAI-compatible client for **worker** and other callers without per-model routing.
 * - `LLM_CHAT_PROVIDER=local`: local only.
 * - `groq`: Groq only (requires key).
 * - `auto` (default): **local** if `LM_SERVER_BASE_URL` is set, else **Groq** if key.
 */
export function getChatCompletionEnv(): ChatCompletionEnv | null {
  if (isSafeLocalModeEnabled()) return null;
  const mode = getLlmChatProvider();
  if (mode === "groq") {
    const g = getGroqChatEnvIfConfigured();
    if (!g) {
      console.warn(
        "[ux-platform/ai] LLM_CHAT_PROVIDER=groq (or cloud) requires GROQ_API_KEY."
      );
    }
    return g;
  }
  if (mode === "local") {
    return getLocalLmChatEnv();
  }
  return getLocalLmChatEnv() ?? getGroqChatEnvIfConfigured() ?? null;
}

export function isChatCompletionConfigured(): boolean {
  if (isSafeLocalModeEnabled()) return false;
  return Boolean(
    getLocalLmChatEnv() ||
      getGroqChatEnvIfConfigured() ||
      process.env.GOOGLE_API_KEY?.trim() ||
      process.env.GOOGLE_AI_API_KEY?.trim()
  );
}
