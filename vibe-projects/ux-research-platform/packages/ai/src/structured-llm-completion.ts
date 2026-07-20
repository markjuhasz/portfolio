import type { ZodType } from "zod";
import type { ChatCascadeTarget, ChatCompletionEnv } from "./chat-completion-env.js";
import { getGroqChatEnvIfConfigured, getLocalLmChatEnv } from "./chat-completion-env.js";
import { parseJsonLooseLogged } from "./json-llm.js";
import type { JsonSchemaObject, LlmOutputContract } from "./llm-output-contract.js";
import {
  resolveLlmModelForTarget,
  structuredFailSuggestsTransportIssue
} from "./llm-openai-cascade-utils.js";
import {
  isLikelyUnsupportedStructuredOutputError,
  openAiCompatibleBaseToOllamaApiRoot,
  shouldUseOllamaNativeStructured
} from "./llm-server-detection.js";
import { completeOpenAiCompatibleChat, type LocalLlmChatParams } from "./local-chat-completion.js";
import { ollamaNativeChatCompletion } from "./ollama-native-chat.js";

export type StructuredJsonOk<T> = {
  ok: true;
  data: T;
  raw: string;
  /** Which transport succeeded: ollama_native | openai_json_schema | openai_json_object | openai_plain */
  path: string;
};

export type StructuredJsonFail = {
  ok: false;
  raw: string;
  error: string;
  path: string;
};

export type StructuredJsonResult<T> = StructuredJsonOk<T> | StructuredJsonFail;

export type CompleteStructuredJsonParams<T> = Omit<
  LocalLlmChatParams,
  "responseFormatJsonObject" | "outputContract"
> & {
  baseUrl: string;
  apiKey?: string;
  schema: ZodType<T>;
  jsonSchema: JsonSchemaObject;
  schemaName: string;
  /**
   * When true (default), sends OpenAI-style `strict` on json_schema requests.
   * Set false if your server rejects strict mode.
   */
  strictJsonSchema?: boolean;
  /** Label for parse/validation logs (e.g. interview_themes). */
  taskLabel: string;
  /**
   * Optional repair pass: given invalid raw text, return fixed JSON text or null.
   */
  repair?: (args: { raw: string; client: unknown; model: string }) => Promise<string | null>;
};

function logValidationFailed(taskLabel: string, issues: string, path: string): void {
  console.warn(`[structured-llm] validation_failed task=${taskLabel} path=${path}`, issues);
}

function tryParseAndValidate<T>(
  raw: string,
  schema: ZodType<T>,
  taskLabel: string
): { ok: true; data: T } | { ok: false; error: string } {
  const parsed = parseJsonLooseLogged<unknown>(raw, taskLabel);
  if (!parsed.ok) {
    return { ok: false, error: parsed.error };
  }
  const v = schema.safeParse(parsed.value);
  if (!v.success) {
    return {
      ok: false,
      error: v.error.issues.map(i => `${i.path.join(".")}: ${i.message}`).join("; ")
    };
  }
  return { ok: true, data: v.data };
}

function inferTransportEnvFromBaseUrl(baseUrl: string): ChatCompletionEnv | null {
  const n = baseUrl.replace(/\/$/, "");
  const g = getGroqChatEnvIfConfigured();
  if (g && n === g.baseUrl.replace(/\/$/, "")) return g;
  const l = getLocalLmChatEnv();
  if (l && n === l.baseUrl.replace(/\/$/, "")) return l;
  return null;
}

async function callOpenAiCompatStructured(
  client: unknown,
  params: CompleteStructuredJsonParams<unknown>,
  contract: LlmOutputContract
): Promise<{ content: string; path: string }> {
  const env = inferTransportEnvFromBaseUrl(params.baseUrl);
  const model = env ? resolveLlmModelForTarget(params.model, env) : params.model;
  const out = await completeOpenAiCompatibleChat(client, {
    model,
    system: params.system,
    user: params.user,
    maxTokens: params.maxTokens,
    temperature: params.temperature,
    signal: params.signal,
    jobType: params.jobType,
    step: params.step,
    outputContract: contract
  });
  const path =
    contract.kind === "json_schema"
      ? "openai_json_schema"
      : contract.kind === "json_object"
        ? "openai_json_object"
        : "openai_plain";
  return { content: out.content ?? "", path };
}

