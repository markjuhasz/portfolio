/**
 * Heuristics for routing structured-output requests to the right transport.
 */

/** True when base URL looks like Ollama's OpenAI shim on default port (local Docker profile). */
export function looksLikeOllamaOpenAiShim(baseUrl: string): boolean {
  const u = baseUrl.trim().replace(/\/$/, "");
  return /:11434\/v1$/i.test(u) || /:11434\/openai\/v1$/i.test(u);
}

/**
 * When true, use Ollama native `/api/chat` with `format` JSON Schema (more reliable than prompt-only JSON).
 * Disable with `LM_OLLAMA_NATIVE_STRUCTURED=0`.
 */
export function shouldUseOllamaNativeStructured(baseUrl: string): boolean {
  if (process.env.LM_OLLAMA_NATIVE_STRUCTURED === "0") return false;
  if (process.env.LM_OLLAMA_NATIVE_STRUCTURED === "1") return true;
  return looksLikeOllamaOpenAiShim(baseUrl);
}

/** Derive Ollama API root from OpenAI-compatible base (…/v1 → … without /v1). */
export function openAiCompatibleBaseToOllamaApiRoot(baseUrl: string): string | null {
  const u = baseUrl.trim().replace(/\/$/, "");
  if (/\/v1$/i.test(u)) return u.replace(/\/v1$/i, "");
  if (/\/openai\/v1$/i.test(u)) return u.replace(/\/openai\/v1$/i, "");
  return null;
}

/** When true, merge vLLM `structured_outputs` into `extra_body` on chat.completions. */
export function useVllmStructuredOutputsExtraBody(): boolean {
  return process.env.LM_VLLM_STRUCTURED_EXTRA_BODY === "1";
}

export function isLikelyUnsupportedStructuredOutputError(err: unknown): boolean {
  const s = err instanceof Error ? err.message : String(err);
  return /response_format|json_schema|structured_outputs|unsupported|unknown parameter|Invalid request|400/i.test(
    s
  );
}
