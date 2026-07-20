import {
  looksLikeOllamaOpenAiShim,
  openAiCompatibleBaseToOllamaApiRoot
} from "./llm-server-detection.js";

/** Ensure OpenAI-compatible listing uses a `…/v1` base (Ollama shim expects `/v1/models`). */
export function normalizeLmServerToOpenAiV1Base(raw: string): string {
  const t = raw.trim().replace(/\/$/, "");
  if (/\/v1$/i.test(t) || /\/openai\/v1$/i.test(t)) return t;
  return `${t}/v1`;
}

/**
 * Ollama host root for `GET /api/tags` only when the server is **likely Ollama**:
 * - OpenAI shim on the default Ollama port **11434** (`…/v1` or `…/openai/v1`), or
 * - Bare origin `http://host:11434` (no `/v1`).
 *
 * **Not** used for LM Studio / vLLM / other OpenAI servers on arbitrary ports (e.g. `:1234/v1`):
 * those do not implement Ollama’s `/api/tags`; catalog discovery uses **`GET /v1/models`** only.
 *
 * Ollama exposes model lists over HTTP (besides CLI `ollama list`) as:
 * - **`GET /api/tags`** — native JSON catalog ([docs](https://docs.ollama.com/api/tags))
 * - **`GET /v1/models`** — OpenAI-compatible listing on the same host
 * - **`GET /api/ps`** — currently loaded models only ([docs](https://docs.ollama.com/api/ps)), not the full catalog
 */
export function inferOllamaApiRootForTags(lmServerBase: string): string | null {
  const t = lmServerBase.trim().replace(/\/$/, "");

  if (looksLikeOllamaOpenAiShim(t)) {
    const fromShim = openAiCompatibleBaseToOllamaApiRoot(t);
    if (fromShim) return fromShim;
  }

  try {
    const u = new URL(t);
    const port = u.port || (u.protocol === "https:" ? "443" : "80");
    if (port === "11434") {
      const fromShim = openAiCompatibleBaseToOllamaApiRoot(t);
      if (fromShim) return fromShim;
      if (!u.pathname || u.pathname === "/") {
        return u.origin;
      }
    }
  } catch {
    /* ignore */
  }
  return null;
}

export type LlmCatalogProviderKind =
  | "ollama"
  | "openai_compatible"
  | "groq"
  | "google"
  | "curated";

export type LlmCatalogEntry = {
  id: string;
  label: string;
  providerKind: LlmCatalogProviderKind;
  recommended?: boolean;
  /** Conservative default max output tokens for this model id (legroom-aware). */
  recommendedMaxTokens?: number;
  /** Conservative hard cap for max output tokens for this model id. */
  maxAllowedMaxTokens?: number;
  /** Suggested preset max output token values for Workbench (dropdown + custom). */
  maxTokenPresetOptions?: number[];
};

export type LlmBackendReachability = {
  hasGroq: boolean;
  hasLocalOpenAi: boolean;
  hasGoogleGemini: boolean;
};

export type LlmModelCatalogResponse = {
  models: LlmCatalogEntry[];
  defaultModelId: string;
  source: "live" | "static" | "mixed";
  degraded?: boolean;
  /** Server-side env snapshot so clients can reject unreachable saved model ids. */
  backendReachability?: LlmBackendReachability;
};

function discoveryTimeoutMs(): number {
  const raw = process.env.LLM_MODEL_DISCOVERY_TIMEOUT_MS?.trim();
  const n = raw ? Number(raw) : NaN;
  if (Number.isFinite(n) && n >= 1000 && n <= 120_000) return n;
  return 12_000;
}

function abortForTimeout(ms: number): AbortSignal {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), ms);
  if (typeof t === "object" && "unref" in t && typeof (t as NodeJS.Timeout).unref === "function") {
    (t as NodeJS.Timeout).unref();
  }
  return c.signal;
}

function isDiscoveryVerboseLog(): boolean {
  const v = process.env.LLM_MODEL_DISCOVERY_LOG?.trim().toLowerCase();
  return v === "1" || v === "true" || v === "yes" || v === "on";
}

/** Log origin + path only (no query, no secrets). */
function discoveryUrlForLog(url: string): string {
  try {
    const u = new URL(url);
    return `${u.protocol}//${u.host}${u.pathname}`;
  } catch {
    return "(unparseable-url)";
  }
}

function discoveryVerbose(message: string, data?: Record<string, unknown>) {
  if (!isDiscoveryVerboseLog()) return;
  if (data && Object.keys(data).length > 0) {
    console.info("[llm-discovery]", message, data);
  } else {
    console.info("[llm-discovery]", message);
  }
}