/**
 * High-level structured JSON extraction: constrained decoding when available,
 * parse + Zod validation, bounded retries, optional repair.
 */
export async function completeStructuredJson<T>(
  client: unknown,
  params: CompleteStructuredJsonParams<T>
): Promise<StructuredJsonResult<T>> {
  const {
    baseUrl,
    apiKey,
    schema,
    jsonSchema,
    schemaName,
    strictJsonSchema,
    taskLabel,
    repair,
    ...rest
  } = params;

  const useStrictSchema = strictJsonSchema !== false;

  const schemaContract: LlmOutputContract = {
    kind: "json_schema",
    schemaName,
    schema: jsonSchema,
    strict: useStrictSchema
  };

  const extractionTemp = Math.min(rest.temperature, 0.3);

  type Attempt = {
    label: string;
    user: string;
    temp: number;
    contract: LlmOutputContract;
    transport: "ollama_native" | "openai_compat";
  };

  const attempts: Attempt[] = [];

  const root = openAiCompatibleBaseToOllamaApiRoot(baseUrl);
  if (root && shouldUseOllamaNativeStructured(baseUrl)) {
    attempts.push({
      label: "ollama_schema",
      user: rest.user,
      temp: Math.min(extractionTemp, 0.05),
      contract: schemaContract,
      transport: "ollama_native"
    });
  }

  attempts.push({
    label: "openai_schema",
    user: rest.user,
    temp: extractionTemp,
    contract: schemaContract,
    transport: "openai_compat"
  });

  attempts.push({
    label: "openai_json_object",
    user: rest.user,
    temp: extractionTemp,
    contract: { kind: "json_object" },
    transport: "openai_compat"
  });

  attempts.push({
    label: "openai_plain_retry",
    user: `${rest.user}\n\n(Output: single JSON value only; no markdown fences; no commentary.)`,
    temp: 0.05,
    contract: { kind: "none" },
    transport: "openai_compat"
  });

  let lastRaw = "";
  let lastPath = "none";
  let lastError = "";

  for (const att of attempts) {
    try {
      let raw = "";
      let path = "";
      if (att.transport === "ollama_native" && root) {
        const r = await ollamaNativeChatCompletion({
          apiRoot: root,
          apiKey,
          model: rest.model,
          system: rest.system,
          user: att.user,
          maxTokens: rest.maxTokens,
          temperature: att.temp,
          signal: rest.signal,
          format: jsonSchema as Record<string, unknown>,
          jobType: rest.jobType,
          step: rest.step ? `${rest.step}:${att.label}` : att.label
        });
        raw = r.content;
        path = "ollama_native";
      } else {
        const r = await callOpenAiCompatStructured(
          client,
          { ...params, user: att.user, temperature: att.temp } as CompleteStructuredJsonParams<T>,
          att.contract
        );
        raw = r.content;
        path = r.path;
      }

      lastRaw = raw;
      lastPath = path;

      const v = tryParseAndValidate(raw, schema, taskLabel);
      if (v.ok) {
        return { ok: true, data: v.data, raw, path };
      }
      lastError = v.error;
      logValidationFailed(taskLabel, v.error, path);
    } catch (e) {
      if (isLikelyUnsupportedStructuredOutputError(e)) {
        lastError = e instanceof Error ? e.message : String(e);
        continue;
      }
      lastError = e instanceof Error ? e.message : String(e);
    }
  }

  if (repair && lastRaw) {
    try {
      const fixed = await repair({ raw: lastRaw, client, model: rest.model });
      if (fixed && fixed.trim()) {
        const v = tryParseAndValidate(fixed, schema, `${taskLabel}_repair`);
        if (v.ok) {
          return { ok: true, data: v.data, raw: fixed, path: `${lastPath}>repair` };
        }
        lastError = v.error;
      }
    } catch (e) {
      lastError = e instanceof Error ? e.message : String(e);
    }
  }

  if (lastRaw && lastError) {
    const errSnippet = lastError.slice(0, 1200);
    const rawSnippet = lastRaw.slice(0, 14_000);
    const fixUser = [
      rest.user,
      "",
      "---",
      "The previous model output failed JSON parsing or schema validation.",
      `Validation error: ${errSnippet}`,
      "",
      "Reply with ONLY a corrected JSON value (no markdown fences, no commentary). It must parse and satisfy the schema.",
      "",
      "Malformed output:",
      rawSnippet
    ].join("\n");
    try {
      const r = await callOpenAiCompatStructured(
        client,
        {
          ...params,
          user: fixUser,
          temperature: 0.05,
          step: rest.step ? `${rest.step}:validation_error_fix` : "validation_error_fix"
        } as CompleteStructuredJsonParams<unknown>,
        schemaContract
      );
      lastRaw = r.content ?? "";
      lastPath = `${r.path}>validation_error_fix`;
      const v = tryParseAndValidate(lastRaw, schema, taskLabel);
      if (v.ok) {
        return { ok: true, data: v.data, raw: lastRaw, path: lastPath };
      }
      lastError = v.error;
      logValidationFailed(taskLabel, v.error, lastPath);
    } catch (e) {
      if (!isLikelyUnsupportedStructuredOutputError(e)) {
        lastError = e instanceof Error ? e.message : String(e);
      }
    }
  }

  const strictUser = [
    rest.user,
    "",
    lastError ? `Validation error to fix: ${lastError.slice(0, 800)}` : "",
    "",
    "Re-check: output must validate against the JSON schema. Single JSON object only."
  ]
    .filter(Boolean)
    .join("\n\n");
  try {
    const r = await completeOpenAiCompatibleChat(client, {
      model: rest.model,
      system: rest.system,
      user: strictUser,
      maxTokens: rest.maxTokens,
      temperature: 0,
      signal: rest.signal,
      jobType: rest.jobType,
      step: rest.step ? `${rest.step}:validation_retry` : "validation_retry",
      responseFormatJsonObject: true
    });
    lastRaw = r.content ?? "";
    lastPath = "openai_json_object_retry";
    const v = tryParseAndValidate(lastRaw, schema, taskLabel);
    if (v.ok) {
      return { ok: true, data: v.data, raw: lastRaw, path: lastPath };
    }
    lastError = v.error;
    logValidationFailed(taskLabel, v.error, lastPath);
  } catch (e) {
    lastError = e instanceof Error ? e.message : String(e);
  }

  return {
    ok: false,
    raw: lastRaw,
    error: lastError || "structured_json_failed",
    path: lastPath
  };
}

