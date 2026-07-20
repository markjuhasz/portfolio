/**
 * Env-tunable throughput for Aldi ingestion (defaults are more aggressive than legacy 450ms + serial Neon).
 *
 * ALDI_CATEGORY_DELAY_MS — pause after each ROKSH CategoryProductList call (rate limit shopservice). Default 90.
 * ALDI_PRODUCT_CONCURRENCY — parallel saveParsedProductPipeline calls per category chunk. Default 12 (max 32).
 * ALDI_HTML_CONCURRENCY — parallel HTML fetches in fetch-product-pages. Default 8.
 * ALDI_HTML_MIN_GAP_MS / ALDI_HTML_MAX_GAP_MS — jitter between HTML requests (retail client). Default 350–900 ms.
 * ALDI_OFF_DELAY_MS — pause between Open Food Facts API calls. Default 180.
 * ALDI_DISCOVER_CONCURRENCY — parallel Neon upserts in discover-categories. Default 12 (max 32).
 */

export function aldiCategoryApiDelayMs(): number {
  const raw = process.env.ALDI_CATEGORY_DELAY_MS?.trim();
  if (raw === '0') return 0;
  if (raw && /^\d+$/.test(raw)) return Math.min(30_000, Number(raw));
  return 90;
}

export function aldiRokshUpsertConcurrency(): number {
  const raw = process.env.ALDI_PRODUCT_CONCURRENCY?.trim();
  if (raw && /^\d+$/.test(raw)) return Math.min(32, Math.max(1, Number(raw)));
  return 12;
}

export function aldiHtmlFetchConcurrency(): number {
  const raw = process.env.ALDI_HTML_CONCURRENCY?.trim();
  if (raw && /^\d+$/.test(raw)) return Math.min(24, Math.max(1, Number(raw)));
  return 8;
}

export function aldiHtmlFetchGapMs(): { min: number; max: number } {
  const minRaw = process.env.ALDI_HTML_MIN_GAP_MS?.trim();
  const maxRaw = process.env.ALDI_HTML_MAX_GAP_MS?.trim();
  const min = minRaw && /^\d+$/.test(minRaw) ? Number(minRaw) : 350;
  const max = maxRaw && /^\d+$/.test(maxRaw) ? Number(maxRaw) : 900;
  return min <= max ? { min, max } : { min: 350, max: 900 };
}

export function aldiOpenFoodFactsDelayMs(): number {
  const raw = process.env.ALDI_OFF_DELAY_MS?.trim();
  if (raw && /^\d+$/.test(raw)) return Math.min(5000, Math.max(0, Number(raw)));
  return 180;
}

export function aldiDiscoverConcurrency(): number {
  const raw = process.env.ALDI_DISCOVER_CONCURRENCY?.trim();
  if (raw && /^\d+$/.test(raw)) return Math.min(32, Math.max(1, Number(raw)));
  return 12;
}
