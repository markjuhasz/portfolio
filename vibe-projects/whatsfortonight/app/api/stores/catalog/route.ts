import { NextRequest, NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { getSessionUser } from '@/lib/auth/session';
import { resolveAldiStorefrontUrl } from '@/lib/retail/aldi-storefront-url';
import {
  sqlGroceryKindFilter,
  sqlStorefrontLexicalMatch,
  type GroceryKindFilter,
} from '@/lib/retail/catalog-storefront-sql';
import {
  CLOUDFLARE_EMBEDDING_VECTOR_DIMENSION,
  embedTextsCloudflare,
  isCloudflareEmbeddingsConfigured,
} from '@/lib/ingestion/cloudflare-embeddings';
import { sortRowsBySemanticThenName } from '@/lib/shopping/catalog-query-product-rank';

/**
 * WHA-8: shop/catalog search, list pairing, optional pgvector semantic mode.
 * WHA-11: substring-heavy LIKE pitfalls — use semantic=1 where embeddings exist.
 */

function parseIntParam(
  searchParams: URLSearchParams,
  key: string,
  fallback: number,
  max: number
): number {
  const raw = searchParams.get(key);
  if (raw === null || raw === '') return fallback;
  const n = parseInt(raw, 10);
  if (Number.isNaN(n)) return fallback;
  return Math.min(max, Math.max(1, n));
}

function parseOffset(searchParams: URLSearchParams, key: string): number {
  const raw = searchParams.get(key);
  if (raw === null || raw === '') return 0;
  const n = parseInt(raw, 10);
  return Number.isNaN(n) || n < 0 ? 0 : n;
}

function parseGroceryKindFilter(
  searchParams: URLSearchParams
): GroceryKindFilter {
  const v = (searchParams.get('grocery_kind') || 'groceries')
    .trim()
    .toLowerCase();
  if (v === 'food_drink' || v === 'food') return 'food_drink';
  if (v === 'unknown') return 'unknown';
  if (v === 'all') return 'all';
  return 'groceries';
}

/**
 * Browse chain-wide catalog: barcoded SKUs + storefront scrape rows for the store's chain.
 * `store_id` is only used to resolve which chain (e.g. any Aldi shop → aldi chain list).
 *
 * GET /api/stores/catalog?store_id=uuid&q=
 *   &barcoded_limit=10&barcoded_offset=0
 *   &storefront_limit=10&storefront_offset=0
 *
 * Optional filters: grocery_kind=groceries|food_drink|unknown|all,
 * search_raw=1 (slow: match inside raw scrape HTML/JSON), semantic=1 (pgvector; needs migration 026 + backfill).
 *
 * Optional: chain=aldi — if set with a valid chain slug, store_id can be omitted (catalog by chain only).
 *
 * Legacy: limit + offset still map to barcoded page only.
 */
export async function GET(request: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const storeId = (searchParams.get('store_id') || '').trim();
    const chainParam = (searchParams.get('chain') || '').trim().toLowerCase();
    const q = (searchParams.get('q') || '').trim();

    const legacyLimit = searchParams.get('limit');
    const legacyOffset = searchParams.get('offset');
    const barcodedLimit = legacyLimit
      ? Math.min(120, Math.max(1, parseInt(legacyLimit, 10) || 10))
      : parseIntParam(searchParams, 'barcoded_limit', 10, 120);
    const barcodedOffset = legacyOffset
      ? Math.max(0, parseInt(legacyOffset, 10) || 0)
      : parseOffset(searchParams, 'barcoded_offset');

    const storefrontLimit = parseIntParam(searchParams, 'storefront_limit', 10, 120);
    const storefrontOffset = parseOffset(searchParams, 'storefront_offset');

    const hasValidStoreId = Boolean(
      storeId && /^[0-9a-f-]{36}$/i.test(storeId)
    );

    let chain = chainParam;
    if (hasValidStoreId) {
      const storeRows = await sql`
        SELECT chain FROM public.stores WHERE id = ${storeId}::uuid LIMIT 1
      `;
      const fromStore = (
        (storeRows[0] as { chain: string | null } | undefined)?.chain ?? ''
      )
        .trim()
        .toLowerCase();
      if (fromStore) chain = fromStore;
    }

    if (!hasValidStoreId && !chainParam) {
      return NextResponse.json(
        { error: 'store_id (uuid) or chain= is required' },
        { status: 400 }
      );
    }

    const pattern = q.length > 0 ? `%${q}%` : null;
    const groceryKindFilter = parseGroceryKindFilter(searchParams);
    const searchRawParam =
      searchParams.get('search_raw') === '1' ||
      searchParams.get('search_raw') === 'true';
    const includeRawSnapshot = Boolean(
      pattern && searchRawParam && q.trim().length >= 2
    );
    const semanticRequested =
      searchParams.get('semantic') === '1' ||
      searchParams.get('semantic') === 'true';
    const lexicalMatchFragment =
      pattern != null
        ? sqlStorefrontLexicalMatch(pattern, includeRawSnapshot)
        : null;
    const searchMeta = {
      grocery_kind_filter: groceryKindFilter,
      search_raw_used: includeRawSnapshot,
      semantic_requested: Boolean(semanticRequested && pattern),
      semantic_applied: false,
      semantic_reason: null as string | null,
    };
    const gWhere = sqlGroceryKindFilter(groceryKindFilter);

    let barcoded: unknown[];
    let barcodedTotal: number;

    if (chain) {
      const barcodedRows = pattern
        ? await sql`
            SELECT * FROM (
              SELECT DISTINCT ON (sp.ean)
                sp.store_id,
                sp.ean,
                sp.name,
                sp.nutriscore_grade,
                sp.price_huf,
                sp.seasonal_score,
                sp.aisle_category,
                sp.updated_at
              FROM public.store_products sp
              INNER JOIN public.stores s ON s.id = sp.store_id
              WHERE lower(trim(coalesce(s.chain, ''))) = ${chain}
                AND lower(sp.name) LIKE lower(${pattern})
              ORDER BY sp.ean, sp.updated_at DESC NULLS LAST
            ) x
            ORDER BY COALESCE(x.aisle_category, 'zzz'), lower(x.name)
            LIMIT ${barcodedLimit} OFFSET ${barcodedOffset}
          `
        : await sql`
            SELECT * FROM (
              SELECT DISTINCT ON (sp.ean)
                sp.store_id,
                sp.ean,
                sp.name,
                sp.nutriscore_grade,
                sp.price_huf,
                sp.seasonal_score,
                sp.aisle_category,
                sp.updated_at
              FROM public.store_products sp
              INNER JOIN public.stores s ON s.id = sp.store_id
              WHERE lower(trim(coalesce(s.chain, ''))) = ${chain}
              ORDER BY sp.ean, sp.updated_at DESC NULLS LAST
            ) x
            ORDER BY COALESCE(x.aisle_category, 'zzz'), lower(x.name)
            LIMIT ${barcodedLimit} OFFSET ${barcodedOffset}
          `;

      const barcodedCountRows = pattern
        ? await sql`
            SELECT COUNT(*)::int AS n
            FROM (
              SELECT DISTINCT sp.ean
              FROM public.store_products sp
              INNER JOIN public.stores s ON s.id = sp.store_id
              WHERE lower(trim(coalesce(s.chain, ''))) = ${chain}
                AND lower(sp.name) LIKE lower(${pattern})
            ) t
          `
        : await sql`
            SELECT COUNT(*)::int AS n
            FROM (
              SELECT DISTINCT sp.ean
              FROM public.store_products sp
              INNER JOIN public.stores s ON s.id = sp.store_id
              WHERE lower(trim(coalesce(s.chain, ''))) = ${chain}
            ) t
          `;

      barcoded = (barcodedRows || []) as unknown[];
      barcodedTotal = (barcodedCountRows[0] as { n: number } | undefined)?.n ?? 0;
    } else {
      const barcodedRows = pattern
        ? await sql`
            SELECT store_id, ean, name, nutriscore_grade, price_huf,
                   seasonal_score, aisle_category, updated_at
            FROM public.store_products
            WHERE store_id = ${storeId}::uuid
              AND lower(name) LIKE lower(${pattern})
            ORDER BY COALESCE(aisle_category, 'zzz'), lower(name)
            LIMIT ${barcodedLimit} OFFSET ${barcodedOffset}
          `
        : await sql`
            SELECT store_id, ean, name, nutriscore_grade, price_huf,
                   seasonal_score, aisle_category, updated_at
            FROM public.store_products
            WHERE store_id = ${storeId}::uuid
            ORDER BY COALESCE(aisle_category, 'zzz'), lower(name)
            LIMIT ${barcodedLimit} OFFSET ${barcodedOffset}
          `;

      const barcodedCountRows = pattern
        ? await sql`
            SELECT COUNT(*)::int AS n
            FROM public.store_products
            WHERE store_id = ${storeId}::uuid
              AND lower(name) LIKE lower(${pattern})
          `
        : await sql`
            SELECT COUNT(*)::int AS n
            FROM public.store_products
            WHERE store_id = ${storeId}::uuid
          `;

      barcoded = (barcodedRows || []) as unknown[];
      barcodedTotal = (barcodedCountRows[0] as { n: number } | undefined)?.n ?? 0;
    }

    let storefront: unknown[] | null = null;
    let storefrontTotal = 0;

    if (chain) {
      let sf: unknown[] | null = null;
      let sfc: { n: number }[] | null = null;

      if (pattern && lexicalMatchFragment) {
        let usedSemantic = false;
        if (
          semanticRequested &&
          isCloudflareEmbeddingsConfigured() &&
          q.trim().length >= 2
        ) {
          try {
            const vecs = await embedTextsCloudflare([q.trim()], { maxBatch: 1 });
            const qv = vecs[0];
            if (qv?.length === CLOUDFLARE_EMBEDDING_VECTOR_DIMENSION) {
              const vecStr = `[${qv
                .map((x) => (Number.isFinite(x) ? x : 0))
                .join(',')}]`;
              const semPool = Math.min(120, storefrontOffset + storefrontLimit + 32);
              const semRows = await sql`
            SELECT
              p.id,
              p.name,
              p.en_name,
              p.brand,
              p.category,
              p.image_url,
              p.source_url,
              p.seo_category_slug,
              p.seo_product_slug,
              p.last_seen_at,
              p.barcode_hint,
              pr.price,
              pr.currency,
              pr.promo_price,
              n.energy_kj AS nut_energy_kj,
              n.energy_kcal AS nut_energy_kcal,
              n.fat AS nut_fat,
              n.saturated_fat AS nut_saturated_fat,
              n.carbs AS nut_carbs,
              n.sugar AS nut_sugar,
              n.fiber AS nut_fiber,
              n.protein AS nut_protein,
              n.salt AS nut_salt,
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
            LIMIT ${semPool}
          `;
              const semCount = await sql`
            SELECT COUNT(*)::int AS n
            FROM public.retailer_catalog_products p
            WHERE p.store_chain = ${chain}
              AND p.region = 'HU'
              AND ${gWhere}
              AND p.search_embedding IS NOT NULL
          `;
              if ((semRows || []).length > 0) {
                const ranked = sortRowsBySemanticThenName(
                  (semRows as { sem_dist: unknown; name: string; en_name: string | null }[]).map(
                    (r) => ({
                      ...r,
                      sem_dist: Number(r.sem_dist),
                    })
                  ),
                  q.trim()
                );
                sf = ranked.slice(storefrontOffset, storefrontOffset + storefrontLimit);
                sfc = semCount as { n: number }[];
                usedSemantic = true;
                searchMeta.semantic_applied = true;
              } else {
                searchMeta.semantic_reason = 'no_embedding_rows_matched_chain';
              }
            } else {
              searchMeta.semantic_reason = 'unexpected_embedding_length';
            }
          } catch {
            searchMeta.semantic_reason = 'embed_or_query_failed';
          }
        } else if (semanticRequested) {
          searchMeta.semantic_reason = !isCloudflareEmbeddingsConfigured()
            ? 'cloudflare_not_configured'
            : 'query_too_short';
        }

        if (!usedSemantic) {
          sf = await sql`
            SELECT
              p.id,
              p.name,
              p.en_name,
              p.brand,
              p.category,
              p.image_url,
              p.source_url,
              p.seo_category_slug,
              p.seo_product_slug,
              p.last_seen_at,
              p.barcode_hint,
              pr.price,
              pr.currency,
              pr.promo_price,
              n.energy_kj AS nut_energy_kj,
              n.energy_kcal AS nut_energy_kcal,
              n.fat AS nut_fat,
              n.saturated_fat AS nut_saturated_fat,
              n.carbs AS nut_carbs,
              n.sugar AS nut_sugar,
              n.fiber AS nut_fiber,
              n.protein AS nut_protein,
              n.salt AS nut_salt,
              n.nutriscore_grade AS nut_nutriscore_grade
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
              AND ${lexicalMatchFragment}
            ORDER BY lower(p.name)
            LIMIT ${storefrontLimit} OFFSET ${storefrontOffset}
          `;
          sfc = (await sql`
            SELECT COUNT(*)::int AS n
            FROM public.retailer_catalog_products p
            WHERE p.store_chain = ${chain}
              AND p.region = 'HU'
              AND ${gWhere}
              AND ${lexicalMatchFragment}
          `) as { n: number }[];
        }
      } else {
        sf = await sql`
            SELECT
              p.id,
              p.name,
              p.en_name,
              p.brand,
              p.category,
              p.image_url,
              p.source_url,
              p.seo_category_slug,
              p.seo_product_slug,
              p.last_seen_at,
              p.barcode_hint,
              pr.price,
              pr.currency,
              pr.promo_price,
              n.energy_kj AS nut_energy_kj,
              n.energy_kcal AS nut_energy_kcal,
              n.fat AS nut_fat,
              n.saturated_fat AS nut_saturated_fat,
              n.carbs AS nut_carbs,
              n.sugar AS nut_sugar,
              n.fiber AS nut_fiber,
              n.protein AS nut_protein,
              n.salt AS nut_salt,
              n.nutriscore_grade AS nut_nutriscore_grade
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
            ORDER BY lower(p.name)
            LIMIT ${storefrontLimit} OFFSET ${storefrontOffset}
          `;
        sfc = (await sql`
            SELECT COUNT(*)::int AS n
            FROM public.retailer_catalog_products p
            WHERE p.store_chain = ${chain}
              AND p.region = 'HU'
              AND ${gWhere}
          `) as { n: number }[];
      }

      const rawSf = (sf || []) as Array<{
        id: string;
        name: string;
        en_name: string | null;
        brand: string | null;
        category: string | null;
        image_url: string | null;
        source_url: string;
        seo_category_slug: string | null;
        seo_product_slug: string | null;
        last_seen_at: string;
        barcode_hint: string | null;
        price: string | number | null;
        currency: string | null;
        promo_price: string | number | null;
        nut_energy_kj: string | number | null;
        nut_energy_kcal: string | number | null;
        nut_fat: string | number | null;
        nut_saturated_fat: string | number | null;
        nut_carbs: string | number | null;
        nut_sugar: string | number | null;
        nut_fiber: string | number | null;
        nut_protein: string | number | null;
        nut_salt: string | number | null;
        nut_nutriscore_grade: string | null;
      }>;
      storefront = rawSf.map((row) => {
        const num = (v: string | number | null | undefined) =>
          v === null || v === undefined || v === '' ? null : Number(v);
        const {
          nut_energy_kj,
          nut_energy_kcal,
          nut_fat,
          nut_saturated_fat,
          nut_carbs,
          nut_sugar,
          nut_fiber,
          nut_protein,
          nut_salt,
          nut_nutriscore_grade,
          ...publicRow
        } = row;
        const nutrition =
          [
            nut_energy_kcal,
            nut_energy_kj,
            nut_fat,
            nut_saturated_fat,
            nut_carbs,
            nut_sugar,
            nut_fiber,
            nut_protein,
            nut_salt,
          ].some((x) => x != null && String(x) !== '')
            ? {
                energy_kj: num(nut_energy_kj),
                energy_kcal: num(nut_energy_kcal),
                fat_g: num(nut_fat),
                saturated_fat_g: num(nut_saturated_fat),
                carbs_g: num(nut_carbs),
                sugar_g: num(nut_sugar),
                fiber_g: num(nut_fiber),
                protein_g: num(nut_protein),
                salt_g: num(nut_salt),
              }
            : null;
        const g = nut_nutriscore_grade?.trim().toLowerCase().slice(0, 1);
        const nutriscore_grade =
          g === 'a' || g === 'b' || g === 'c' || g === 'd' || g === 'e'
            ? g
            : null;
        return {
          ...publicRow,
          storefront_url: resolveAldiStorefrontUrl({
            seo_category_slug: publicRow.seo_category_slug,
            seo_product_slug: publicRow.seo_product_slug,
            productName: publicRow.name,
            legacySourceUrl: publicRow.source_url,
          }),
          nutrition,
          nutriscore_grade,
        };
      });
      storefrontTotal =
        (sfc?.[0] as { n: number } | undefined)?.n ?? 0;
    }

    return NextResponse.json({
      chain: chain || null,
      region: 'HU',
      search: searchMeta,
      scope:
        'Chain-wide lists: all shops in this chain share the same barcoded and storefront catalogs.',
      barcoded: {
        products: barcoded || [],
        total: barcodedTotal,
        limit: barcodedLimit,
        offset: barcodedOffset,
      },
      storefront: chain
        ? {
            products: storefront ?? [],
            total: storefrontTotal,
            limit: storefrontLimit,
            offset: storefrontOffset,
          }
        : null,
    });
  } catch (e) {
    console.error('stores/catalog:', e);
    return NextResponse.json(
      { error: 'Failed to load catalog' },
      { status: 500 }
    );
  }
}
