import { GoogleGenerativeAI } from "@google/generative-ai";
import { clampMaxTokensToModelProfile } from "@ai/llm-model-profiles";

function sleepMs(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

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

/**
 * Gemini path for project chat (system + single user turn), with 429 backoff.
 */
export async function runProjectChatGemini(opts: {
  apiKey: string;
  modelId: string;
  system: string;
  user: string;
  maxTokens: number;
  temperature: number;
  signal?: AbortSignal;
}): Promise<string> {
  const { apiKey, modelId, system, user, maxTokens, temperature, signal } = opts;
  const cappedMaxTokens = clampMaxTokensToModelProfile(modelId, maxTokens);
  const genAI = new GoogleGenerativeAI(apiKey);
  const m = genAI.getGenerativeModel({
    model: modelId,
    systemInstruction: system,
    generationConfig: {
      maxOutputTokens: cappedMaxTokens,
      temperature
    }
  });
  let lastErr: unknown;
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      if (signal?.aborted) {
        throw new DOMException("Aborted", "AbortError");
      }
      const result = await m.generateContent(user, signal ? { signal } : undefined);
      return result.response.text().trim();
    } catch (e) {
      lastErr = e;
      if (signal?.aborted || (e as { name?: string }).name === "AbortError") {
        throw e;
      }
      if (isGeminiRateLimitError(e) && attempt < 5) {
        const wait = gemini429SuggestedWaitMs(e);
        console.warn(
          `[project-chat] Gemini 429; retry ${attempt + 1}/5 after ${Math.round(wait / 1000)}s`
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
 * Same as {@link runProjectChatGemini} but appends instructions so the model returns JSON
 * for grounded segment parsing (WHA-30).
 */
export async function runProjectChatGeminiGroundingJson(opts: {
  apiKey: string;
  modelId: string;
  system: string;
  user: string;
  maxTokens: number;
  temperature: number;
  signal?: AbortSignal;
}): Promise<string> {
  const suffix = `

OUTPUT_FORMAT (critical):
Respond with a single JSON object only (no markdown code fences, no text before or after the JSON).
Shape: {"answerText": string, "segments": [{"id": string, "type": "text"|"quote"|"bullets"|"warning"|"empty_state", "content": string, "sourceRefIds": string[]}]}
Rules:
- Each segment's sourceRefIds must list only ref ids that appear in GROUNDING_SOURCE_REGISTRY above.
- In each segment's content, add numeric citations [1], [2], ... right after the clause they support (1-based indexes into that segment's sourceRefIds); do not put all markers only at the end.
- Prefer chunk:* refs when claims rest on participant wording.`;

  return runProjectChatGemini({
    ...opts,
    system: `${opts.system}${suffix}`,
    maxTokens: Math.min(opts.maxTokens + 512, 8192)
  });
}
