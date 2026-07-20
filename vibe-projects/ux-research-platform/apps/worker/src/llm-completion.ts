import { GoogleGenerativeAI } from "@google/generative-ai";
import {
  augmentOpenAiCascadeForModelId,
  clampMaxTokensToModelProfile,
  classifyModelProvider,
  completeOpenAiCompatibleChat,
  completeOpenAiCompatibleChatWithCascade,
  getGroqChatEnvIfConfigured,
  isLegacyGeminiWorkflowModelId,
  resolveGoogleGenerativeLanguageApiKey,
  resolveLlmFallbackModelId
} from "@ux-platform/ai";
import type { ChatCascadeTarget, LlmOutputContract } from "@ux-platform/ai";
import { sleepMs } from "./util.js";

let workerOpenAiCascade: ChatCascadeTarget[] = [];

/**
 * Registers OpenAI-compat backends for workflows (typically `createChatCascade()` from the worker bootstrap).
 */
export function registerWorkerOpenAiCascade(cascade: ChatCascadeTarget[]): void {
  workerOpenAiCascade = Array.isArray(cascade) ? cascade : [];
}

export function getRegisteredWorkerOpenAiCascade(): ChatCascadeTarget[] {
  return workerOpenAiCascade;
}

/** Strip optional `models/` prefix from Generative Language API-style ids. */
function normalizeGenerativeLanguageModelId(modelId: string): string {
  const t = modelId.trim();
  return /^models\//i.test(t) ? t.replace(/^models\//i, "").trim() : t;
}

/** Gemini chat models use the Generative Language API; IDs start with `gemini-`. */
export function isGeminiModel(modelId: string): boolean {
  return normalizeGenerativeLanguageModelId(modelId)
    .toLowerCase()
    .startsWith("gemini-");
}

/**
 * Maps deprecated Gemini ids (see `LEGACY_GEMINI_WORKFLOW_MODEL_IDS`) and unreachable
 * cloud ids (no Google / Groq credentials) to `LLM_FALLBACK_MODEL` (default `gemma4:e4b`).
 */
export function effectiveWorkflowModelId(modelId: string): string {
  const t = normalizeGenerativeLanguageModelId(modelId);
  if (isLegacyGeminiWorkflowModelId(t)) {
    return resolveLlmFallbackModelId();
  }

  const kind = classifyModelProvider(t);
  const googleKey = resolveGoogleGenerativeLanguageApiKey();
  if (kind === "google" && !googleKey) {
    console.warn(
      `[llm-route] workflow model ${t} requires GOOGLE_API_KEY or GOOGLE_AI_API_KEY; using ${resolveLlmFallbackModelId()}`
    );
    return resolveLlmFallbackModelId();
  }

  const groqReady = Boolean(getGroqChatEnvIfConfigured());
  if (kind === "groq" && !groqReady) {
    console.warn(
      `[llm-route] workflow cloud model ${t} requires GROQ_API_KEY; using ${resolveLlmFallbackModelId()}`
    );
    return resolveLlmFallbackModelId();
  }

  return t;
}

/**
 * Cascade for workflows and jobs that honor **`effectiveWorkflowModelId`**: Groq-shaped ids prefer
 * Groq when **`GROQ_API_KEY`** is set, even if the registered cascade is local-only (`LLM_AUTO_CLOUD_FALLBACK`).
 */
export function openAiCascadeForWorkflowModel(rawModelId: string): ChatCascadeTarget[] {
  const m = effectiveWorkflowModelId(rawModelId);
  return augmentOpenAiCascadeForModelId(workerOpenAiCascade, m);
}

export function isWorkflowLlmConfigured(
  openaiClient: unknown | null,
  googleApiKey: string | undefined,
  modelId: string
): boolean {
  const m = effectiveWorkflowModelId(modelId);
  if (isGeminiModel(m)) {
    return typeof googleApiKey === "string" && googleApiKey.trim().length > 0;
  }
  if (classifyModelProvider(m) === "groq" && getGroqChatEnvIfConfigured()) {
    return true;
  }
  if (workerOpenAiCascade.length > 0) return true;
  return openaiClient != null;
}

async function openaiCompatibleChat(
  client: unknown,
  model: string,
  system: string,
  user: string,
  maxTokens: number,
  temperature: number,
  signal: AbortSignal | undefined,
  llmOpts?: {
    outputContract?: LlmOutputContract;
    responseFormatJsonObject?: boolean;
    jobType?: string;
    step?: string;
  }
): Promise<string> {
  const { content } = await completeOpenAiCompatibleChat(client, {
    model,
    system,
    user,
    maxTokens,
    temperature,
    signal,
    jobType: llmOpts?.jobType ?? "workflow",
    step: llmOpts?.step ?? "openai_compatible_chat",
    ...(llmOpts?.outputContract ? { outputContract: llmOpts.outputContract } : {}),
    ...(llmOpts?.responseFormatJsonObject ? { responseFormatJsonObject: true } : {})
  });
  return content;
}