function discoveryWarn(message: string, err?: unknown) {
  const extra = err instanceof Error ? err.message : err != null ? String(err) : "";
  console.warn("[llm-discovery]", message, extra);
}

/**
 * Optionally rewrite `localhost` → `127.0.0.1` for discovery `fetch` only.
 * Set **`LLM_DISCOVERY_IPV4_LOCALHOST=1`** if catalog `fetch` to `localhost` fails (e.g. Node uses `::1`)
 * while Ollama listens on IPv4 only. Default: keep **`localhost`** unchanged.
 */
function discoveryNormalizeLocalhostUrl(url: string): string {
  const t = url.trim().replace(/\/$/, "");
  const v = process.env.LLM_DISCOVERY_IPV4_LOCALHOST?.trim().toLowerCase();
  if (v !== "1" && v !== "true" && v !== "yes" && v !== "on") return t;
  try {
    const u = new URL(t);
    if (u.hostname === "localhost") {
      u.hostname = "127.0.0.1";
      const rewritten = u.toString().replace(/\/$/, "");
      discoveryVerbose("LLM_DISCOVERY_IPV4_LOCALHOST: rewrote localhost → 127.0.0.1", {
        from: discoveryUrlForLog(t),
        to: discoveryUrlForLog(rewritten)
      });
      return rewritten;
    }
  } catch {
    /* ignore */
  }
  return t;
}

/** GET Ollama `/api/tags` → model names. */
export async function discoverOllamaTags(ollamaRoot: string): Promise<LlmCatalogEntry[]> {
  const root = discoveryNormalizeLocalhostUrl(ollamaRoot.trim());
  const url = `${root}/api/tags`;
  discoveryVerbose("Ollama /api/tags request", { url: discoveryUrlForLog(url) });
  const signal = abortForTimeout(discoveryTimeoutMs());
  let res: Response;
  try {
    res = await fetch(url, {
      method: "GET",
      signal,
      headers: { Accept: "application/json" }
    });
  } catch (e) {
    discoveryWarn(`Ollama /api/tags fetch failed (${discoveryUrlForLog(url)})`, e);
    throw e;
  }
  if (!res.ok) {
    discoveryWarn(`Ollama /api/tags HTTP ${res.status}`, new Error(discoveryUrlForLog(url)));
    throw new Error(`Ollama tags HTTP ${res.status}`);
  }
  const json = (await res.json()) as { models?: { name?: string }[] };
  const rows = Array.isArray(json.models) ? json.models : [];
  const out: LlmCatalogEntry[] = [];
  for (const m of rows) {
    const name = typeof m.name === "string" ? m.name.trim() : "";
    if (!name) continue;
    out.push({ id: name, label: name, providerKind: "ollama" });
  }
  discoveryVerbose("Ollama /api/tags response", {
    url: discoveryUrlForLog(url),
    tagRows: rows.length,
    modelsListed: out.length
  });
  return out;
}

