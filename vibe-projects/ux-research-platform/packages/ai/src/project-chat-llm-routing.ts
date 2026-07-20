import type { ChatCompletionEnv } from "./chat-completion-env.js";
import {
  getGroqChatEnvIfConfigured,
  getLlmChatProvider,
  getLocalLmChatEnv
} from "./chat-completion-env.js";
import {
  isGeminiGenerativeLanguageModelId,
  normalizeGeminiModelIdForApi
} from "./gemini-chat-model.js";

export type ProjectChatLlmResolution =
  | { kind: "openai_compatible"; env: ChatCompletionEnv; modelId: string }
  | { kind: "google_gemini"; modelId: string; apiKey: string };

function googleApiKeyFromEnv(): string | undefined {
  return (
    process.env.GOOGLE_API_KEY?.trim() ||
    process.env.GOOGLE_AI_API_KEY?.trim() ||
    undefined
  );
}

/**
 * Resolves which backend should run **project chat** for a given model.
 * - `LLM_CHAT_PROVIDER=auto` (default): use `modelProvider` hint from the UI when set;
 *   otherwise prefer **local** `LM_SERVER_*`, then **Groq** if `GROQ_API_KEY` is set.
 * - `LLM_CHAT_PROVIDER=local` / `groq`: force that OpenAI-compatible target (Gemini still uses Google when applicable).
 * Gemini ids (`gemini-*`) or `modelProvider=google` use **`GOOGLE_API_KEY`** / **`GOOGLE_AI_API_KEY`**.
 */
export function resolveProjectChatLlm(
  modelId: string,
  modelProviderHint?: string | null
): ProjectChatLlmResolution | null {
  const global = getLlmChatProvider();
  const hint = modelProviderHint?.trim().toLowerCase() ?? "";
  const gKey = googleApiKeyFromEnv();
  const wantsGemini = Boolean(gKey && isGeminiGenerativeLanguageModelId(modelId));

  if (wantsGemini) {
    if (!gKey) return null;
    return {
      kind: "google_gemini",
      modelId: normalizeGeminiModelIdForApi(modelId),
      apiKey: gKey
    };
  }

  if (global === "groq") {
    const g = getGroqChatEnvIfConfigured();
    return g ? { kind: "openai_compatible", env: g, modelId } : null;
  }

  if (global === "local") {
    const l = getLocalLmChatEnv();
    return l ? { kind: "openai_compatible", env: l, modelId } : null;
  }

  // auto — route by catalog row / hint, else local then Groq
  if (hint === "groq") {
    const groq = getGroqChatEnvIfConfigured();
    if (groq) return { kind: "openai_compatible", env: groq, modelId };
    const loc = getLocalLmChatEnv();
    return loc ? { kind: "openai_compatible", env: loc, modelId } : null;
  }

  if (
    hint === "ollama" ||
    hint === "openai_compatible" ||
    hint === "curated" ||
    !hint
  ) {
    const loc = getLocalLmChatEnv();
    if (loc) return { kind: "openai_compatible", env: loc, modelId };
    const groq = getGroqChatEnvIfConfigured();
    return groq ? { kind: "openai_compatible", env: groq, modelId } : null;
  }

  const loc = getLocalLmChatEnv();
  if (loc) return { kind: "openai_compatible", env: loc, modelId };
  const groq = getGroqChatEnvIfConfigured();
  return groq ? { kind: "openai_compatible", env: groq, modelId } : null;
}
