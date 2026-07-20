import { embedTextsOpenAICompatible } from "./embeddings-openai.js";
import { embedTextsOllamaNative } from "./embeddings-ollama-native.js";
import {
  looksLikeOllamaOpenAiShim,
  openAiCompatibleBaseToOllamaApiRoot
} from "./llm-server-detection.js";

/** Local OpenAI-compatible embeddings (Ollama default; same `/v1/embeddings` contract). */
export type EmbeddingProviderName = "ollama";

let warnedGroqEmbedding = false;
let warnedCloudflareRemoved = false;
let warnedLmStudioAlias = false;

function embeddingFetchTimeoutMs(): number {
  const raw = process.env.EMBEDDING_TIMEOUT_MS?.trim();
  if (raw) {
    const n = Number.parseInt(raw, 10);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return 120_000;
}

/**
 * `openai` — `POST /v1/embeddings` (OpenAI-compatible, Ollama shim, LM Studio, vLLM).
 * `ollama_native` — `POST /api/embed` on the Ollama server root.
 * `auto` (default) — use native when `LM_SERVER_BASE_URL` looks like Ollama’s `…/v1` shim, else OpenAI-compatible.
 */
export function getEmbeddingTransportFromEnv():
  | "openai"
  | "ollama_native"
  | "auto" {
  const v = (process.env.LM_EMBEDDING_TRANSPORT ?? "auto")
    .toLowerCase()
    .trim();
  if (v === "openai" || v === "openai_compatible" || v === "v1") {
    return "openai";
  }
  if (v === "ollama" || v === "ollama_native" || v === "native") {
    return "ollama_native";
  }
  return "auto";
}

/**
 * Resolve embedding backend from env for RAG (worker + web server routes).
 *
 * Only **local** OpenAI-compatible `/v1/embeddings` via `LM_SERVER_BASE_URL` +
 * `LM_SERVER_EMBEDDING_MODEL` is supported. Treat `EMBEDDING_PROVIDER=ollama` as the
 * canonical name; `lmstudio` / `lm_server` / `lm-studio` are accepted aliases (deprecated spelling).
 *
 * `EMBEDDING_PROVIDER=groq` or `cloudflare` logs a deprecation/removal warning once; behavior is
 * always the local path when vars are set.
 */
export function getEmbeddingProviderFromEnv(): EmbeddingProviderName {
  const v = (process.env.EMBEDDING_PROVIDER ?? "").toLowerCase().trim();

  if (v === "groq") {
    if (!warnedGroqEmbedding) {
      warnedGroqEmbedding = true;
      console.warn(
        "[embeddings] EMBEDDING_PROVIDER=groq is deprecated; use ollama with LM_SERVER_BASE_URL + LM_SERVER_EMBEDDING_MODEL."
      );
    }
  }

  if (v === "cloudflare" || v === "workers-ai" || v === "cf") {
    if (!warnedCloudflareRemoved) {
      warnedCloudflareRemoved = true;
      console.warn(
        "[embeddings] Cloudflare Workers AI embeddings are no longer supported; use local Ollama-compatible LM_SERVER_* embeddings."
      );
    }
  }

  if (v === "lmstudio" || v === "lm_server" || v === "lm-studio") {
    if (!warnedLmStudioAlias) {
      warnedLmStudioAlias = true;
      console.warn(
        "[embeddings] EMBEDDING_PROVIDER=lmstudio is deprecated; use ollama (same local OpenAI-compatible server)."
      );
    }
  }

  return "ollama";
}

/** True if `embedTextsForRag` can run (required env vars present). */
export function isRagEmbeddingConfigured(): boolean {
  return Boolean(
    process.env.LM_SERVER_BASE_URL?.trim() &&
    process.env.LM_SERVER_EMBEDDING_MODEL?.trim()
  );
}

export async function embedTextsForRag(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];

  const baseUrl = process.env.LM_SERVER_BASE_URL?.trim();
  const model =
    process.env.LM_SERVER_EMBEDDING_MODEL?.trim() ||
    process.env.EMBEDDING_MODEL?.trim() ||
    process.env.GROQ_EMBEDDING_MODEL?.trim();
  if (!baseUrl || !model) {
    console.warn(
      "[embeddings] LM_SERVER_BASE_URL or LM_SERVER_EMBEDDING_MODEL missing for local embeddings"
    );
    return [];
  }
  const transport = getEmbeddingTransportFromEnv();
  const useNative =
    transport === "ollama_native" ||
    (transport === "auto" &&
      looksLikeOllamaOpenAiShim(baseUrl) &&
      Boolean(openAiCompatibleBaseToOllamaApiRoot(baseUrl)));

  if (useNative) {
    const root =
      openAiCompatibleBaseToOllamaApiRoot(baseUrl) ??
      baseUrl.replace(/\/$/, "").replace(/\/v1$/i, "");
    return embedTextsOllamaNative(texts, {
      ollamaRootUrl: root,
      model,
      timeoutMs: embeddingFetchTimeoutMs()
    });
  }

  const apiKey = process.env.LM_SERVER_API_KEY?.trim() || "ollama";
  return embedTextsOpenAICompatible(texts, {
    baseUrl: baseUrl.replace(/\/$/, ""),
    apiKey,
    model,
    timeoutMs: embeddingFetchTimeoutMs()
  });
}

/** Match pgvector `vector(768)` storage used by `ResearchEmbedding` / `ArtifactRetrievalChunk`. */
const RAG_EMBEDDING_DIM = 768;

/**
 * Truncate/pad embedding vectors to the dimension stored in Postgres.
 * Prefer an embedding model that natively outputs 768 dimensions.
 */
export function normalizeEmbeddingForRag(vec: number[]): number[] {
  if (vec.length === RAG_EMBEDDING_DIM) return vec;
  if (vec.length > RAG_EMBEDDING_DIM) {
    console.warn(
      `[embeddings] truncating embedding length ${vec.length} -> ${RAG_EMBEDDING_DIM}`
    );
    return vec.slice(0, RAG_EMBEDDING_DIM);
  }
  const out = [...vec];
  while (out.length < RAG_EMBEDDING_DIM) out.push(0);
  return out;
}
