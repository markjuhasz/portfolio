import { mapOpenFoodFactsProductV2 } from '@/lib/mappers/product.mapper';
import type { NormalizedProduct } from '@/lib/schemas/product.schema';

/** Rebuild normalized OFF data from `store_products.raw_off` (inner product JSON). */
export function normalizedProductFromStoredRaw(
  ean: string,
  rawOff: unknown
): NormalizedProduct | null {
  if (rawOff == null || typeof rawOff !== 'object') return null;
  try {
    return mapOpenFoodFactsProductV2(ean, { product: rawOff as Record<string, unknown> });
  } catch {
    return null;
  }
}