/** GET OpenAI-compatible `/v1/models`. */
export async function discoverOpenAiCompatibleModels(
  openAiV1Base: string,
  apiKey: string,
  providerKind: "openai_compatible" | "groq"
): Promise<LlmCatalogEntry[]> {
  const base = discoveryNormalizeLocalhostUrl(openAiV1Base.trim());
  const url = `${base}/models`;
  if (providerKind === "openai_compatible" || isDiscoveryVerboseLog()) {
    discoveryVerbose(`${providerKind} GET /v1/models`, { url: discoveryUrlForLog(url) });
  }
  const signal = abortForTimeout(discoveryTimeoutMs());
  let res: Response;
  try {
    res = await fetch(url, {
      method: "GET",
      signal,
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${apiKey}`
      }
    });
  } catch (e) {
    discoveryWarn(
      `${providerKind} /v1/models fetch failed (${discoveryUrlForLog(url)})`,
      e
    );
    throw e;
  }
  if (!res.ok) {
    discoveryWarn(
      `${providerKind} /v1/models HTTP ${res.status}`,
      new Error(discoveryUrlForLog(url))
    );
    throw new Error(`${providerKind} models HTTP ${res.status}`);
  }
  const json = (await res.json()) as { data?: { id?: string }[] };
  const rows = Array.isArray(json.data) ? json.data : [];
  const out: LlmCatalogEntry[] = [];
  for (const m of rows) {
    const id = typeof m.id === "string" ? m.id.trim() : "";
    if (!id) continue;
    out.push({ id, label: id, providerKind });
  }
  if (providerKind === "openai_compatible" || isDiscoveryVerboseLog()) {
    discoveryVerbose(`${providerKind} /v1/models response`, {
      url: discoveryUrlForLog(url),
      dataRows: rows.length,
      modelsListed: out.length
    });
  }
  return out;
}

function normalizeGoogleModelId(name: string): string {
  const t = name.trim();
  return /^models\//i.test(t) ? t.replace(/^models\//i, "").trim() : t;
}

/** List models from Google AI Studio Generative Language API (server key only). */
export async function discoverGoogleGenerativeModels(apiKey: string): Promise<LlmCatalogEntry[]> {
  const key = apiKey.trim();
  const url = new URL("https://generativelanguage.googleapis.com/v1beta/models");
  url.searchParams.set("key", key);
  url.searchParams.set("pageSize", "200");
  const signal = abortForTimeout(discoveryTimeoutMs());
  const res = await fetch(url.toString(), {
    method: "GET",
    signal,
    headers: { Accept: "application/json" }
  });
  if (!res.ok) {
    throw new Error(`Google models HTTP ${res.status}`);
  }
  const json = (await res.json()) as {
    models?: {
      name?: string;
      displayName?: string;
      supportedGenerationMethods?: string[];
    }[];
  };
  const rows = Array.isArray(json.models) ? json.models : [];
  const out: LlmCatalogEntry[] = [];
  for (const m of rows) {
    const name = typeof m.name === "string" ? m.name.trim() : "";
    if (!name) continue;
    const id = normalizeGoogleModelId(name);
    if (!id.toLowerCase().startsWith("gemini-")) continue;
    const methods = m.supportedGenerationMethods;
    if (
      Array.isArray(methods) &&
      methods.length > 0 &&
      !methods.includes("generateContent")
    ) {
      continue;
    }
    const display =
      typeof m.displayName === "string" && m.displayName.trim()
        ? m.displayName.trim()
        : id;
    out.push({ id, label: display, providerKind: "google" });
  }
  return out;
}

/** TCP port from an OpenAI-compatible base URL (`http://host:port/v1`). */
function openAiV1ListenerPort(openAiV1Base: string): string | null {
  try {
    const u = new URL(openAiV1Base.trim());
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    return u.port || (u.protocol === "https:" ? "443" : "80");
  } catch {
    return null;
  }
}

/**
 * Try Ollama native tags when we can derive a host root; else list `/v1/models` on the OpenAI base.
 * Accepts `LM_SERVER_BASE_URL` with or without a `/v1` suffix (bare `http://127.0.0.1:11434` is normalized).
 */
export async function discoverLmServerModels(
  openAiCompatibleBase: string,
  apiKey: string
): Promise<LlmCatalogEntry[]> {
  const raw = discoveryNormalizeLocalhostUrl(openAiCompatibleBase.trim());
  const v1Base = normalizeLmServerToOpenAiV1Base(raw);
  const ollamaRoot =
    inferOllamaApiRootForTags(raw) || inferOllamaApiRootForTags(v1Base);
  const treatAsOllama =
    looksLikeOllamaOpenAiShim(raw) ||
    looksLikeOllamaOpenAiShim(v1Base) ||
    openAiV1ListenerPort(v1Base) === "11434";
  discoveryVerbose("discoverLmServerModels", {
    rawBase: discoveryUrlForLog(raw),
    openAiV1Base: discoveryUrlForLog(v1Base),
    ollamaRoot: ollamaRoot ? discoveryUrlForLog(ollamaRoot) : null,
    treatAsOllama
  });
  if (ollamaRoot) {
    try {
      const fromTags = await discoverOllamaTags(ollamaRoot);
      if (fromTags.length > 0) return fromTags;
      discoveryWarn(
        "Ollama /api/tags returned no pullable models (empty or unnamed); falling back to /v1/models",
        new Error(discoveryUrlForLog(`${ollamaRoot}/api/tags`))
      );
    } catch (e) {
      discoveryWarn("Ollama /api/tags failed; falling back to /v1/models", e);
    }
  } else {
    discoveryVerbose("No Ollama API root inferred (not :11434 shim / bare tags host); using /v1/models only", {
      rawBase: discoveryUrlForLog(raw)
    });
  }
  const rows = await discoverOpenAiCompatibleModels(v1Base, apiKey, "openai_compatible");
  if (treatAsOllama) {
    discoveryVerbose("Tagged OpenAI-compatible rows as Ollama providerKind", {
      count: rows.length,
      openAiV1Base: discoveryUrlForLog(v1Base)
    });
    return rows.map(e => ({ ...e, providerKind: "ollama" as const }));
  }
  discoveryVerbose("LM server models (openai_compatible)", { count: rows.length });
  return rows;
}
