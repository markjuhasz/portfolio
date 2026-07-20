/**
 * When map + LIKE + pgvector (`search_embedding`) still miss, score a capped slice of Aldi
 * catalog SKUs with the same Cloudflare hybrid signal as `aldi:map-ingredients --embeddings`,
 * then persist a hit to `retailer_catalog_ingredient_map` so the next request uses primary matching.
 */

import { sql } from '@/lib/db';
import {
  cosineSimilarity,
  DEFAULT_CLOUDFLARE_EMBEDDING_MODEL,
  embedTextsCloudflare,
  isCloudflareEmbeddingsConfigured,
} from '@/lib/ingestion/cloudflare-embeddings';
import { diceTokenOverlap } from '@/lib/ingestion/retailer-ingredient-hybrid';
import { matchTextForRetailerIngredientMapping } from '@/lib/ingestion/retailer-product-match-text';
import {
  hybridPairPassesProductGuards,
  type IngredientRow,
} from '@/lib/ingestion/retailer-map-match-filters';

type CatalogRow = {
  id: string;
  name: string;
  category: string | null;
  breadcrumbs_json: unknown;
  en_name: string | null;
};

function mappingForHybrid(sim: number): 'exact' | 'substitute' | 'broad_match' {
  if (sim >= 0.72) return 'exact';
  if (sim >= 0.48) return 'substitute';
  return 'broad_match';
}

function envDisabled(): boolean {
  const v = process.env.SHOPPING_CATALOG_EMBED_FALLBACK?.trim().toLowerCase();
  return v === '0' || v === 'false' || v === 'off';
}

function productCap(): number {
  const n = Number(process.env.SHOPPING_CATALOG_EMBED_PRODUCT_CAP?.trim());
  if (Number.isFinite(n) && n >= 20) return Math.min(600, n);
  return 350;
}

function minHybrid(): number {
  const n = Number(process.env.SHOPPING_CATALOG_EMBED_MIN_HYBRID?.trim());
  if (Number.isFinite(n) && n > 0 && n < 1) return n;
  return 0.34;
}

function weightCos(): number {
  const n = Number(process.env.INGREDIENT_HYBRID_WEIGHT_COS?.trim());
  if (Number.isFinite(n) && n >= 0.2 && n <= 0.95) return n;
  return 0.55;
}

/**
 * Returns a catalog row + persists map row when Cloudflare is configured and a confident hybrid hit exists.
 */
export async function tryResolveAldiCatalogByEmbeddingFallback(input: {
  ingredientId: string;
}): Promise<{ id: string; name: string; en_name: string | null } | null> {
  if (envDisabled() || !isCloudflareEmbeddingsConfigured()) return null;

  const ingRows = (await sql`
    SELECT id::text, name, category
    FROM public.ingredients
    WHERE id = ${input.ingredientId}::uuid
    LIMIT 1
  `) as { id: string; name: string; category: string | null }[];

  const ing = ingRows[0];
  if (!ing?.name?.trim()) return null;

  const ingRow: IngredientRow = {
    id: ing.id,
    name: ing.name,
    category: ing.category ?? '',
  };

  const cap = productCap();
  const products = (await sql`
    SELECT id::text, name, category, breadcrumbs_json, en_name
    FROM public.retailer_catalog_products
    WHERE lower(trim(store_chain)) = 'aldi'
      AND COALESCE(grocery_kind, 'unknown') <> 'non_food'
    ORDER BY last_seen_at DESC NULLS LAST, name
    LIMIT ${cap}
  `) as CatalogRow[];

  if (products.length === 0) return null;

  const prodLines = products.map((p) =>
    matchTextForRetailerIngredientMapping(p.name, p.breadcrumbs_json, p.en_name)
  );

  const model =
    process.env.CLOUDFLARE_EMBEDDING_MODEL?.trim() ||
    DEFAULT_CLOUDFLARE_EMBEDDING_MODEL;
  const wC = weightCos();
  const wD = 1 - wC;
  const minH = minHybrid();

  const texts = [ing.name.trim(), ...prodLines];
  let vecs: number[][];
  try {
    vecs = await embedTextsCloudflare(texts, {
      model,
      gapMs: Number(process.env.SHOPPING_CATALOG_EMBED_GAP_MS?.trim()) || 0,
    });
  } catch (e) {
    console.warn(
      '[shopping] Aldi catalog embedding fallback failed:',
      e instanceof Error ? e.message : e
    );
    return null;
  }

  const ingVec = vecs[0];
  if (!ingVec) return null;

  let bestI = -1;
  let bestSim = -1;
  for (let i = 0; i < products.length; i++) {
    const pv = vecs[i + 1];
    if (!pv) continue;
    const cos = cosineSimilarity(ingVec, pv);
    const dice = diceTokenOverlap(ing.name, prodLines[i]);
    const sim = wC * cos + wD * dice;
    if (sim > bestSim) {
      bestSim = sim;
      bestI = i;
    }
  }

  if (bestI < 0 || bestSim < minH) return null;

  const p = products[bestI];
  if (
    !hybridPairPassesProductGuards(
      `${p.name} ${p.en_name ?? ''}`.trim(),
      ingRow
    )
  )
    return null;

  const mtype = mappingForHybrid(bestSim);

  try {
    await sql`
      INSERT INTO public.retailer_catalog_ingredient_map (
        retailer_catalog_product_id,
        ingredient_id,
        mapping_type,
        confidence
      )
      VALUES (
        ${p.id}::uuid,
        ${input.ingredientId}::uuid,
        ${mtype}::public.retailer_ingredient_mapping_type,
        ${bestSim}
      )
      ON CONFLICT (retailer_catalog_product_id, ingredient_id) DO UPDATE SET
        mapping_type = EXCLUDED.mapping_type,
        confidence = EXCLUDED.confidence
    `;
  } catch (e) {
    console.warn(
      '[shopping] Could not save embedding fallback map:',
      e instanceof Error ? e.message : e
    );
  }

  return { id: p.id, name: p.name, en_name: p.en_name };
}