/**
 * Retry structured extraction on another OpenAI-compatible backend when failures look transport-related.
 */
export async function completeStructuredJsonWithCascade<T>(
  cascade: ChatCascadeTarget[],
  params: Omit<CompleteStructuredJsonParams<T>, "baseUrl" | "apiKey">
): Promise<StructuredJsonResult<T>> {
  if (!cascade.length) {
    return {
      ok: false,
      raw: "",
      error: "no_chat_targets_configured",
      path: "none"
    };
  }
  for (let i = 0; i < cascade.length; i++) {
    const t = cascade[i]!;
    const model = resolveLlmModelForTarget(params.model, t.env);
    const res = await completeStructuredJson(t.client, {
      ...params,
      model,
      baseUrl: t.env.baseUrl,
      apiKey: t.env.apiKey
    });
    if (res.ok) {
      if (cascade.length > 1 && i > 0) {
        console.info(
          `[structured-llm-cascade] task=${params.taskLabel} ok on fallback=${t.env.source}`
        );
      }
      return res;
    }
    const hasNext = i < cascade.length - 1;
    if (hasNext && structuredFailSuggestsTransportIssue(res)) {
      console.warn(
        `[structured-llm-cascade] task=${params.taskLabel} transient fail on=${t.env.source} err=${String(res.error).slice(0, 220)} → next`
      );
      continue;
    }
    return res;
  }
  return {
    ok: false,
    raw: "",
    error: "structured_cascade_exhausted",
    path: "none"
  };
}
