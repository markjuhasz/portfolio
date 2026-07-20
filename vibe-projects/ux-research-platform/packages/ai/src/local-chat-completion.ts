import type { ChatCascadeTarget } from "./chat-completion-env.js";
import type { LlmOutputContract } from "./llm-output-contract.js";
import {
  errorMessageFromUnknown,
  isOpenAiCascadeRetriableTransportError,
  resolveLlmModelForTarget
} from "./llm-openai-cascade-utils.js";
import { clampMaxTokensToModelProfile } from "./llm-model-profiles.js";
import { useVllmStructuredOutputsExtraBody } from "./llm-server-detection.js";

export type LocalLlmChatParams = {
  model: string;
  system: string;
  user: string;
  maxTokens: number;
  temperature: number;
  signal?: AbortSignal;
  /** When true, requests `response_format: json_object` (if the server supports it). */
  responseFormatJsonObject?: boolean;
  /**
   * Preferred structured-output contract (JSON Schema, vLLM grammar, etc.).
   * When set, takes precedence over `responseFormatJsonObject` unless contract is `none`.
   */
  outputContract?: LlmOutputContract;
  /** For structured logging and metrics. */
  jobType: string;
  step?: string;
};

export type LocalLlmChatResult = {
  content: string;
  durationMs: number;
  finishReason: string | null;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
  };
};

function resolvedContract(params: LocalLlmChatParams): LlmOutputContract {
  if (params.outputContract && params.outputContract.kind !== "none") {
    return params.outputContract;
  }
  if (params.responseFormatJsonObject) {
    return { kind: "json_object" };
  }
  return { kind: "none" };
}

function buildOpenAiCompatBody(
  params: LocalLlmChatParams,
  contract: LlmOutputContract
): Record<string, unknown> {
  const messages = [
    { role: "system" as const, content: params.system },
    { role: "user" as const, content: params.user }
  ];

  const base: Record<string, unknown> = {
    model: params.model,
    messages,
    max_tokens: params.maxTokens,
    temperature: params.temperature,
    stream: false
  };

  const vllmExtra = useVllmStructuredOutputsExtraBody();
  const extraBody: Record<string, unknown> = {};

  switch (contract.kind) {
    case "none":
      break;
    case "json_object":
      base.response_format = { type: "json_object" };
      break;
    case "json_schema":
      base.response_format = {
        type: "json_schema",
        json_schema: {
          name: contract.schemaName,
          schema: contract.schema,
          ...(contract.strict ? { strict: true } : {})
        }
      };
      if (vllmExtra) {
        extraBody.structured_outputs = { json: contract.schema };
      }
      break;
    case "choice":
      if (vllmExtra) {
        extraBody.structured_outputs = { choice: contract.choices };
      }
      break;
    case "regex":
      if (vllmExtra) {
        extraBody.structured_outputs = { regex: contract.pattern };
      }
      break;
    case "grammar":
      if (vllmExtra) {
        extraBody.structured_outputs = { grammar: contract.grammar };
      }
      break;
    case "text_protocol":
      break;
    default:
      break;
  }

  if (Object.keys(extraBody).length > 0) {
    base.extra_body = extraBody;
  }

  return base;
}

/**
 * Single OpenAI-compatible chat turn with duration + finish_reason + usage logging.
 * Use from worker `llm-completion` and any direct `chat.completions.create` call sites
 * you want to standardize.
 */
export async function completeOpenAiCompatibleChat(
  client: unknown,
  params: LocalLlmChatParams
): Promise<LocalLlmChatResult> {
  const t0 = Date.now();
  const maxTokens = clampMaxTokensToModelProfile(params.model, params.maxTokens);
  const paramsClamped: LocalLlmChatParams = { ...params, maxTokens };
  const contract = resolvedContract(paramsClamped);
  const body = buildOpenAiCompatBody(paramsClamped, contract);

  const c = client as {
    chat: { completions: { create: (b: unknown, o?: unknown) => Promise<{ choices?: unknown[]; usage?: unknown }> } };
  };
  const resp = (await c.chat.completions.create(
    body as never,
    params.signal ? { signal: params.signal } : undefined
  )) as {
    choices?: Array<{ message?: { content?: string | null }; finish_reason?: string | null }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
  };
  const choice = resp.choices?.[0];
  const content = (choice?.message?.content ?? "").trim();
  const finishReason = choice?.finish_reason ?? null;
  const durationMs = Date.now() - t0;
  const validationOk = content.length > 0;
  const step = params.step ? ` step=${params.step}` : "";
  const contractTag =
    contract.kind === "none" ? "none" : contract.kind === "text_protocol" ? contract.protocol : contract.kind;
  console.info(
    `[local-llm] jobType=${paramsClamped.jobType}${step} model=${paramsClamped.model} contract=${contractTag} durationMs=${durationMs} finish_reason=${finishReason ?? "null"} validation_ok=${validationOk}`
  );
  return {
    content,
    durationMs,
    finishReason,
    usage: resp.usage
      ? {
          prompt_tokens: resp.usage.prompt_tokens,
          completion_tokens: resp.usage.completion_tokens,
          total_tokens: resp.usage.total_tokens
        }
      : undefined
  };
}

/**
 * Try each backend in order until one succeeds or a non-retriable error occurs.
 */
export async function completeOpenAiCompatibleChatWithCascade(
  targets: ChatCascadeTarget[],
  params: LocalLlmChatParams
): Promise<LocalLlmChatResult> {
  if (!targets.length) {
    console.warn("[local-llm-cascade] no targets; skipping");
    return {
      content: "",
      durationMs: 0,
      finishReason: null
    };
  }
  let lastErr: unknown;
  for (let i = 0; i < targets.length; i++) {
    const t = targets[i]!;
    const model = resolveLlmModelForTarget(params.model, t.env);
    try {
      const out = await completeOpenAiCompatibleChat(t.client, { ...params, model });
      if (targets.length > 1 && i > 0) {
        console.info(
          `[local-llm-cascade] succeeded on fallback target=${t.env.source} model=${model}`
        );
      }
      return out;
    } catch (e) {
      lastErr = e;
      if (
        i >= targets.length - 1 ||
        !isOpenAiCascadeRetriableTransportError(e)
      ) {
        throw e;
      }
      console.warn(
        `[local-llm-cascade] jobType=${params.jobType}${params.step ? ` step=${params.step}` : ""} target=${t.env.source} failed: ${errorMessageFromUnknown(e).slice(0, 280)} → trying ${targets[i + 1]?.env.source ?? "?"}`
      );
    }
  }
  throw lastErr instanceof Error
    ? lastErr
    : new Error(lastErr ? String(lastErr) : "llm_cascade_exhausted");
}
