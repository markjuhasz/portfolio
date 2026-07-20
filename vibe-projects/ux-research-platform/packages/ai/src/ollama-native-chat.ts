import type { LocalLlmChatResult } from "./local-chat-completion.js";
import { clampMaxTokensToModelProfile } from "./llm-model-profiles.js";

type OllamaChatResponse = {
  message?: { content?: string; role?: string };
  eval_count?: number;
  done?: boolean;
};

/**
 * POST Ollama `/api/chat` with optional JSON Schema `format` (structured outputs).
 * @see https://docs.ollama.com/capabilities/structured-outputs
 */
export async function ollamaNativeChatCompletion(params: {
  apiRoot: string;
  apiKey?: string;
  model: string;
  system: string;
  user: string;
  maxTokens: number;
  temperature: number;
  signal?: AbortSignal;
  /** JSON Schema object, or `"json"` for generic valid JSON only. */
  format: Record<string, unknown> | "json";
  jobType: string;
  step?: string;
}): Promise<LocalLlmChatResult> {
  const t0 = Date.now();
  const maxTokens = clampMaxTokensToModelProfile(params.model, params.maxTokens);
  const url = `${params.apiRoot.replace(/\/$/, "")}/api/chat`;
  const headers: Record<string, string> = {
    "Content-Type": "application/json"
  };
  const key = params.apiKey?.trim();
  if (key && key !== "ollama") {
    headers.Authorization = `Bearer ${key}`;
  }

  const body = {
    model: params.model,
    stream: false,
    messages: [
      { role: "system" as const, content: params.system },
      { role: "user" as const, content: params.user }
    ],
    format: params.format,
    options: {
      temperature: params.temperature,
      num_predict: maxTokens
    }
  };

  const resp = await fetch(url, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
    signal: params.signal
  });

  const text = await resp.text();
  if (!resp.ok) {
    throw new Error(`ollama /api/chat ${resp.status}: ${text.slice(0, 400)}`);
  }

  let data: OllamaChatResponse;
  try {
    data = JSON.parse(text) as OllamaChatResponse;
  } catch {
    throw new Error(`ollama /api/chat: invalid JSON body: ${text.slice(0, 200)}`);
  }

  const content = (data.message?.content ?? "").trim();
  const durationMs = Date.now() - t0;
  const step = params.step ? ` step=${params.step}` : "";
  console.info(
    `[ollama-native] jobType=${params.jobType}${step} model=${params.model} durationMs=${durationMs} validation_ok=${content.length > 0}`
  );

  return {
    content,
    durationMs,
    finishReason: data.done === false ? "length" : "stop",
    usage: undefined
  };
}
