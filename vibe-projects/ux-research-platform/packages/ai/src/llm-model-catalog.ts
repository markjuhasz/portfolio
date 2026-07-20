import {
  CURATED_SHARED_LLM_MODEL_IDS,
  DEFAULT_SHARED_LLM_MODEL_ID,
  getSharedLlmModels
} from "./llm-model-registry.js";
import {
  maxAllowedMaxTokens,
  recommendedMaxTokens,
  workflowEngineMaxTokenPresetOptions
} from "./llm-model-profiles.js";
import {
  discoverGoogleGenerativeModels,
  discoverLmServerModels,
  discoverOpenAiCompatibleModels,
  discoverOllamaTags,
  type LlmBackendReachability,
  type LlmCatalogEntry,
  type LlmCatalogProviderKind,
  type LlmModelCatalogResponse
} from "./llm-model-discovery.js";
import { classifyModelProvider } from "./llm-openai-cascade-utils.js";
import { resolveLlmFallbackModelId } from "./llm-env.js";
import {
  getGroqChatEnvIfConfigured,
  getLocalLmChatEnv
} from "./chat-completion-env.js";

export type { LlmCatalogEntry, LlmCatalogProviderKind, LlmModelCatalogResponse, LlmBackendReachability };

/** Backend availability from env (server-side request / worker bootstrap). */
export type ModelReachabilityContext = {
  hasGroq: boolean;
  hasLocalOpenAi: boolean;
  hasGoogleGemini: boolean;
};

export type ModelReachabilitySwap = {
  from: string;
  to: string;
  reason: string;
};

/**
 * Maps catalog `providerKind` to hints understood by {@link resolveProjectChatLlm}
 * when the client omits `modelProvider` (many Groq ids have no `/`).
 */
export function projectChatProviderHintFromCatalog(
  modelId: string,
  catalog: LlmModelCatalogResponse
): string {
  const row = catalog.models.find(m => m.id === modelId.trim());
  if (!row) return "";
  switch (row.providerKind) {
    case "groq":
      return "groq";
    case "google":
      return "google";
    case "ollama":
      return "ollama";
    case "openai_compatible":
      return "openai_compatible";
    case "curated":
      return "curated";
    default:
      return "";
  }
}

/**
 * Whether `modelId` can run given catalog rows and configured backends.
 * Unknown ids are treated as reachable if either OpenAI-compat backend may serve them.
 */
export function isModelAvailable(
  modelId: string,
  catalog: LlmModelCatalogResponse,
  ctx: ModelReachabilityContext
): boolean {
  const trimmed = modelId.trim();
  if (!trimmed) return false;
  const kind = classifyModelProvider(trimmed);
  if (kind === "google") return ctx.hasGoogleGemini;
  if (kind === "groq") return ctx.hasGroq;

  const row = catalog.models.find(m => m.id === trimmed);
  if (row) {
    switch (row.providerKind) {
      case "groq":
        return ctx.hasGroq;
      case "google":
        return ctx.hasGoogleGemini;
      default:
        return ctx.hasLocalOpenAi;
    }
  }

  return ctx.hasLocalOpenAi || ctx.hasGroq;
}

/**
 * Swap to `LLM_FALLBACK_MODEL` when the requested id cannot run on this deployment.
 */
export function resolveModelIdWithReachability(args: {
  requestedModelId: string;
  catalog: LlmModelCatalogResponse;
  ctx: ModelReachabilityContext;
}): { modelId: string; swapped?: ModelReachabilitySwap } {
  const { requestedModelId, catalog, ctx } = args;
  const trimmed = requestedModelId.trim();
  if (!trimmed) {
    const to = resolveLlmFallbackModelId();
    return {
      modelId: to,
      swapped: { from: trimmed, to, reason: "empty_model_id" }
    };
  }

  if (!isModelAvailable(trimmed, catalog, ctx)) {
    const to = resolveLlmFallbackModelId();
    const kind = classifyModelProvider(trimmed);
    let reason = "unreachable_for_configured_backends";
    if (kind === "groq" && !ctx.hasGroq) reason = "cloud_model_without_groq";
    else if (kind === "google" && !ctx.hasGoogleGemini) {
      reason = "gemini_without_google_key";
    } else if (kind === "local") {
      const row = catalog.models.find(m => m.id === trimmed);
      if (row?.providerKind === "groq" && !ctx.hasGroq) {
        reason = "catalog_groq_row_without_key";
      } else if (
        row &&
        (row.providerKind === "ollama" ||
          row.providerKind === "openai_compatible" ||
          row.providerKind === "curated") &&
        !ctx.hasLocalOpenAi
      ) {
        reason = "local_catalog_row_without_lm_server";
      }
    }
    return { modelId: to, swapped: { from: trimmed, to, reason } };
  }

  return { modelId: trimmed };
}

/**
 * OpenAI-compatible base for catalog discovery: `LM_SERVER_BASE_URL`, or `OLLAMA_HOST`
 * (Ollama CLI default) with `/v1` appended when missing.
 */
