import { NextResponse } from "next/server";
import {
  computeLlmModelCatalog,
  type LlmModelCatalogResponse
} from "@ai/llm-model-catalog";

let cache: { expires: number; body: LlmModelCatalogResponse } | null = null;

function catalogCacheTtlMs(): number {
  const raw = process.env.LLM_MODEL_CATALOG_CACHE_MS?.trim();
  const n = raw ? Number(raw) : NaN;
  if (Number.isFinite(n) && n >= 0 && n <= 600_000) return n;
  return 60_000;
}

/** Unified LLM catalog for pickers (server-side discovery; secrets never exposed). */
export async function GET() {
  const ttl = catalogCacheTtlMs();
  const now = Date.now();
  if (ttl > 0 && cache && now < cache.expires) {
    return NextResponse.json(cache.body);
  }
  const body = await computeLlmModelCatalog();
  if (ttl > 0) {
    cache = { expires: now + ttl, body };
  } else {
    cache = null;
  }
  return NextResponse.json(body);
}
