import OpenAI from "openai";
import {
  getChatCompletionCascade,
  getGroqChatEnvIfConfigured,
  type ChatCascadeTarget,
  type ChatCompletionEnv
} from "./chat-completion-env.js";
import { classifyModelProvider } from "./llm-openai-cascade-utils.js";

export type {
  ChatCascadeTarget,
  ChatCompletionEnv,
  ChatCompletionEnvSource,
  LlmChatProviderMode
} from "./chat-completion-env.js";

/**
 * Slash-shaped ids (`meta-llama/...`) are routed to Groq. When **`GROQ_API_KEY`** is set but the worker
 * cascade is local-only (e.g. `LLM_AUTO_CLOUD_FALLBACK` off), **prepend** Groq. When cascade already
 * includes Groq behind local (**`auto`**), **Groq-first** avoids rewriting the requested id to
 * **`LLM_FALLBACK_MODEL`** on the local hop.
 */
export function augmentOpenAiCascadeForModelId(
  base: ChatCascadeTarget[],
  modelId: string
): ChatCascadeTarget[] {
  if (classifyModelProvider(modelId.trim()) !== "groq") return base;
  const gEnv = getGroqChatEnvIfConfigured();
  if (!gEnv) return base;
  const groqFromBase = base.filter(t => t.env.source === "groq");
  const rest = base.filter(t => t.env.source !== "groq");
  if (groqFromBase.length > 0) {
    return [...groqFromBase, ...rest];
  }
  const groqTarget: ChatCascadeTarget = {
    env: gEnv,
    client: new OpenAI({ baseURL: gEnv.baseUrl, apiKey: gEnv.apiKey })
  };
  return [groqTarget, ...base];
}

export function createChatCascade(): ChatCascadeTarget[] {
  return getChatCompletionCascade().map(
    (env: ChatCompletionEnv): ChatCascadeTarget => ({
      env,
      client: new OpenAI({ baseURL: env.baseUrl, apiKey: env.apiKey })
    })
  );
}

/** First OpenAI-compat target (legacy single-client behaviour). */
export function createChatCompletionClient(): unknown | null {
  const xs = createChatCascade();
  return xs[0]?.client ?? null;
}
