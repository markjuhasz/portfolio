/**
 * Cloudflare Workers AI text embeddings (e.g. @cf/google/embeddinggemma-300m).
 * REST: POST /accounts/{account_id}/ai/run/{model} — max 100 strings per request.
 *
 * Env: CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN (or CLOUDFLARE_AUTH_TOKEN).
 */

export const DEFAULT_CLOUDFLARE_EMBEDDING_MODEL =
  '@cf/google/embeddinggemma-300m';

/**
 * Vector width returned by {@link DEFAULT_CLOUDFLARE_EMBEDDING_MODEL} on Workers AI.
 * Must match `retailer_catalog_products.search_embedding` (migration 026, WHA-8).
 */
export const CLOUDFLARE_EMBEDDING_VECTOR_DIMENSION = 768;

/** API hard limit per request. */
export const CLOUDFLARE_EMBED_MAX_BATCH = 100;

/** True when Workers AI embedding calls can be made (used for optional shopping-list fallback). */
export function isCloudflareEmbeddingsConfigured(): boolean {
  const id = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
  const t =
    process.env.CLOUDFLARE_API_TOKEN?.trim() ||
    process.env.CLOUDFLARE_AUTH_TOKEN?.trim();
  return Boolean(id && t);
}

function getAccountId(): string {
  const id = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
  if (!id) {
    throw new Error(
      'CLOUDFLARE_ACCOUNT_ID is required for Cloudflare Workers AI embeddings.'
    );
  }
  return id;
}

function getApiToken(): string {
  const t =
    process.env.CLOUDFLARE_API_TOKEN?.trim() ||
    process.env.CLOUDFLARE_AUTH_TOKEN?.trim();
  if (!t) {
    throw new Error(
      'CLOUDFLARE_API_TOKEN (or CLOUDFLARE_AUTH_TOKEN) is required for Cloudflare Workers AI.'
    );
  }
  return t;
}

/**
 * Build `/accounts/{id}/ai/run/{model}` so slashes in model id are path segments.
 * Encoding the whole model as one segment (`%40cf%2Fgoogle%2F...`) returns 7000 No route for that URI.
 */
function runUrl(model: string): string {
  const accountId = getAccountId();
  const trimmed = model.trim();
  const segments = trimmed.split('/').map((s) => encodeURIComponent(s));
  return `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${segments.join('/')}`;
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

export type CloudflareEmbeddingResult = {
  /** shape from API, e.g. [n, dim] */
  shape?: number[];
  data: number[][];
};

function parseEmbeddingResponse(json: unknown): CloudflareEmbeddingResult {
  const root = json as Record<string, unknown>;
  const r = root.result;
  const payload =
    r != null && typeof r === 'object' && !Array.isArray(r)
      ? (r as Record<string, unknown>)
      : root;
  const data = payload.data as unknown;
  if (!Array.isArray(data) || data.length === 0) {
    throw new Error(
      'Cloudflare embeddings: missing or empty data array in response'
    );
  }
  const first = data[0];
  if (!Array.isArray(first)) {
    throw new Error('Cloudflare embeddings: expected data[][number]');
  }
  const shape = Array.isArray(payload.shape)
    ? (payload.shape as number[])
    : undefined;
  return { shape, data: data as number[][] };
}

/**
 * Embed many strings in chunks of at most `maxBatch` (100 for embeddinggemma).
 */
export async function embedTextsCloudflare(
  texts: string[],
  options?: {
    model?: string;
    maxBatch?: number;
    /** Pause between HTTP calls (ms) — helps low TPM tiers. */
    gapMs?: number;
    onProgress?: (done: number, total: number) => void;
  }
): Promise<number[][]> {
  const model =
    process.env.CLOUDFLARE_EMBEDDING_MODEL?.trim() ||
    options?.model ||
    DEFAULT_CLOUDFLARE_EMBEDDING_MODEL;
  const maxBatch = Math.min(
    CLOUDFLARE_EMBED_MAX_BATCH,
    Math.max(1, options?.maxBatch ?? CLOUDFLARE_EMBED_MAX_BATCH)
  );
  const gapMs = Math.max(0, options?.gapMs ?? 0);
  const token = getApiToken();
  const url = runUrl(model);

  const normalized = texts.map((t) => {
    const s = String(t ?? '').trim();
    return s.length > 0 ? s : '.';
  });

  const out: number[][] = [];
  const total = normalized.length;
  let done = 0;

  for (let i = 0; i < normalized.length; i += maxBatch) {
    if (gapMs > 0 && i > 0) {
      await sleep(gapMs);
    }
    const chunk = normalized.slice(i, i + maxBatch);
    let attempt = 0;
    const maxAttempts = 6;
    for (;;) {
      attempt += 1;
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ text: chunk }),
      });

      const rawText = await res.text();
      let json: unknown;
      try {
        json = JSON.parse(rawText) as unknown;
      } catch {
        throw new Error(
          `Cloudflare embeddings: non-JSON response (${res.status}): ${rawText.slice(0, 400)}`
        );
      }

      if (!res.ok) {
        const retry =
          res.status === 429 ||
          res.status === 503 ||
          (res.status >= 500 && res.status < 600);
        if (retry && attempt < maxAttempts) {
          const wait =
            Math.min(60_000, 800 * 2 ** (attempt - 1)) +
            Math.floor(Math.random() * 400);
          await sleep(wait);
          continue;
        }
        throw new Error(
          `Cloudflare embeddings failed (${res.status}): ${rawText.slice(0, 800)}`
        );
      }

      const root = json as Record<string, unknown>;
      if (root.success === false) {
        const errs = root.errors;
        throw new Error(
          `Cloudflare embeddings: success=false ${JSON.stringify(errs ?? root).slice(0, 600)}`
        );
      }

      const { data } = parseEmbeddingResponse(json);
      if (data.length !== chunk.length) {
        throw new Error(
          `Cloudflare embeddings: expected ${chunk.length} vectors, got ${data.length}`
        );
      }
      for (const row of data) {
        out.push(row);
      }
      done += chunk.length;
      options?.onProgress?.(done, total);
      break;
    }
  }

  return out;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const d = Math.sqrt(na) * Math.sqrt(nb);
  return d === 0 ? 0 : dot / d;
}

export function topKByCosine(
  query: number[],
  candidates: number[][],
  k: number,
  minSim: number
): { index: number; sim: number }[] {
  const scored = candidates.map((vec, index) => ({
    index,
    sim: cosineSimilarity(query, vec),
  }));
  scored.sort((x, y) => y.sim - x.sim);
  return scored.filter((x) => x.sim >= minSim).slice(0, k);
}
