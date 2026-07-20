/**
 * Aldi HU catalog match using the same signal as GET /api/stores/catalog?semantic=1:
 * Cloudflare query embedding + `retailer_catalog_products.search_embedding` (pgvector).
 * Used by recipe → shopping list resolution after lexical LIKE misses (e.g. "carrots" → Sárgarépa).
 */

import { sql } from '@/lib/db';
import {
  CLOUDFLARE_EMBEDDING_VECTOR_DIMENSION,
  DEFAULT_CLOUDFLARE_EMBEDDING_MODEL,
  embedTextsCloudflare,
  isCloudflareEmbeddingsConfigured,
} from '@/lib/ingestion/cloudflare-embeddings';
import { sqlGroceryKindFilter } from '@/lib/retail/catalog-storefront-sql';
import {
  hybridPairPassesProductGuards,
  type IngredientRow,
} from '@/lib/ingestion/retailer-map-match-filters';

function envDisabled(): boolean {
  const v = process.env.SHOPPING_CATALOG_PGVECTOR?.trim().toLowerCase();
  return v === '0' || v === 'false' || v === 'off';
}

/** Reject neighbors weaker than this (cosine distance from pgvector `<=>`). */
function maxCosineDistance(): number {
  const n = Number(process.env.SHOPPING_CATALOG_PGVECTOR_MAX_DISTANCE?.trim());
  if (Number.isFinite(n) && n > 0 && n <= 2) return n;
  return 0.62;
}

function mappingForSimilarity(sim: number): 'exact' | 'substitute' | 'broad_match' {
  if (sim >= 0.72) return 'exact';
  if (sim >= 0.52) return 'substitute';
  return 'broad_match';
}

export async function loadIngredientRowById(id: string): Promise<IngredientRow | null> {
  const rows = (await sql`
    SELECT id::text, name, category
    FROM public.ingredients
    WHERE id = ${id}::uuid
    LIMIT 1
  `) as { id: string; name: string; category: string | null }[];
  const r = rows[0];
  if (!r?.name?.trim()) return null;
  return { id: r.id, name: r.name, category: r.category ?? '' };
}

/**
 * Best storefront catalog row for an ingredient line, via chain-wide vector search.
 * Persists `retailer_catalog_ingredient_map` when `resolvedIngredientId` is set (same as lexical path).
 */
export async function tryResolveAldiCatalogByPgvectorIngredientQuery(input: {
  ingredientName: string;
  storeChainLower: string;
  resolvedIngredientId: string | null;
}): Promise<{ id: string; name: string; en_name: string | null } | null> {
  if (envDisabled() || !isCloudflareEmbeddingsConfigured()) return null;
  if (input.storeChainLower !== 'aldi') return null;

  const raw = input.ingredientName.trim();
  if (raw.length < 2) return null;

  let ingRow: IngredientRow | null = null;
  if (input.resolvedIngredientId) {
    ingRow = await loadIngredientRowById(input.resolvedIngredientId);
  }

  let embedText = raw;
  if (ingRow && ingRow.name.trim().toLowerCase() !== raw.toLowerCase()) {
    embedText = `${raw} · ${ingRow.name.trim()}`;
  }

  const chain = input.storeChainLower.trim().toLowerCase();
  const gWhere = sqlGroceryKindFilter('groceries');

  const model =
    process.env.CLOUDFLARE_EMBEDDING_MODEL?.trim() ||
    DEFAULT_CLOUDFLARE_EMBEDDING_MODEL;

  let vecs: number[][];
  try {
    vecs = await embedTextsCloudflare([embedText], { model, maxBatch: 1 });
  } catch (e) {
    console.warn(
      '[shopping] pgvector catalog embed failed:',
      e instanceof Error ? e.message : e
    );
    return null;
  }

  const qv = vecs[0];
  if (!qv || qv.length !== CLOUDFLARE_EMBEDDING_VECTOR_DIMENSION) return null;

  const vecStr = `[${qv.map((x) => (Number.isFinite(x) ? x : 0)).join(',')}]`;
  const maxD = maxCosineDistance();

  const rows = (await sql`
    SELECT id::text, name, en_name,
           (p.search_embedding <=> CAST(${vecStr} AS vector)) AS cos_dist
    FROM public.retailer_catalog_products p
    WHERE lower(trim(p.store_chain)) = ${chain}
      AND p.region = 'HU'
      AND ${gWhere}
      AND p.search_embedding IS NOT NULL
    ORDER BY cos_dist
    LIMIT 32
  `) as {
    id: string;
    name: string;
    en_name: string | null;
    cos_dist: string | number;
  }[];

  const viable = rows.filter((r) => {
    const d = typeof r.cos_dist === 'string' ? parseFloat(r.cos_dist) : r.cos_dist;
    return Number.isFinite(d) && d <= maxD;
  });
  if (viable.length === 0) return null;

  let chosen: (typeof viable)[0] | null = null;
  if (ingRow) {
    chosen =
      viable.find((r) =>
        hybridPairPassesProductGuards(
          `${r.name} ${r.en_name ?? ''}`.trim(),
          ingRow!
        )
      ) ?? null;
  } else {
    chosen = viable[0] ?? null;
  }
  if (!chosen) return null;

  const dist =
    typeof chosen.cos_dist === 'string' ? parseFloat(chosen.cos_dist) : chosen.cos_dist;
  const sim = Math.max(0, Math.min(1, 1 - dist));
  const mtype = mappingForSimilarity(sim);

  if (input.resolvedIngredientId) {
    try {
      await sql`
        INSERT INTO public.retailer_catalog_ingredient_map (
          retailer_catalog_product_id,
          ingredient_id,
          mapping_type,
          confidence
        )
        VALUES (
          ${chosen.id}::uuid,
          ${input.resolvedIngredientId}::uuid,
          ${mtype}::public.retailer_ingredient_mapping_type,
          ${sim}
        )
        ON CONFLICT (retailer_catalog_product_id, ingredient_id) DO UPDATE SET
          mapping_type = EXCLUDED.mapping_type,
          confidence = GREATEST(
            retailer_catalog_ingredient_map.confidence,
            EXCLUDED.confidence
          )
      `;
    } catch (e) {
      console.warn(
        '[shopping] Could not persist pgvector catalog map:',
        e instanceof Error ? e.message : e
      );
    }
  }

  return {
    id: chosen.id,
    name: chosen.name,
    en_name: chosen.en_name,
  };
}
