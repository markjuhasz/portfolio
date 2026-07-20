import { Queue } from "bullmq";

import { isOpenVikingSupplementalEnabled } from "@ai/openviking-endpoint";

import { prisma } from "@web/lib/prisma";
import { isOpenVikingEnabled, openVikingHealth } from "@web/lib/openviking-web";
import { getBullmqRedisConnection } from "@web/lib/redis-bullmq-connection";

const PROBE_MS = 2000;

/** Queues the worker process registers (see `apps/worker/src/index.ts`). */
const BULLMQ_QUEUE_NAMES = [
  "interview-analysis",
  "synthesis",
  "embeddings",
  "readme-refresh",
  "openviking-memory"
] as const;

function abortTimer(ms: number): AbortSignal {
  return AbortSignal.timeout(ms);
}

/**
 * Ollama native origin for `GET /api/tags` (same sources as model catalog discovery).
 * `LM_SERVER_BASE_URL` is usually the OpenAI-compatible base (`…/v1`); strip that to reach Ollama’s root.
 */
function ollamaNativeOriginForProbe(): string | null {
  const explicit = process.env.LM_SERVER_OLLAMA_ROOT?.trim();
  if (explicit) {
    let o = explicit.replace(/\/$/, "");
    if (!/^https?:\/\//i.test(o)) o = `http://${o}`;
    return o;
  }

  const lm = process.env.LM_SERVER_BASE_URL?.trim();
  if (lm) {
    let base = lm.replace(/\/$/, "");
    if (!/^https?:\/\//i.test(base)) {
      base = `http://${base}`;
    }
    base = base.replace(/\/openai\/v1$/i, "").replace(/\/v1$/i, "");
    return base;
  }

  const oh = process.env.OLLAMA_HOST?.trim();
  if (!oh) return null;
  let base = oh.replace(/\/$/, "");
  if (!/^https?:\/\//i.test(base)) {
    base = `http://${base}`;
  }
  if (/\/v1$/i.test(base) || /\/openai\/v1$/i.test(base)) {
    base = base.replace(/\/openai\/v1$/i, "").replace(/\/v1$/i, "");
  }
  return base;
}

/** Ollama native `/api/tags` URL when Ollama should be health-checked. */
function ollamaTagsProbeUrl(): string | null {
  const origin = ollamaNativeOriginForProbe();
  if (!origin) return null;
  if (/\/api\/tags$/i.test(origin)) return origin;
  return `${origin.replace(/\/$/, "")}/api/tags`;
}

export type CheckName =
  | "database"
  | "ollama"
  | "cloud"
  | "google"
  | "openviking"
  | "worker";

export type SystemStatusCheck = {
  ok: boolean;
  skipped?: boolean;
  error?: string;
  /** Short human label for UI (e.g. "Connected", "Not configured"). */
  detail?: string;
};

export type SystemStatusPayload = {
  ok: boolean;
  checks: Record<CheckName, SystemStatusCheck>;
};

async function probeWorkerQueues(): Promise<SystemStatusCheck> {
  const connection = getBullmqRedisConnection();
  let workerHooks = 0;
  try {
    for (const name of BULLMQ_QUEUE_NAMES) {
      const queue = new Queue(name, { connection });
      try {
        await queue.waitUntilReady();
        const workers = await queue.getWorkers();
        workerHooks += workers?.length ?? 0;
      } finally {
        await queue.close();
      }
    }
  } catch (e) {
    return {
      ok: false,
      detail: "Unreachable",
      error: e instanceof Error ? e.message : "Redis or BullMQ error"
    };
  }

  if (workerHooks > 0) {
    return {
      ok: true,
      detail:
        workerHooks === 1
          ? "1 worker connected"
          : `${workerHooks} workers connected`
    };
  }

  return {
    ok: false,
    detail: "Redis reachable",
    error: "No workers connected"
  };
}

export async function probeSystemStatus(): Promise<SystemStatusPayload> {
  const checks: Record<CheckName, SystemStatusCheck> = {
    database: { ok: false },
    ollama: { ok: false, skipped: true, detail: "Not configured" },
    cloud: { ok: false, skipped: false, detail: "Not configured" },
    google: { ok: false, skipped: false, detail: "Not configured" },
    openviking: { ok: false, skipped: true, detail: "Disabled" },
    worker: { ok: false }
  };

  try {
    await prisma.$queryRaw`SELECT 1`;
    checks.database = { ok: true, detail: "Connected" };
  } catch (e) {
    checks.database = {
      ok: false,
      detail: "Unreachable",
      error: e instanceof Error ? e.message : "database error"
    };
  }

  checks.worker = await probeWorkerQueues();

  const ollamaUrl = ollamaTagsProbeUrl();
  if (ollamaUrl) {
    checks.ollama = { ok: false, skipped: false };
    try {
      const res = await fetch(ollamaUrl, {
        method: "GET",
        headers: { Accept: "application/json" },
        signal: abortTimer(PROBE_MS)
      });
      if (!res.ok) {
        checks.ollama = {
          ok: false,
          detail: "Unreachable",
          error: `HTTP ${res.status}`
        };
      } else {
        checks.ollama = { ok: true, detail: "Connected" };
      }
    } catch (e) {
      checks.ollama = {
        ok: false,
        detail: "Unreachable",
        error: e instanceof Error ? e.message : "ollama unreachable"
      };
    }
  }

  const groqKey = process.env.GROQ_API_KEY?.trim();
  if (!groqKey) {
    checks.cloud = {
      ok: false,
      skipped: false,
      detail: "Not configured"
    };
  } else {
    try {
      const base = (
        process.env.GROQ_OPENAI_BASE_URL?.trim() || "https://api.groq.com/openai/v1"
      ).replace(/\/$/, "");
      const url = `${base}/models`;
      const res = await fetch(url, {
        method: "GET",
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${groqKey}`
        },
        signal: abortTimer(PROBE_MS)
      });
      checks.cloud = res.ok
        ? { ok: true, detail: "Connected" }
        : {
            ok: false,
            detail: "Unreachable",
            error: `HTTP ${res.status}`
          };
    } catch (e) {
      checks.cloud = {
        ok: false,
        detail: "Unreachable",
        error: e instanceof Error ? e.message : "groq unreachable"
      };
    }
  }

  const googleKey =
    process.env.GOOGLE_API_KEY?.trim() || process.env.GOOGLE_AI_API_KEY?.trim();
  if (!googleKey) {
    checks.google = { ok: false, skipped: false, detail: "Not configured" };
  } else {
    // Quick probe: the API key existing is enough for routing; avoid extra network calls.
    checks.google = { ok: true, detail: "Configured" };
  }

  if (isOpenVikingEnabled()) {
    if (!isOpenVikingSupplementalEnabled()) {
      checks.openviking = {
        ok: true,
        skipped: true,
        detail: "Enabled (ingest only; supplemental off)"
      };
    } else {
      checks.openviking = { ok: false, skipped: false };
      try {
        const healthy = await openVikingHealth();
        checks.openviking = healthy
          ? { ok: true, detail: "Connected" }
          : {
              ok: false,
              detail: "Unreachable",
              error: "health check failed"
            };
      } catch (e) {
        checks.openviking = {
          ok: false,
          detail: "Error",
          error: e instanceof Error ? e.message : "openviking error"
        };
      }
    }
  }

  const ollamaReachable = checks.ollama.skipped ? false : checks.ollama.ok;
  const cloudReachable = checks.cloud.ok;
  const googleReachable = checks.google.ok;
  const llmReachable = ollamaReachable || cloudReachable || googleReachable;

  const infraChecksOk =
    checks.database.ok &&
    checks.worker.ok &&
    (checks.openviking.skipped || checks.openviking.ok);

  const ok = infraChecksOk && llmReachable;

  return { ok, checks };
}
