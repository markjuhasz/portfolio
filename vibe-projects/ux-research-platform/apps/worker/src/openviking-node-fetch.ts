/**
 * Node-only OpenViking HTTP with extended Undici timeouts (worker process only — not bundled by Next.js).
 *
 * `POST /api/v1/resources` with `wait: true` may not return headers until ingest completes; default
 * Undici headers timeout causes UND_ERR_HEADERS_TIMEOUT.
 */
import { Agent, fetch as undiciFetch } from "undici";

let dispatcher: Agent | null = null;

function parseTimeoutMs(envKey: string, fallback: number): number {
  const t = process.env[envKey]?.trim();
  if (!t) return fallback;
  const n = Number(t);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

function getDispatcher(): Agent {
  if (!dispatcher) {
    dispatcher = new Agent({
      headersTimeout: parseTimeoutMs("OPENVIKING_FETCH_HEADERS_TIMEOUT_MS", 900_000),
      bodyTimeout: parseTimeoutMs("OPENVIKING_FETCH_BODY_TIMEOUT_MS", 900_000),
      connectTimeout: parseTimeoutMs("OPENVIKING_FETCH_CONNECT_TIMEOUT_MS", 60_000)
    });
  }
  return dispatcher;
}

export function openVikingFetchLong(
  input: string | URL,
  init?: RequestInit
): Promise<Response> {
  return undiciFetch(input, {
    ...init,
    dispatcher: getDispatcher()
  } as Parameters<typeof undiciFetch>[1]) as unknown as Promise<Response>;
}
