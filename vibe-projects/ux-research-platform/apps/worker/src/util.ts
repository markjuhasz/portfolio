export function sleepMs(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Timeout for workflow/synthesis LLM calls.
 * - Override with WORKFLOW_LLM_TIMEOUT_MS (milliseconds).
 * - Defaults: 180s when `LM_SERVER_BASE_URL` is set (local Ollama-compatible), otherwise 90s.
 */
export function workflowLlmTimeoutMs(): number {
  const raw = process.env.WORKFLOW_LLM_TIMEOUT_MS?.trim();
  if (raw) {
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed > 0) {
      return Math.floor(parsed);
    }
  }
  return process.env.LM_SERVER_BASE_URL?.trim() ? 180_000 : 90_000;
}

export async function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  label: string
): Promise<T> {
  let timeoutId: NodeJS.Timeout;
  const timeout = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => {
      reject(new Error(`${label} timed out after ${ms}ms`));
    }, ms);
  });

  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timeoutId!);
  }
}

function isAbortLikeError(e: unknown): boolean {
  if (!e || typeof e !== "object") return false;
  const o = e as { name?: unknown; code?: unknown; message?: unknown };
  if (o.name === "AbortError") return true;
  if (o.code === 20) return true; // legacy DOM
  if (o.code === "ABORT_ERR") return true;
  const msg = String(o.message ?? "");
  return /aborted|The user aborted|Request was aborted|bodyStream.*abort/i.test(msg);
}

/** Thrown when a workflow LLM call is aborted via linked cancel signal (user Stop). */
export class WorkflowCanceledError extends Error {
  override name = "WorkflowCanceledError";
  constructor(message = "Workflow canceled") {
    super(message);
  }
}

export type RunWithLlmTimeoutOptions = {
  /** When aborted, aborts the inner request `signal` (cooperative cancel). */
  linkSignal?: AbortSignal;
};

/**
 * Time-box an LLM HTTP call and **cancel** the underlying request on timeout
 * (via `AbortController`), so OpenAI-compatible servers (Ollama default, etc.)
 * stop work instead of continuing in the background after the worker moves on.
 */
export async function runWithLlmTimeout<T>(
  ms: number,
  label: string,
  run: (signal: AbortSignal) => Promise<T>,
  options?: RunWithLlmTimeoutOptions
): Promise<T> {
  const ac = new AbortController();
  const link = options?.linkSignal;
  const onLinkAbort = () => {
    ac.abort();
  };
  if (link) {
    if (link.aborted) ac.abort();
    else link.addEventListener("abort", onLinkAbort, { once: true });
  }
  const t = setTimeout(() => {
    ac.abort();
  }, ms);
  try {
    return await run(ac.signal);
  } catch (e) {
    if (link?.aborted) {
      throw new WorkflowCanceledError(`${label} canceled`);
    }
    if (ac.signal.aborted && isAbortLikeError(e)) {
      throw new Error(`${label} timed out after ${ms}ms`);
    }
    throw e;
  } finally {
    clearTimeout(t);
    if (link) {
      link.removeEventListener("abort", onLinkAbort);
    }
  }
}
