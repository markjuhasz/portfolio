import { sql } from '@/lib/db';
import { getProductByBarcode } from '@/lib/api/openfoodfacts';
import { buildPer100gFromNutriments } from '@/lib/pantry/per-100g-nutriments';
import type { NormalizedProduct } from '@/lib/schemas/product.schema';

export { buildPer100gFromNutriments };

const GENERIC_STORE_SLUG = 'generic';

export interface OpenFoodFactsProduct {
  ean: string;
  name: string;
  nutriscore_grade: string | null;
  per_100g_nutrition: Record<string, number | null>;
  raw: Record<string, unknown>;
  health_flags: string[];
}

/** Build legacy catalog row + raw blob for `store_products` from a normalized OFF product. */
export function openFoodFactsProductFromNormalized(
  n: NormalizedProduct,
  raw: Record<string, unknown>
): OpenFoodFactsProduct {
  const nutriments = (n.nutriments_json ?? {}) as Record<string, unknown>;
  return {
    ean: n.ean,
    name: n.name,
    nutriscore_grade: n.nutriscore_grade,
    per_100g_nutrition: buildPer100gFromNutriments(nutriments),
    raw,
    health_flags: [
      ...n.health_summary.warnings.slice(0, 3),
      ...n.health_summary.positives.slice(0, 2),
    ],
  };
}

export async function fetchOpenFoodFactsProduct(
  ean: string
): Promise<{ ok: true; product: OpenFoodFactsProduct } | { ok: false; error: string }> {
  const result = await getProductByBarcode(ean);
  if (!result.ok) {
    return { ok: false, error: result.error };
  }
  const inner = result.raw.product as Record<string, unknown> | undefined;
  const legacy = openFoodFactsProductFromNormalized(result.product, inner ?? {});
  return { ok: true, product: legacy };
}

/** Resolve generic store id (seed in migration 009). */
async function getGenericStoreId(): Promise<string> {
  const rows = await sql`
    SELECT id FROM public.stores WHERE slug = ${GENERIC_STORE_SLUG} LIMIT 1
  `;
  if (rows[0]?.id) return String((rows[0] as { id: string }).id);
  const inserted = await sql`
    INSERT INTO public.stores (name, slug)
    VALUES ('Generic / unknown', ${GENERIC_STORE_SLUG})
    RETURNING id
  `;
  return String((inserted[0] as { id: string }).id);
}

export async function upsertStoreProductFromOff(
  product: OpenFoodFactsProduct
): Promise<void> {
  const storeId = await getGenericStoreId();
  await sql`
    INSERT INTO public.store_products (
      ean, name, store_id, nutriscore_grade, per_100g_nutrition, raw_off, updated_at
    )
    VALUES (
      ${product.ean},
      ${product.name},
      ${storeId}::uuid,
      ${product.nutriscore_grade},
      ${JSON.stringify(product.per_100g_nutrition)}::jsonb,
      ${JSON.stringify(product.raw)}::jsonb,
      NOW()
    )
    ON CONFLICT (store_id, ean) DO UPDATE SET
      name = EXCLUDED.name,
      nutriscore_grade = EXCLUDED.nutriscore_grade,
      per_100g_nutrition = EXCLUDED.per_100g_nutrition,
      raw_off = EXCLUDED.raw_off,
      updated_at = NOW()
  `;
}

export type StoreOfferMeta = {
  price_huf?: number | null;
  availability_confidence?: number | null;
  aisle_category?: string | null;
  seasonal_score?: number | null;
};

/** Upsert a barcoded offer for a specific chain store (curated catalog + OFF enrichment). */
export async function upsertStoreOfferFromOff(
  storeId: string,
  product: OpenFoodFactsProduct,
  meta: StoreOfferMeta = {}
): Promise<void> {
  await sql`
    INSERT INTO public.store_products (
      ean,
      name,
      store_id,
      nutriscore_grade,
      per_100g_nutrition,
      raw_off,
      price_huf,
      availability_confidence,
      aisle_category,
      seasonal_score,
      updated_at
    )
    VALUES (
      ${product.ean},
      ${product.name},
      ${storeId}::uuid,
      ${product.nutriscore_grade},
      ${JSON.stringify(product.per_100g_nutrition)}::jsonb,
      ${JSON.stringify(product.raw)}::jsonb,
      ${meta.price_huf ?? null},
      ${meta.availability_confidence ?? null},
      ${meta.aisle_category ?? null},
      ${meta.seasonal_score ?? null},
      NOW()
    )
    ON CONFLICT (store_id, ean) DO UPDATE SET
      name = EXCLUDED.name,
      nutriscore_grade = EXCLUDED.nutriscore_grade,
      per_100g_nutrition = EXCLUDED.per_100g_nutrition,
      raw_off = EXCLUDED.raw_off,
      price_huf = EXCLUDED.price_huf,
      availability_confidence = EXCLUDED.availability_confidence,
      aisle_category = EXCLUDED.aisle_category,
      seasonal_score = EXCLUDED.seasonal_score,
      updated_at = NOW()
  `;
}
