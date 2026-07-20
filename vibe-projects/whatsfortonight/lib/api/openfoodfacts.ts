import { getProductCacheRow, setProductCache, ttlDays, logApiRequest } from '@/lib/cache/external-cache';
import { mapOpenFoodFactsProductV2 } from '@/lib/mappers/product.mapper';
import type { NormalizedProduct } from '@/lib/schemas/product.schema';

export const openFoodFactsEndpoints = {
  productV2: (barcode: string) =>
    `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(barcode)}`,
  /** Legacy v0 — kept for reference */
  productV0: (barcode: string) =>
    `https://world.openfoodfacts.org/api/v0/product/${encodeURIComponent(barcode)}.json`,
  searchCgi:
    'https://world.openfoodfacts.org/cgi/search.pl',
} as const;

export type OffV2Response = {
  status?: number;
  product?: Record<string, unknown>;
  status_verbose?: string;
};

export async function getProductByBarcode(
  barcode: string
): Promise<{ ok: true; product: NormalizedProduct; raw: OffV2Response } | { ok: false; error: string }> {
  const clean = barcode.replace(/\D/g, '');
  if (clean.length < 8) {
    return { ok: false, error: 'Invalid barcode' };
  }

  const cacheKey = clean;
  const cached = await getProductCacheRow('openfoodfacts', cacheKey);
  if (cached?.normalized_json && typeof cached.normalized_json === 'object') {
    return {
      ok: true,
      product: cached.normalized_json as NormalizedProduct,
      raw: cached.raw_json as OffV2Response,
    };
  }

  const url = openFoodFactsEndpoints.productV2(clean);
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), 15_000);
  const started = Date.now();
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    const durationMs = Date.now() - started;
    void logApiRequest({
      provider: 'openfoodfacts',
      endpoint: '/api/v2/product',
      statusCode: res.status,
      durationMs,
    });
    if (!res.ok) {
      return { ok: false, error: `HTTP ${res.status}` };
    }
    const data = (await res.json()) as OffV2Response;
    if (data.status !== 1 || !data.product) {
      return { ok: false, error: 'Product not found' };
    }
    const normalized = mapOpenFoodFactsProductV2(clean, data as unknown as Record<string, unknown>);
    if (!normalized) {
      return { ok: false, error: 'Could not normalize product' };
    }
    try {
      await setProductCache(
        'openfoodfacts',
        cacheKey,
        data,
        normalized,
        ttlDays(30)
      );
    } catch {
      /* optional */
    }
    return { ok: true, product: normalized, raw: data };
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Request failed';
    return { ok: false, error: msg };
  } finally {
    clearTimeout(t);
  }
}

/**
 * Simple text search via search.pl — OFF API evolves; this stays behind one abstraction.
 */
export async function searchProducts(
  query: string,
  _country?: string
): Promise<NormalizedProduct[]> {
  const q = query.trim();
  void _country;
  if (q.length < 2) return [];

  const params = new URLSearchParams({
    action: 'process',
    json: '1',
    search_terms: q,
    page_size: '20',
  });
  const url = `${openFoodFactsEndpoints.searchCgi}?${params.toString()}`;
  const started = Date.now();
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), 15_000);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    void logApiRequest({
      provider: 'openfoodfacts',
      endpoint: 'search.pl',
      statusCode: res.status,
      durationMs: Date.now() - started,
    });
    if (!res.ok) return [];
    const data = await res.json();
    const products = (data.products ?? []) as Record<string, unknown>[];
    const out: NormalizedProduct[] = [];
    for (const p of products) {
      const code = String(p.code ?? '');
      if (!code) continue;
      const synthetic = { product: p, status: 1 };
      const n = mapOpenFoodFactsProductV2(code, synthetic as unknown as Record<string, unknown>);
      if (n) out.push(n);
    }
    return out;
  } catch (e) {
    console.error('Open Food Facts searchProducts:', e);
    return [];
  } finally {
    clearTimeout(t);
  }
}

export { mapOpenFoodFactsProductV2 as mapProductHealth } from '@/lib/mappers/product.mapper';