/** Parse Gemini 429 RetryInfo when present (e.g. "40s"). */
function gemini429SuggestedWaitMs(err: unknown): number {
  if (!err || typeof err !== "object") return 45_000;
  const e = err as Record<string, unknown>;
  if (e.status !== 429 && e.statusText !== "Too Many Requests") return 45_000;
  const details = e.errorDetails;
  if (!Array.isArray(details)) return 45_000;
  for (const d of details) {
    if (!d || typeof d !== "object") continue;
    const o = d as Record<string, unknown>;
    const t = String(o["@type"] ?? "");
    if (!t.includes("RetryInfo")) continue;
    const rd = o.retryDelay;
    if (typeof rd === "string") {
      const m = /^(\d+)/.exec(rd);
      if (m) return (parseInt(m[1]!, 10) + 2) * 1000;
    }
  }
  return 45_000;
}

function isGeminiRateLimitError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as Record<string, unknown>;
  return e.status === 429 || String(e.statusText ?? "").includes("Too Many Requests");
}

async function geminiChat(
  apiKey: string,
  model: string,
  system: string,
  user: string,
  maxTokens: number,
  temperature: number,
  signal?: AbortSignal
): Promise<string> {
  const genAI = new GoogleGenerativeAI(apiKey);
  const m = genAI.getGenerativeModel({
    model,
    systemInstruction: system,
    generationConfig: {
      maxOutputTokens: maxTokens,
      temperature
    }
  });
  let lastErr: unknown;
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      if (signal?.aborted) {
        throw new DOMException("Aborted", "AbortError");
      }
      const result = await m.generateContent(
        user,
        signal ? { signal } : undefined
      );
      return result.response.text().trim();
    } catch (e) {
      lastErr = e;
      if (signal?.aborted || (e as { name?: string }).name === "AbortError") {
        throw e;
      }
      if (isGeminiRateLimitError(e) && attempt < 5) {
        const wait = gemini429SuggestedWaitMs(e);
        console.warn(
          `[llm] Gemini 429; retry ${attempt + 1}/5 after ${Math.round(wait / 1000)}s`
        );
        await sleepMs(wait);
        continue;
      }
      throw e;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

/**
 * OpenAI-compatible local backend or Gemini, depending on `model` id.
 */
export async function chatCompletionWorkflow(opts: {
  openaiClient: unknown | null;
  /** Overrides registered worker cascade for this call. */
  openaiCascade?: ChatCascadeTarget[];
  googleApiKey: string | undefined;
  model: string;
  system: string;
  user: string;
  maxTokens: number;
  temperature: number;
  /** When set (e.g. from `runWithLlmTimeout`), the HTTP call is cancelled on timeout. */
  signal?: AbortSignal;
  outputContract?: LlmOutputContract;
  responseFormatJsonObject?: boolean;
  jobType?: string;
  step?: string;
}): Promise<string> {
  const {
    openaiClient,
    openaiCascade: cascadeOpt,
    googleApiKey,
    model: rawModel,
    system,
    user,
    maxTokens,
    temperature,
    signal,
    outputContract,
    responseFormatJsonObject,
    jobType,
    step
  } = opts;

  const model = effectiveWorkflowModelId(rawModel);
  const cappedMaxTokens = clampMaxTokensToModelProfile(model, maxTokens);

  if (isGeminiModel(model)) {
    const key = googleApiKey?.trim();
    if (!key) {
      throw new Error(
        "Set GOOGLE_API_KEY or GOOGLE_AI_API_KEY for Gemini models."
      );
    }
    return geminiChat(key, model, system, user, cappedMaxTokens, temperature, signal);
  }

  const baseCascade =
    cascadeOpt?.length ? cascadeOpt : workerOpenAiCascade;
  const cascadeTargets = augmentOpenAiCascadeForModelId(baseCascade, model);

  const llmCallParams = {
    model,
    system,
    user,
    maxTokens: cappedMaxTokens,
    temperature,
    signal,
    jobType: jobType ?? "workflow",
    step: step ?? "openai_compatible_chat",
    ...(outputContract ? { outputContract } : {}),
    ...(responseFormatJsonObject ? { responseFormatJsonObject: true } : {})
  };

  if (cascadeTargets.length > 0) {
    const { content } = await completeOpenAiCompatibleChatWithCascade(
      cascadeTargets,
      llmCallParams
    );
    return content;
  }

  if (!openaiClient) {
    throw new Error(
      "Configure LM_SERVER_BASE_URL / GROQ_API_KEY (auto cascade) or set LLM_CHAT_PROVIDER for non-Gemini models."
    );
  }

  return openaiCompatibleChat(
    openaiClient,
    model,
    system,
    user,
    cappedMaxTokens,
    temperature,
    signal,
    { outputContract, responseFormatJsonObject, jobType, step }
  );
}