function lmServerBaseUrlForCatalog(): string | undefined {
  const direct = process.env.LM_SERVER_BASE_URL?.trim();
  if (direct) return direct;
  const oh = process.env.OLLAMA_HOST?.trim();
  if (!oh) return undefined;
  let base = oh.replace(/\/$/, "");
  if (!/^https?:\/\//i.test(base)) {
    base = `http://${base}`;
  }
  if (/\/v1$/i.test(base) || /\/openai\/v1$/i.test(base)) return base;
  return `${base}/v1`;
}

function isLlmModelDiscoveryEnabled(): boolean {
  const v = process.env.ENABLE_LLM_MODEL_DISCOVERY?.trim().toLowerCase();
  if (v === "0" || v === "false" || v === "no" || v === "off") return false;
  if (v === "1" || v === "true" || v === "yes" || v === "on") return true;
  /** When unset: discover if any catalog backend is configured (avoids “only Groq/Google” without LM tags). */
  return Boolean(
    lmServerBaseUrlForCatalog() ||
      process.env.LM_SERVER_OLLAMA_ROOT?.trim() ||
      process.env.GROQ_API_KEY?.trim() ||
      googleDiscoveryApiKey()
  );
}

function googleDiscoveryApiKey(): string | undefined {
  return (
    process.env.GOOGLE_API_KEY?.trim() ||
    process.env.GOOGLE_AI_API_KEY?.trim() ||
    undefined
  );
}

function groqDiscoveryConfig(): { baseUrl: string; apiKey: string } | null {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) return null;
  const baseUrl =
    process.env.GROQ_OPENAI_BASE_URL?.trim() || "https://api.groq.com/openai/v1";
  return { baseUrl: baseUrl.replace(/\/$/, ""), apiKey };
}

function isRecommendedId(id: string): boolean {
  return (CURATED_SHARED_LLM_MODEL_IDS as readonly string[]).includes(id);
}

function withOutputTokenHints(entry: LlmCatalogEntry): LlmCatalogEntry {
  return {
    ...entry,
    recommendedMaxTokens: recommendedMaxTokens(entry.id),
    maxAllowedMaxTokens: maxAllowedMaxTokens(entry.id),
    maxTokenPresetOptions: workflowEngineMaxTokenPresetOptions(entry.id)
  };
}

function staticCuratedEntries(): LlmCatalogEntry[] {
  return getSharedLlmModels().map(m =>
    withOutputTokenHints({
      id: m.id,
      label: m.label,
      providerKind: "curated" as const,
      recommended: isRecommendedId(m.id)
    })
  );
}

const GROUP_ORDER: LlmCatalogProviderKind[] = [
  "curated",
  "ollama",
  "openai_compatible",
  "groq",
  "google"
];

function sortKey(a: LlmCatalogEntry, b: LlmCatalogEntry): number {
  const ia = GROUP_ORDER.indexOf(a.providerKind);
  const ib = GROUP_ORDER.indexOf(b.providerKind);
  if (ia !== ib) return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  const al = a.label.toLowerCase();
  const bl = b.label.toLowerCase();
  if (al !== bl) return al.localeCompare(bl);
  return a.id.localeCompare(b.id);
}

function mergeCatalogRows(live: LlmCatalogEntry[], fallback: LlmCatalogEntry[]): LlmCatalogEntry[] {
  const byId = new Map<string, LlmCatalogEntry>();
  for (const e of live) {
    const base = {
      ...e,
      recommended: e.recommended || isRecommendedId(e.id)
    };
    byId.set(e.id, withOutputTokenHints(base));
  }
  for (const e of fallback) {
    if (!byId.has(e.id)) {
      const base = {
        ...e,
        recommended: e.recommended || isRecommendedId(e.id)
      };
      byId.set(e.id, withOutputTokenHints(base));
    }
  }
  const merged = [...byId.values()];
  merged.sort(sortKey);
  return merged;
}

function isDiscoveryVerboseLog(): boolean {
  const v = process.env.LLM_MODEL_DISCOVERY_LOG?.trim().toLowerCase();
  return v === "1" || v === "true" || v === "yes" || v === "on";
}

function catalogDiscoveryVerbose(message: string, data?: Record<string, unknown>) {
  if (!isDiscoveryVerboseLog()) return;
  if (data && Object.keys(data).length > 0) {
    console.info("[llm-catalog]", message, data);
  } else {
    console.info("[llm-catalog]", message);
  }
}

function catalogDiscoveryWarn(message: string, err?: unknown) {
  const extra = err instanceof Error ? err.message : err != null ? String(err) : "";
  console.warn("[llm-catalog]", message, extra);
}

function discoverySkippedReason(): string {
  const v = process.env.ENABLE_LLM_MODEL_DISCOVERY?.trim().toLowerCase();
  if (v === "0" || v === "false" || v === "no" || v === "off") {
    return "ENABLE_LLM_MODEL_DISCOVERY is off";
  }
  return "no LM_SERVER_BASE_URL, OLLAMA_HOST, LM_SERVER_OLLAMA_ROOT, GROQ_API_KEY, or Google API key";
}

