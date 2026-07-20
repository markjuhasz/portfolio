/**
 * LLM call timeouts for local OpenAI-compatible backends (ms).
 */

/** Interview summary map/reduce steps: default 10 min local, 15 min if INTERVIEW_LLM_TIMEOUT_MS set. */
export function interviewLlmTimeoutMs(): number {
  const raw = process.env.INTERVIEW_LLM_TIMEOUT_MS?.trim();
  if (raw) {
    const n = Number.parseInt(raw, 10);
    if (Number.isFinite(n) && n > 0) return n;
  }
  const isLocal = Boolean(process.env.LM_SERVER_BASE_URL?.trim());
  return isLocal ? 600_000 : 120_000;
}

/** Generic worker completions (speaker segmentation, readme, etc.) when not using workflow timeout. */
export function workerLlmTimeoutMs(): number {
  const raw = process.env.WORKER_LLM_TIMEOUT_MS?.trim();
  if (raw) {
    const n = Number.parseInt(raw, 10);
    if (Number.isFinite(n) && n > 0) return n;
  }
  const isLocal = Boolean(process.env.LM_SERVER_BASE_URL?.trim());
  return isLocal ? 300_000 : 120_000;
}

/** LLMCode segmentation/coding batches can be slower on larger local models. */
export function llmcodeLlmTimeoutMs(): number {
  const raw = process.env.LLMCODE_LLM_TIMEOUT_MS?.trim();
  if (raw) {
    const n = Number.parseInt(raw, 10);
    if (Number.isFinite(n) && n > 0) return n;
  }
  const isLocal = Boolean(process.env.LM_SERVER_BASE_URL?.trim());
  return isLocal ? 600_000 : workerLlmTimeoutMs();
}
