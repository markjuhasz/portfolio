import { sql } from '@/lib/db';
import {
  CLOUDFLARE_EMBEDDING_VECTOR_DIMENSION,
  embedTextsCloudflare,
  isCloudflareEmbeddingsConfigured,
} from '@/lib/ingestion/cloudflare-embeddings';
import { sqlGroceryKindFilter } from '@/lib/retail/catalog-storefront-sql';
import type { ShoppingProductPick } from '@/lib/shopping/from-plan';
import { sortRowsBySemanticThenName } from '@/lib/shopping/catalog-query-product-rank';

const MAX = 15;

type CatalogRow = {
  id: string;
  name: string;
  en_name: string | null;
  barcode_hint: string | null;
  price: string | number | null;
  promo_price: string | number | null;
  nut_nutriscore_grade: string | null;
  sem_dist: number;
};

function priceHufFromRow(row: CatalogRow): number | null {
  const raw =
    row.promo_price != null && String(row.promo_price) !== ''
      ? row.promo_price
      : row.price;
  if (raw == null || raw === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

function nutriscoreFromRow(row: CatalogRow): string | null {
  const g = row.nut_nutriscore_grade?.trim().toLowerCase().slice(0, 1);
  if (g === 'a' || g === 'b' || g === 'c' || g === 'd' || g === 'e') return g;
  return null;
}

async function resolveShelfPickForCatalog(
  storeId: string,
  catalogId: string
): Promise<Pick<ShoppingProductPick, 'ean' | 'name' | 'nutriscore_grade' | 'price_huf'> | null> {
  const rows = (await sql`
    WITH cand AS (
      SELECT DISTINCT regexp_replace(trim(m.open_food_facts_barcode), '[^0-9]', '', 'g') AS digits
      FROM public.retailer_catalog_off_matching m
      WHERE m.retailer_catalog_product_id = ${catalogId}::uuid
        AND m.open_food_facts_barcode IS NOT NULL
        AND trim(m.open_food_facts_barcode) <> ''
      UNION
      SELECT DISTINCT regexp_replace(trim(p.barcode_hint), '[^0-9]', '', 'g')
      FROM public.retailer_catalog_products p
      WHERE p.id = ${catalogId}::uuid
        AND p.barcode_hint IS NOT NULL
        AND trim(p.barcode_hint) <> ''
    )
    SELECT sp.ean, sp.name, sp.nutriscore_grade, sp.price_huf
    FROM public.store_products sp
    INNER JOIN cand ON regexp_replace(sp.ean, '[^0-9]', '', 'g') = cand.digits
    WHERE sp.store_id = ${storeId}::uuid
      AND length(cand.digits) >= 8
    LIMIT 1
  `) as {
    ean: string;
    name: string;
    nutriscore_grade: string | null;
    price_huf: string | number | null;
  }[];
  const r = rows[0];
  if (!r?.ean) return null;
  return {
    ean: r.ean,
    name: r.name,
    nutriscore_grade: r.nutriscore_grade,
    price_huf: r.price_huf != null ? Number(r.price_huf) : null,
  };
}

function rowToPick(
  row: CatalogRow,
  shelf: Awaited<ReturnType<typeof resolveShelfPickForCatalog>>
): ShoppingProductPick {
  if (shelf) {
    return {
      ean: shelf.ean,
      name: shelf.name,
      nutriscore_grade: shelf.nutriscore_grade,
      price_huf: shelf.price_huf,
      seasonal_score: null,
      availability_confidence: null,
      pack_size: null,
      pack_unit: null,
      retailer_catalog_product_id: row.id,
    };
  }
  return {
    ean: '',
    name: row.name,
    nutriscore_grade: nutriscoreFromRow(row),
    price_huf: priceHufFromRow(row),
    seasonal_score: null,
    availability_confidence: null,
    pack_size: null,
    pack_unit: null,
    retailer_catalog_product_id: row.id,
  };
}

async function lexicalFallbackCatalogRows(
  chain: string,
  pattern: string,
  limit: number
): Promise<CatalogRow[]> {
  const pat = `%${pattern.toLowerCase()}%`;
  const qExact = pattern.trim().toLowerCase();
  const prefixLike = `${qExact}%`;
  const gWhere = sqlGroceryKindFilter('groceries');
  return (await sql`
    SELECT
      p.id,
      p.name,
      p.en_name,
      p.barcode_hint,
      pr.price,
      pr.currency,
      pr.promo_price,
      n.nutriscore_grade AS nut_nutriscore_grade,
      0::float8 AS sem_dist
    FROM public.retailer_catalog_products p
    LEFT JOIN LATERAL (
      SELECT price, currency, promo_price
      FROM public.retailer_catalog_prices
      WHERE retailer_catalog_product_id = p.id
      ORDER BY scraped_at DESC
      LIMIT 1
    ) pr ON true
    LEFT JOIN public.retailer_catalog_nutrition n
      ON n.retailer_catalog_product_id = p.id
    WHERE p.store_chain = ${chain}
      AND p.region = 'HU'
      AND ${gWhere}
      AND (
        lower(p.name) LIKE lower(${pat})
        OR lower(coalesce(p.en_name, '')) LIKE lower(${pat})
      )
    ORDER BY
      CASE
        WHEN lower(trim(p.name)) = ${qExact} THEN 0
        WHEN lower(trim(coalesce(p.en_name, ''))) = ${qExact} THEN 0
        WHEN lower(p.name) LIKE lower(${prefixLike}) THEN 1
        WHEN lower(coalesce(p.en_name, '')) LIKE lower(${prefixLike}) THEN 1
        WHEN lower(p.name) LIKE lower(${pat}) THEN 2
        WHEN lower(coalesce(p.en_name, '')) LIKE lower(${pat}) THEN 3
        ELSE 4
      END,
      length(p.name) ASC
    LIMIT ${limit}
  `) as CatalogRow[];
}

async function shelfLexicalFallback(
  storeId: string,
  query: string,
  limit: number
): Promise<ShoppingProductPick[]> {
  const pat = `%${query.toLowerCase()}%`;
  const qLo = query.trim().toLowerCase();
  const prefixLike = `${qLo}%`;
  const rows = (await sql`
    SELECT ean, name, nutriscore_grade, price_huf, seasonal_score, availability_confidence
    FROM public.store_products
    WHERE store_id = ${storeId}::uuid
      AND lower(name) LIKE lower(${pat})
    ORDER BY
      CASE
        WHEN lower(trim(name)) = ${qLo} THEN 0
        WHEN lower(name) LIKE lower(${prefixLike}) THEN 1
        ELSE 2
      END,
      lower(name)
    LIMIT ${limit}
  `) as {
    ean: string;
    name: string;
    nutriscore_grade: string | null;
    price_huf: string | number | null;
    seasonal_score: number | null;
    availability_confidence: number | null;
  }[];
  return rows.map((r) => ({
    ean: r.ean,
    name: r.name,
    nutriscore_grade: r.nutriscore_grade,
    price_huf: r.price_huf != null ? Number(r.price_huf) : null,
    seasonal_score: r.seasonal_score,
    availability_confidence: r.availability_confidence,
    pack_size: null,
    pack_unit: null,
    retailer_catalog_product_id: null,
  }));
}

/**
 * Up to `limit` (max 15) storefront matches for an ingredient-style query: prefers pgvector
 * semantic order when embeddings + Cloudflare are available, else lexical storefront LIKE,
 * then shelf `store_products` LIKE so callers always get at least one row when anything matches.
 */
export async function fetchIngredientSemanticStorePicks(input: {
  storeId: string;
  query: string;
  limit?: number;
}): Promise<{
  picks: ShoppingProductPick[];
  semantic_applied: boolean;
  reason: string | null;
}> {
  const q = input.query.trim();
  const limit = Math.min(MAX, Math.max(1, input.limit ?? MAX));
  if (q.length < 2) {
    return { picks: [], semantic_applied: false, reason: 'query_too_short' };
  }

  const storeRows = await sql`
    SELECT lower(trim(coalesce(chain, ''))) AS chain
    FROM public.stores
    WHERE id = ${input.storeId}::uuid
    LIMIT 1
  `;
  const chain = (storeRows[0] as { chain: string } | undefined)?.chain ?? '';
  if (!chain) {
    return { picks: [], semantic_applied: false, reason: 'store_not_found' };
  }

  const gWhere = sqlGroceryKindFilter('groceries');
  let catalogRows: CatalogRow[] = [];
  let semanticApplied = false;
  let reason: string | null = null;

  if (isCloudflareEmbeddingsConfigured()) {
    try {
      const vecs = await embedTextsCloudflare([q], { maxBatch: 1 });
      const qv = vecs[0];
      if (qv?.length === CLOUDFLARE_EMBEDDING_VECTOR_DIMENSION) {
        const vecStr = `[${qv.map((x) => (Number.isFinite(x) ? x : 0)).join(',')}]`;
        const pool = Math.min(56, Math.max(limit * 5, limit + 14));
        const semRows = (await sql`
          SELECT
            p.id,
            p.name,
            p.en_name,
            p.barcode_hint,
            pr.price,
            pr.currency,
            pr.promo_price,
            n.nutriscore_grade AS nut_nutriscore_grade,
            (p.search_embedding <=> CAST(${vecStr} AS vector))::float8 AS sem_dist
          FROM public.retailer_catalog_products p
          LEFT JOIN LATERAL (
            SELECT price, currency, promo_price
            FROM public.retailer_catalog_prices
            WHERE retailer_catalog_product_id = p.id
            ORDER BY scraped_at DESC
            LIMIT 1
          ) pr ON true
          LEFT JOIN public.retailer_catalog_nutrition n
            ON n.retailer_catalog_product_id = p.id
          WHERE p.store_chain = ${chain}
            AND p.region = 'HU'
            AND ${gWhere}
            AND p.search_embedding IS NOT NULL
          ORDER BY p.search_embedding <=> CAST(${vecStr} AS vector)
          LIMIT ${pool}
        `) as CatalogRow[];
        if (semRows.length > 0) {
          catalogRows = sortRowsBySemanticThenName(
            semRows.map((r) => ({
              ...r,
              sem_dist: Number((r as CatalogRow).sem_dist),
            })) as CatalogRow[],
            q
          ).slice(0, limit);
          semanticApplied = true;
        } else {
          reason = 'no_embedding_hits';
        }
      } else {
        reason = 'unexpected_embedding_length';
      }
    } catch {
      reason = 'embed_failed';
    }
  } else {
    reason = 'cloudflare_not_configured';
  }

  if (catalogRows.length === 0) {
    catalogRows = await lexicalFallbackCatalogRows(chain, q, limit);
    if (catalogRows.length === 0) {
      const shelf = await shelfLexicalFallback(input.storeId, q, limit);
      return {
        picks: shelf.length > 0 ? shelf : [],
        semantic_applied: false,
        reason: shelf.length > 0 ? 'shelf_lexical_only' : 'no_matches',
      };
    }
  }

  const picks: ShoppingProductPick[] = [];
  for (const row of catalogRows.slice(0, limit)) {
    const shelf = await resolveShelfPickForCatalog(input.storeId, row.id);
    picks.push(rowToPick(row, shelf));
  }

  if (picks.length === 0) {
    const shelf = await shelfLexicalFallback(input.storeId, q, 1);
    return {
      picks: shelf,
      semantic_applied: false,
      reason: 'fallback_shelf',
    };
  }

  return { picks, semantic_applied: semanticApplied, reason };
}