function countByProviderKind(rows: LlmCatalogEntry[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of rows) {
    out[r.providerKind] = (out[r.providerKind] ?? 0) + 1;
  }
  return out;
}

function catalogBackendReachability(): LlmBackendReachability {
  return {
    hasGroq: Boolean(getGroqChatEnvIfConfigured()),
    hasLocalOpenAi: Boolean(getLocalLmChatEnv()),
    hasGoogleGemini: Boolean(
      process.env.GOOGLE_API_KEY?.trim() || process.env.GOOGLE_AI_API_KEY?.trim()
    )
  };
}

/**
 * Builds the unified model catalog (static + optional live discovery).
 * Safe on the server only (reads secrets from `process.env`).
 */
export async function computeLlmModelCatalog(): Promise<LlmModelCatalogResponse> {
  const fallback = staticCuratedEntries();
  const defaultModelId = DEFAULT_SHARED_LLM_MODEL_ID;

  if (!isLlmModelDiscoveryEnabled()) {
    catalogDiscoveryVerbose("model catalog using static list only", {
      reason: discoverySkippedReason()
    });
    const models = mergeCatalogRows([], fallback);
    return {
      models,
      defaultModelId,
      source: "static",
      backendReachability: catalogBackendReachability()
    };
  }

  const live: LlmCatalogEntry[] = [];
  let degraded = false;

  const groqCfgEarly = groqDiscoveryConfig();
  const googleKeyEarly = googleDiscoveryApiKey();
  const lmServerUrl = lmServerBaseUrlForCatalog();
  const lmServerKey = process.env.LM_SERVER_API_KEY?.trim() || "ollama";
  const ollamaTagsRootEnv = process.env.LM_SERVER_OLLAMA_ROOT?.trim();
  const hadDiscoveryTargets = Boolean(
    ollamaTagsRootEnv || lmServerUrl || groqCfgEarly || googleKeyEarly
  );

  catalogDiscoveryVerbose("model catalog discovery starting", {
    lmServerBaseUrl: lmServerUrl ? "(set)" : "(unset)",
    lmServerOllamaRoot: ollamaTagsRootEnv ? "(set)" : "(unset)",
    groq: groqCfgEarly ? "(set)" : "(unset)",
    google: googleKeyEarly ? "(set)" : "(unset)"
  });

  if (ollamaTagsRootEnv) {
    try {
      const rows = await discoverOllamaTags(ollamaTagsRootEnv);
      live.push(...rows);
      catalogDiscoveryVerbose("LM_SERVER_OLLAMA_ROOT branch", { rows: rows.length });
    } catch (e) {
      degraded = true;
      catalogDiscoveryWarn("LM_SERVER_OLLAMA_ROOT /api/tags discovery failed", e);
    }
  }

  if (lmServerUrl) {
    try {
      const rows = await discoverLmServerModels(
        lmServerUrl.replace(/\/$/, ""),
        lmServerKey
      );
      live.push(...rows);
      catalogDiscoveryVerbose("LM_SERVER_BASE_URL branch", {
        rows: rows.length,
        byKind: countByProviderKind(rows)
      });
    } catch (e) {
      degraded = true;
      catalogDiscoveryWarn(
        "LM_SERVER_BASE_URL discovery failed (see [llm-discovery] logs above if any)",
        e
      );
    }
  }

  const groq = groqCfgEarly;
  if (groq) {
    try {
      const rows = await discoverOpenAiCompatibleModels(
        groq.baseUrl,
        groq.apiKey,
        "groq"
      );
      live.push(...rows);
    } catch (e) {
      degraded = true;
      catalogDiscoveryWarn("Groq model list failed", e);
    }
  }

  const googleKey = googleKeyEarly;
  if (googleKey) {
    try {
      const rows = await discoverGoogleGenerativeModels(googleKey);
      live.push(...rows);
    } catch (e) {
      degraded = true;
      catalogDiscoveryWarn("Google Generative Language model list failed", e);
    }
  }

  if (live.length === 0) {
    if (hadDiscoveryTargets) {
      catalogDiscoveryWarn(
        "Model catalog: all discovery backends returned zero models or failed. Falling back to static defaults.",
        new Error(
          `targets were configured (lm=${Boolean(lmServerUrl)}, ollamaRoot=${Boolean(ollamaTagsRootEnv)}, groq=${Boolean(groqCfgEarly)}, google=${Boolean(googleKeyEarly)})`
        )
      );
    }
    const models = mergeCatalogRows([], fallback);
    return {
      models,
      defaultModelId,
      source: "static",
      degraded: hadDiscoveryTargets ? true : undefined,
      backendReachability: catalogBackendReachability()
    };
  }

  const models = mergeCatalogRows(live, fallback);
  const source: LlmModelCatalogResponse["source"] =
    models.length > live.length ? "mixed" : "live";

  catalogDiscoveryVerbose("model catalog discovery finished", {
    source,
    degraded: degraded || false,
    liveRows: live.length,
    mergedRows: models.length,
    byKind: countByProviderKind(live)
  });

  return {
    models,
    defaultModelId,
    source,
    degraded: degraded || undefined,
    backendReachability: catalogBackendReachability()
  };
}
