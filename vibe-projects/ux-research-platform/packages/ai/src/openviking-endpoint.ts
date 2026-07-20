import { isSafeLocalModeEnabled } from "./safe-local-mode.js";

/**
 * Same as global `fetch`. Used for OpenViking HTTP from Next.js/server bundles.
 *
 * **Do not** import Node-only clients (e.g. Undici `Agent`) here: `@ux-platform/ai` is loaded from
 * client-side graphs (e.g. `synthesis-workflow` → palette). The **worker** uses
 * `apps/worker/src/openviking-node-fetch.ts` for long-timeout `POST /api/v1/resources` (`wait: true`).
 */
export function openVikingFetch(input: string | URL, init?: RequestInit): Promise<Response> {
  return fetch(input, init);
}

/**
 * Single OpenViking HTTP base URL (`OPENVIKING_URL`, default `http://127.0.0.1:1933`).
 * Your `openviking/ov.conf` `embedding.dense` must point at the same embedding API
 * the app uses for RAG (e.g. Ollama `/v1/embeddings`, 768-dim) — one process, one config.
 */
export function openVikingHttpBaseUrl(): string {
  return (process.env.OPENVIKING_URL ?? "http://127.0.0.1:1933").replace(/\/$/, "");
}

/** @deprecated Use {@link openVikingHttpBaseUrl} */
export function openVikingPrimaryBaseUrl(): string {
  return openVikingHttpBaseUrl();
}

/**
 * Resolves the OpenViking base URL. The `useLocalEndpoint` parameter is ignored
 * (kept for a short time so call sites can be updated); there is only one OpenViking process.
 */
export function resolveOpenVikingBaseUrl(_useLocalEndpoint?: boolean): string {
  return openVikingHttpBaseUrl();
}

export function isOpenVikingAllowedInCurrentMode(): boolean {
  return !isSafeLocalModeEnabled();
}

/**
 * Headers for all OpenViking HTTP calls from this monorepo.
 *
 * **API key:** `OPENVIKING_API_KEY` is sent as `X-API-Key` and `Authorization: Bearer`.
 *
 * **Tenant identity (required for root key on tenant routes):** Recent OpenViking servers
 * reject the root API key on `/api/v1/resources`, `find`, `fs/ls`, etc. unless either:
 * - you use a **user key** from `POST /api/v1/admin/accounts` (tenant is derived), or
 * - you keep the root key and set **both** `OPENVIKING_ACCOUNT` and `OPENVIKING_USER`
 *   (see OpenViking “Accessing Tenant Data with Root Key”).
 *
 * Optional: `OPENVIKING_AGENT` → `X-OpenViking-Agent`.
 */
export function openVikingRequestHeaders(): Record<string, string> {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  const key = process.env.OPENVIKING_API_KEY?.trim();
  if (key) {
    h["X-API-Key"] = key;
    h.Authorization = `Bearer ${key}`;
  }
  const account = process.env.OPENVIKING_ACCOUNT?.trim();
  const user = process.env.OPENVIKING_USER?.trim();
  if (account && user) {
    h["X-OpenViking-Account"] = account;
    h["X-OpenViking-User"] = user;
  }
  const agent = process.env.OPENVIKING_AGENT?.trim();
  if (agent) {
    h["X-OpenViking-Agent"] = agent;
  }
  return h;
}

/**
 * Same auth/tenant headers as {@link openVikingRequestHeaders} but **omit** `Content-Type`.
 * Use with `multipart/form-data` (e.g. `POST /api/v1/resources/temp_upload`) so the runtime can set the boundary.
 */
export function openVikingMultipartRequestHeaders(): Record<string, string> {
  const h: Record<string, string> = {};
  const key = process.env.OPENVIKING_API_KEY?.trim();
  if (key) {
    h["X-API-Key"] = key;
    h.Authorization = `Bearer ${key}`;
  }
  const account = process.env.OPENVIKING_ACCOUNT?.trim();
  const user = process.env.OPENVIKING_USER?.trim();
  if (account && user) {
    h["X-OpenViking-Account"] = account;
    h["X-OpenViking-User"] = user;
  }
  const agent = process.env.OPENVIKING_AGENT?.trim();
  if (agent) {
    h["X-OpenViking-Agent"] = agent;
  }
  return h;
}

/** Optional documentation header for HTTP clients. */
export type OpenVikingHttpOpts = Record<string, unknown>;

/**
 * When `OPENVIKING_SUPPLEMENTAL=true`, OpenViking augments prompts alongside Postgres retrieval.
 * Default is **off** — local-first RAG uses pgvector + artifact chunks only unless explicitly enabled.
 */
export function isOpenVikingSupplementalEnabled(): boolean {
  const v = process.env.OPENVIKING_SUPPLEMENTAL?.trim().toLowerCase();
  return v === "true" || v === "1" || v === "yes";
}
