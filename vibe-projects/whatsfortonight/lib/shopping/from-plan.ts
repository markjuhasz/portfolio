import { sql } from '@/lib/db';
import type { Ingredient, RecipeData } from '@/lib/types/recipe';
import { ingredientCoveredByNameSet } from '@/lib/shopping/store-match';
import { huRetailNameLikePatterns } from '@/lib/shopping/ingredient-hu-retail';
import { resolveIngredientIdByName } from '@/lib/pantry/resolve-ingredient';
import { getAliasesForIngredient } from '@/lib/ingredients/aliases';
import { tryResolveAldiCatalogByEmbeddingFallback } from '@/lib/shopping/aldi-catalog-embed-fallback';
import {
  loadIngredientRowById,
  tryResolveAldiCatalogByPgvectorIngredientQuery,
} from '@/lib/shopping/aldi-catalog-pgvector-resolve';
import { hybridPairPassesProductGuards } from '@/lib/ingestion/retailer-map-match-filters';
import { diceTokenOverlap } from '@/lib/ingestion/retailer-ingredient-hybrid';
import { packsNeeded, parseRetailerPackSize } from '@/lib/shopping/pack-quantity';
import {
  computeRecipeStorageGaps,
  rowsMissingForShopping,
} from '@/lib/storage/recipe-storage-gaps';
import { loadUserStorageLines } from '@/lib/storage/load-user-storage';

const UUID_RE = /^[0-9a-f-]{36}$/i;

export function collectRecipeIdsFromMealsJson(
  meals: Record<string, unknown> | null
): string[] {
  if (!meals || typeof meals !== 'object') return [];
  const ids: string[] = [];
  for (const v of Object.values(meals)) {
    if (typeof v === 'string' && UUID_RE.test(v)) ids.push(v);
    if (Array.isArray(v)) {
      for (const item of v) {
        if (typeof item === 'string' && UUID_RE.test(item)) ids.push(item);
      }
    }
  }
  return [...new Set(ids)];
}

function nutriscoreRank(g: string | null | undefined): number {
  if (!g) return 99;
  const c = g.toLowerCase().trim().slice(0, 1);
  const m: Record<string, number> = { a: 0, b: 1, c: 2, d: 3, e: 4 };
  return m[c] ?? 50;
}

function normalizeMatchText(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function hasAnyToken(s: string, re: RegExp): boolean {
  return re.test(s);
}

function ingredientProductGuardPenalty(ingredientName: string, productName: string): number {
  const ing = normalizeMatchText(ingredientName);
  const prod = normalizeMatchText(productName);
  if (!ing || !prod) return 0;

  const ingredientLooksChicken = hasAnyToken(
    ing,
    /\b(chicken|csirke|csirkemell|csirkecomb|chicken breast|chicken thigh)\b/i
  );
  if (ingredientLooksChicken) {
    const productLooksChicken = hasAnyToken(
      prod,
      /\b(chicken|csirke|csirkemell|csirkecomb|mellfil|mell\s*fil|mellfilé|mellfile|filé|file|mell|comb)\b/i
    );
    const productLooksFruit = hasAnyToken(
      prod,
      /\b(apple|alma|idared|jonagold|granny smith|pear|korte|orange|narancs|grape|szolo)\b/i
    );
    // Fruit SKUs must not win reranking over poultry lines (was masked by generic non-chicken penalty).
    if (productLooksFruit && !productLooksChicken) return 2.4;
    if (!productLooksChicken) return 0.65;
  }

  const ingredientLooksEgg = hasAnyToken(ing, /\b(egg|eggs|tojas)\b|toj[aá]s/i);
  if (ingredientLooksEgg) {
    const productLooksEgg = hasAnyToken(
      prod,
      /\b(egg|eggs|tojas)\b|toj[aá]s/i
    );
    if (!productLooksEgg) return 0.45;
  }

  return 0;
}

/**
 * Sort `store_products` candidates for a shopping line.
 *
 * Primary: token overlap of the product name against the "query bag" (recipe ingredient + aliases +
 *   catalog HU name) — rewards rows that actually contain the ingredient words.
 * Penalty: product says "sweet"/"édes" when the query does not (fixes potato → sweet-potato drift).
 * Tiebreakers: Nutri-Score rank, then price, then seasonal score.
 */
function rerankCandidates(
  candidates: StoreProductCandidateRow[],
  opts: {
    ingredientName: string;
    aliases: readonly string[];
    catalogNameHu: string | null;
  }
): void {
  const qBag = [opts.ingredientName, ...opts.aliases, opts.catalogNameHu ?? '']
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  const queryHasSweet = /\bsweet\b|édes/i.test(qBag);
  const auxBag = [...opts.aliases, opts.catalogNameHu ?? ''].filter(Boolean).join(' ');
  const ingNorm = normalizeMatchText(opts.ingredientName);

  const scored = candidates.map((row) => {
    const primary = diceTokenOverlap(opts.ingredientName, row.name || '');
    const aux = auxBag.trim() ? diceTokenOverlap(auxBag, row.name || '') : 0;
    const bag = diceTokenOverlap(qBag, row.name || '');
    const productHasSweet = /\bsweet\b|édes/i.test(row.name || '');
    const sweetPenalty = !queryHasSweet && productHasSweet ? 0.35 : 0;
    const guardPenalty = ingredientProductGuardPenalty(opts.ingredientName, row.name || '');
    const nm = row.name || '';
    const chickenLineBoost =
      hasAnyToken(ingNorm, /\b(chicken|csirke|csirkemell|chicken breast)\b/i) &&
      hasAnyToken(
        normalizeMatchText(nm),
        /\b(csirkemell|csirke\s*mell|chicken\s*breast|mellfil|mell\s*fil|mellfilé|mellfile|husmester)\b/i
      )
        ? 0.42
        : 0;
    /** Strong weight on recipe wording vs shelf name; lower weight on aliases / mapped catalog HU. */
    const score =
      2.5 * primary +
      0.42 * aux +
      0.18 * Math.min(primary, bag) -
      sweetPenalty -
      guardPenalty +
      chickenLineBoost;
    return { row, score };
  });

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const nr =
      nutriscoreRank(a.row.nutriscore_grade) - nutriscoreRank(b.row.nutriscore_grade);
    if (nr !== 0) return nr;
    const pa =
      a.row.price_huf != null ? Number(a.row.price_huf) : Number.POSITIVE_INFINITY;
    const pb =
      b.row.price_huf != null ? Number(b.row.price_huf) : Number.POSITIVE_INFINITY;
    if (pa !== pb) return pa - pb;
    const sa = a.row.seasonal_score ?? -1;
    const sb = b.row.seasonal_score ?? -1;
    return sb - sa;
  });

  for (let i = 0; i < scored.length; i++) candidates[i] = scored[i].row;
}

async function loadPantryLowerNames(userId: string): Promise<Set<string>> {
  const available = new Set<string>();
  const pantryRows = await sql`
    SELECT COALESCE(i.name, pi.custom_label, sp.name) AS item_name
    FROM public.pantry_items pi
    LEFT JOIN public.ingredients i ON i.id = pi.ingredient_id
    LEFT JOIN public.store_products sp
      ON sp.store_id = pi.store_product_store_id
      AND sp.ean = pi.store_product_ean
    WHERE pi.user_id = ${userId}::uuid
  `;
  for (const row of pantryRows as { item_name: string | null }[]) {
    if (row.item_name?.trim()) {
      available.add(row.item_name.toLowerCase().trim());
    }
  }
  try {
    const shelfRows = await sql`
      SELECT lower(trim(item_name)) AS item_name
      FROM public.shelf_items
      WHERE user_id = ${userId}::uuid
    `;
    for (const row of shelfRows as { item_name: string | null }[]) {
      if (row.item_name) available.add(row.item_name);
    }
  } catch {
    /* shelf may be absent */
  }
  return available;
}

function missingIngredients(
  all: Ingredient[],
  pantryLower: Set<string>
): Ingredient[] {
  const out: Ingredient[] = [];
  for (const ing of all) {
    const name = ing.name?.trim() ?? '';
    if (!name) continue;
    if (ingredientCoveredByNameSet(name, pantryLower)) continue;
    out.push(ing);
  }
  return out;
}

export type ShoppingProductPick = {
  ean: string;
  name: string;
  nutriscore_grade: string | null;
  price_huf: number | null;
  seasonal_score: number | null;
  availability_confidence: number | null;
  /** Pack size (same unit family as `pack_unit`); `store_products` lacks pack info today,
   *  so this is sourced from the resolved `retailer_catalog_products` row. */
  pack_size: number | null;
  pack_unit: string | null;
  /** When set, this pick originated from `retailer_catalog_products` (semantic / storefront). */
  retailer_catalog_product_id?: string | null;
  /** Stable key for a pantry/shelf line when browsing storage search (not a store SKU). */
  storage_line_key?: string | null;
  /** User will source this ingredient outside the selected store catalog. */
  off_shop?: boolean;
  /** Recipe ingredient id when `off_shop` is true (stable `productPickKey`). */
  off_shop_ingredient_id?: string | null;
};

const MAX_STORE_PRODUCT_ALTERNATIVES = 8;

type StoreProductCandidateRow = {
  ean: string;
  name: string;
  nutriscore_grade: string | null;
  price_huf: string | number | null;
  seasonal_score: number | null;
  availability_confidence: number | null;
};

function toShoppingProductPick(
  row: StoreProductCandidateRow,
  packInfo: { size: number; unit: string } | null = null
): ShoppingProductPick {
  return {
    ean: row.ean,
    name: row.name,
    nutriscore_grade: row.nutriscore_grade,
    price_huf: row.price_huf != null ? Number(row.price_huf) : null,
    seasonal_score: row.seasonal_score,
    availability_confidence: row.availability_confidence,
    pack_size: packInfo?.size ?? null,
    pack_unit: packInfo?.unit ?? null,
  };
}

/**
 * `store_products` matches: lexical LIKE first, then EAN join when we already resolved a
 * `retailer_catalog_products` row (OFF barcode / barcode_hint) but shelf names do not substring-match.
 */
async function fetchStoreProductCandidatesForShoppingLine(opts: {
  storeId: string;
  ingredientName: string;
  storeLikePats: string[];
  aldiCatalog: { id: string; name: string; en_name: string | null } | ResolvedAldiCatalog | null;
}): Promise<(StoreProductCandidateRow & { aisle_category: string | null })[]> {
  const ingTrim = opts.ingredientName.trim();

  type Row = StoreProductCandidateRow & { aisle_category: string | null };
  const byEan = new Map<string, Row>();

  const merge = (rows: Row[]) => {
    for (const r of rows) {
      const ean = (r.ean ?? '').trim();
      if (!ean) continue;
      if (!byEan.has(ean)) byEan.set(ean, r);
    }
  };

  const lexical = (await sql`
    SELECT ean, name, nutriscore_grade, price_huf, seasonal_score,
           availability_confidence, aisle_category
    FROM public.store_products
    WHERE store_id = ${opts.storeId}::uuid
      AND (
        lower(name) LIKE ANY(${opts.storeLikePats}::text[])
        OR lower(${ingTrim}) LIKE '%' || lower(name) || '%'
      )
    LIMIT 60
  `) as Row[];
  merge(lexical);

  if (opts.aldiCatalog?.id) {
    const viaBarcode = (await sql`
      WITH cand AS (
        SELECT DISTINCT regexp_replace(trim(m.open_food_facts_barcode), '[^0-9]', '', 'g') AS digits
        FROM public.retailer_catalog_off_matching m
        WHERE m.retailer_catalog_product_id = ${opts.aldiCatalog.id}::uuid
          AND m.open_food_facts_barcode IS NOT NULL
          AND trim(m.open_food_facts_barcode) <> ''
        UNION
        SELECT DISTINCT regexp_replace(trim(p.barcode_hint), '[^0-9]', '', 'g')
        FROM public.retailer_catalog_products p
        WHERE p.id = ${opts.aldiCatalog.id}::uuid
          AND p.barcode_hint IS NOT NULL
          AND trim(p.barcode_hint) <> ''
      )
      SELECT sp.ean, sp.name, sp.nutriscore_grade, sp.price_huf, sp.seasonal_score,
             sp.availability_confidence, sp.aisle_category
      FROM public.store_products sp
      INNER JOIN cand ON regexp_replace(sp.ean, '[^0-9]', '', 'g') = cand.digits
      WHERE sp.store_id = ${opts.storeId}::uuid
        AND length(cand.digits) >= 8
      LIMIT 60
    `) as Row[];
    merge(viaBarcode);

    const nm = opts.aldiCatalog.name
      .trim()
      .replace(/%/g, '')
      .replace(/_/g, '')
      .slice(0, 56);
    if (nm.length >= 2) {
      const namePat = `%${nm.toLowerCase()}%`;
      const nameLike = (await sql`
        SELECT ean, name, nutriscore_grade, price_huf, seasonal_score,
               availability_confidence, aisle_category
        FROM public.store_products
        WHERE store_id = ${opts.storeId}::uuid
          AND lower(name) LIKE lower(${namePat})
        LIMIT 60
      `) as Row[];
      merge(nameLike);
    }
  }

  return Array.from(byEan.values());
}

/** Next-best rows from the same search (deduped by EAN, excludes index 0). */
function alternativesFromSortedCandidates(
  sorted: StoreProductCandidateRow[],
  packInfo: { size: number; unit: string } | null = null
): ShoppingProductPick[] {
  if (sorted.length <= 1) return [];
  const seen = new Set<string>();
  const out: ShoppingProductPick[] = [];
  for (let i = 1; i < sorted.length && out.length < MAX_STORE_PRODUCT_ALTERNATIVES; i++) {
    const c = sorted[i];
    if (seen.has(c.ean)) continue;
    seen.add(c.ean);
    out.push(toShoppingProductPick(c, packInfo));
  }
  return out;
}

export type ShoppingLine = {
  ingredient_name: string;
  /** Stable id from the recipe ingredient row when preview is built from a recipe. */
  ingredient_id?: string | null;
  quantity: number;
  unit: string;
  aisle: string;
  /** Aldi storefront catalog row when mapped from ingredient or name search */
  retailer_catalog_product_id: string | null;
  retailer_catalog_name_hu: string | null;
  best_product: ShoppingProductPick | null;
  /** Other `store_products` hits from the same query, same sort as best (e.g. nutriscore, price). */
  alternative_products: ShoppingProductPick[];
  season_note: string | null;
  /** Single-recipe preview: not in storage vs some on hand but not enough for servings. */
  coverage?: 'missing' | 'insufficient';
  /** Packs of `best_product` needed to cover the recipe quantity (>= 1). */
  packs_needed?: number;
  /** True when the pack/need units aligned; false → treat `packs_needed` as approximate. */
  pack_reconciled?: boolean;
};

type ResolvedAldiCatalog = {
  id: string;
  name: string;
  en_name: string | null;
  pack_size: string | null;
  pack_unit: string | null;
  price_huf: number | null;
  nutriscore_grade: string | null;
};

function catalogHayForGuards(
  name: string,
  en: string | null | undefined
): string {
  return `${name} ${en ?? ''}`.trim();
}

/** Best Aldi HU retailer_catalog row for a shopping line (ingredient map, then name / en_name fallback). */
async function resolveAldiCatalogMatch(input: {
  ingredientName: string;
  resolvedIngredientId: string | null;
  storeChainLower: string;
}): Promise<{ id: string; name: string; en_name: string | null } | null> {
  if (input.storeChainLower !== 'aldi') return null;

  const ingRow = input.resolvedIngredientId
    ? await loadIngredientRowById(input.resolvedIngredientId)
    : null;

  if (input.resolvedIngredientId) {
    const mapped = (await sql`
      SELECT rcp.id, rcp.name, rcp.en_name
      FROM public.retailer_catalog_ingredient_map im
      INNER JOIN public.retailer_catalog_products rcp
        ON rcp.id = im.retailer_catalog_product_id
      WHERE im.ingredient_id = ${input.resolvedIngredientId}::uuid
        AND lower(trim(rcp.store_chain)) = 'aldi'
        AND COALESCE(rcp.grocery_kind, 'unknown') <> 'non_food'
      ORDER BY im.confidence DESC NULLS LAST, rcp.last_seen_at DESC NULLS LAST
      LIMIT 40
    `) as { id: string; name: string; en_name: string | null }[];
    for (const m of mapped) {
      if (!m?.id) continue;
      if (
        ingRow &&
        !hybridPairPassesProductGuards(
          catalogHayForGuards(m.name, m.en_name),
          ingRow
        )
      )
        continue;
      return { id: m.id, name: m.name, en_name: m.en_name };
    }
  }

  const pats = huRetailNameLikePatterns(input.ingredientName);
  const token =
    input.ingredientName.trim().split(/\s+/).find((w) => w.length >= 3) ??
    input.ingredientName.trim();
  const fallbackPats =
    pats.length > 0 ? pats : [`%${token.slice(0, 48)}%`];

  const ingLower = input.ingredientName.trim().toLowerCase();
  const ingPrefixLike = `${ingLower}%`;

  const fallback = (await sql`
    SELECT rcp.id, rcp.name, rcp.en_name
    FROM public.retailer_catalog_products rcp
    WHERE lower(trim(rcp.store_chain)) = 'aldi'
      AND COALESCE(rcp.grocery_kind, 'unknown') <> 'non_food'
      AND (
        lower(rcp.name) LIKE ANY(${fallbackPats}::text[])
        OR lower(${ingLower}) LIKE '%' || lower(rcp.name) || '%'
        OR (
          rcp.en_name IS NOT NULL
          AND (
            lower(rcp.en_name) LIKE ANY(${fallbackPats}::text[])
            OR lower(${ingLower}) LIKE '%' || lower(rcp.en_name) || '%'
          )
        )
      )
    ORDER BY
      CASE
        WHEN lower(trim(rcp.name)) = ${ingLower} THEN 0
        WHEN lower(trim(coalesce(rcp.en_name, ''))) = ${ingLower} THEN 0
        WHEN lower(rcp.name) LIKE lower(${ingPrefixLike}) THEN 1
        WHEN lower(coalesce(rcp.en_name, '')) LIKE lower(${ingPrefixLike}) THEN 1
        WHEN lower(rcp.name) LIKE ANY(${fallbackPats}::text[]) THEN 2
        WHEN rcp.en_name IS NOT NULL AND lower(rcp.en_name) LIKE ANY(${fallbackPats}::text[]) THEN 3
        ELSE 4
      END,
      length(rcp.name) ASC
    LIMIT 35
  `) as { id: string; name: string; en_name: string | null }[];

  for (const f of fallback) {
    if (!f?.id) continue;
    if (
      ingRow &&
      !hybridPairPassesProductGuards(catalogHayForGuards(f.name, f.en_name), ingRow)
    )
      continue;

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
            ${f.id}::uuid,
            ${input.resolvedIngredientId}::uuid,
            'broad_match'::public.retailer_ingredient_mapping_type,
            ${0.42}
          )
          ON CONFLICT (retailer_catalog_product_id, ingredient_id) DO NOTHING
        `;
      } catch (e) {
        console.warn(
          '[shopping] Could not persist LIKE-based Aldi catalog map:',
          e instanceof Error ? e.message : e
        );
      }
    }
    return { id: f.id, name: f.name, en_name: f.en_name };
  }
  return null;
}

/**
 * Primary Aldi resolution: ingredient map → lexical LIKE → pgvector on `search_embedding`
 * (same stack as catalog semantic search) → optional live-embed hybrid over a product cap.
 */
async function resolveAldiCatalogForShoppingLine(input: {
  ingredientName: string;
  resolvedIngredientId: string | null;
  storeChainLower: string;
}): Promise<ResolvedAldiCatalog | null> {
  const primary = await resolveAldiCatalogMatch(input);
  if (primary) return enrichWithPack(primary);

  const pgvector = await tryResolveAldiCatalogByPgvectorIngredientQuery({
    ingredientName: input.ingredientName,
    storeChainLower: input.storeChainLower,
    resolvedIngredientId: input.resolvedIngredientId,
  });
  if (pgvector) return enrichWithPack(pgvector);

  if (input.storeChainLower !== 'aldi' || !input.resolvedIngredientId) {
    return null;
  }
  const hybrid = await tryResolveAldiCatalogByEmbeddingFallback({
    ingredientId: input.resolvedIngredientId,
  });
  if (hybrid) return enrichWithPack(hybrid);
  return null;
}

/**
 * Enrich a resolved catalog row with pack info, latest Nutri-Score, and latest HUF price.
 * This lets us fall back to a catalog price in the UI when a specific store `store_products`
 * shelf row is missing for the chosen store.
 */
async function enrichWithPack(base: {
  id: string;
  name: string;
  en_name: string | null;
}): Promise<ResolvedAldiCatalog> {
  try {
    const rows = (await sql`
      SELECT
        p.pack_size,
        p.unit,
        n.nutriscore_grade,
        (
          SELECT COALESCE(pr.promo_price, pr.price)
          FROM public.retailer_catalog_prices pr
          WHERE pr.retailer_catalog_product_id = p.id
          ORDER BY pr.scraped_at DESC
          LIMIT 1
        ) AS latest_price
      FROM public.retailer_catalog_products p
      LEFT JOIN LATERAL (
        SELECT nutriscore_grade
        FROM public.retailer_catalog_nutrition
        WHERE retailer_catalog_product_id = p.id
        ORDER BY id DESC
        LIMIT 1
      ) n ON TRUE
      WHERE p.id = ${base.id}::uuid
      LIMIT 1
    `) as {
      pack_size: string | null;
      unit: string | null;
      nutriscore_grade: string | null;
      latest_price: string | number | null;
    }[];
    const r = rows[0];
    const price =
      r?.latest_price != null && r.latest_price !== ''
        ? Number(r.latest_price)
        : null;
    return {
      ...base,
      pack_size: r?.pack_size ?? null,
      pack_unit: r?.unit ?? null,
      nutriscore_grade: r?.nutriscore_grade ?? null,
      price_huf: price != null && Number.isFinite(price) ? price : null,
    };
  } catch {
    return {
      ...base,
      pack_size: null,
      pack_unit: null,
      nutriscore_grade: null,
      price_huf: null,
    };
  }
}

/**
 * Build a fallback `ShoppingProductPick` from the resolved `retailer_catalog_products` row
 * when no `store_products` shelf row was found for the selected store. The EAN is left empty
 * so we can distinguish "catalog-only" picks from real SKUs downstream.
 */
function toCatalogFallbackPick(
  catalog: ResolvedAldiCatalog,
  packInfo: { size: number; unit: string } | null
): ShoppingProductPick {
  return {
    ean: '',
    name: catalog.name,
    nutriscore_grade: catalog.nutriscore_grade,
    price_huf: catalog.price_huf,
    seasonal_score: null,
    availability_confidence: null,
    pack_size: packInfo?.size ?? null,
    pack_unit: packInfo?.unit ?? null,
    retailer_catalog_product_id: catalog.id,
  };
}

export type ShoppingFromPlanResult = {
  plan_id: string;
  store_id: string;
  groups: Record<string, ShoppingLine[]>;
  health_summary: {
    known_graded_lines: number;
    ab_lines: number;
    ab_percent: number | null;
  };
  recipe_ids: string[];
};

async function seasonNoteForIngredient(
  ingredientName: string,
  monthIndex: number
): Promise<string | null> {
  const id = await resolveIngredientIdByName(ingredientName);
  if (!id) return null;
  const rows = await sql`
    SELECT seasonal_by_month FROM public.ingredients WHERE id = ${id}::uuid LIMIT 1
  `;
  const raw = (rows[0] as { seasonal_by_month: unknown } | undefined)
    ?.seasonal_by_month;
  if (!raw || !Array.isArray(raw)) return null;
  const scores = raw as number[];
  const s = scores[monthIndex];
  if (typeof s !== 'number' || Number.isNaN(s)) return null;
  if (s < 0.3) {
    return 'Out of season locally — expect higher price or imports.';
  }
  return null;
}

export async function buildShoppingFromPlan(input: {
  userId: string;
  planId: string;
  storeId: string;
}): Promise<ShoppingFromPlanResult | { error: string; status: number }> {
  const planRows = await sql`
    SELECT id, meals_json FROM public.meal_plans
    WHERE id = ${input.planId}::uuid AND user_id = ${input.userId}::uuid
    LIMIT 1
  `;
  const plan = planRows[0] as
    | { id: string; meals_json: Record<string, unknown> }
    | undefined;
  if (!plan) {
    return { error: 'Meal plan not found', status: 404 };
  }

  const recipeIds = collectRecipeIdsFromMealsJson(plan.meals_json);
  if (recipeIds.length === 0) {
    return {
      plan_id: input.planId,
      store_id: input.storeId,
      groups: {},
      health_summary: { known_graded_lines: 0, ab_lines: 0, ab_percent: null },
      recipe_ids: [],
    };
  }

  const recipes = await sql`
    SELECT id, recipe_data FROM public.recipes
    WHERE id = ANY(${recipeIds}::uuid[])
  `;

  const pantryLower = await loadPantryLowerNames(input.userId);

  const storeRow = await sql`
    SELECT lower(trim(coalesce(chain, ''))) AS chain
    FROM public.stores
    WHERE id = ${input.storeId}::uuid
    LIMIT 1
  `;
  const storeChainLower =
    (storeRow[0] as { chain: string } | undefined)?.chain ?? '';

  const allIngredients: Ingredient[] = [];
  const seenNames = new Set<string>();
  for (const row of recipes as { recipe_data: RecipeData }[]) {
    const data = row.recipe_data;
    if (!data?.ingredients?.length) continue;
    for (const ing of data.ingredients) {
      const k = ing.name?.trim().toLowerCase() ?? '';
      if (!k || seenNames.has(k)) continue;
      seenNames.add(k);
      allIngredients.push(ing);
    }
  }

  const missing = missingIngredients(allIngredients, pantryLower);
  const now = new Date();
  const monthIndex = now.getMonth();

  const lines: ShoppingLine[] = [];
  let knownGraded = 0;
  let abLines = 0;

  for (const ing of missing) {
    const resolvedIngredientId = await resolveIngredientIdByName(ing.name);
    const aliases = await getAliasesForIngredient(resolvedIngredientId);

    /** Aldi storefront row from ingredient map (or HU name fallback) — use for barcoded search too. */
    const aldiCatalog = await resolveAldiCatalogForShoppingLine({
      ingredientName: ing.name,
      resolvedIngredientId,
      storeChainLower,
    });

    const storePatsIng = huRetailNameLikePatterns(ing.name, aliases);
    const storePatsAldi = aldiCatalog
      ? huRetailNameLikePatterns(aldiCatalog.name, aliases)
      : [];
    const storePatsEn =
      aldiCatalog?.en_name?.trim()
        ? huRetailNameLikePatterns(aldiCatalog.en_name, aliases)
        : [];
    const merged = [
      ...new Set([...storePatsIng, ...storePatsAldi, ...storePatsEn]),
    ];
    const token =
      ing.name.trim().split(/\s+/).find((w) => w.length >= 3) ?? ing.name.trim();
    const storeLikePats =
      merged.length > 0 ? merged : [`%${token.slice(0, 48)}%`];

    const candidates = await fetchStoreProductCandidatesForShoppingLine({
      storeId: input.storeId,
      ingredientName: ing.name,
      storeLikePats,
      aldiCatalog,
    });

    rerankCandidates(candidates, {
      ingredientName: ing.name,
      aliases,
      catalogNameHu: aldiCatalog?.name ?? null,
    });

    const best = candidates[0] ?? null;
    if (best?.nutriscore_grade) {
      knownGraded += 1;
      const g = best.nutriscore_grade.toLowerCase().slice(0, 1);
      if (g === 'a' || g === 'b') abLines += 1;
    }

    const season_note = await seasonNoteForIngredient(ing.name, monthIndex);

    const packInfo = aldiCatalog
      ? parseRetailerPackSize(aldiCatalog.pack_size, aldiCatalog.pack_unit)
      : null;
    const rec = best
      ? packsNeeded(ing.quantity, ing.unit, packInfo?.size ?? null, packInfo?.unit ?? null)
      : { packs: 1, reconciled: false };

    const bestPick = best
      ? toShoppingProductPick(best, packInfo)
      : aldiCatalog && aldiCatalog.price_huf != null
        ? toCatalogFallbackPick(aldiCatalog, packInfo)
        : null;

    lines.push({
      ingredient_name: ing.name,
      ingredient_id: ing.id,
      quantity: ing.quantity,
      unit: ing.unit,
      aisle: best?.aisle_category?.trim() || 'other',
      retailer_catalog_product_id: aldiCatalog?.id ?? null,
      retailer_catalog_name_hu: aldiCatalog?.name ?? null,
      best_product: bestPick,
      alternative_products: alternativesFromSortedCandidates(candidates, packInfo),
      season_note,
      coverage: 'missing',
      packs_needed: rec.packs,
      pack_reconciled: rec.reconciled,
    });
  }

  const groups: Record<string, ShoppingLine[]> = {};
  for (const line of lines) {
    const key = line.aisle || 'other';
    if (!groups[key]) groups[key] = [];
    groups[key].push(line);
  }

  const abPercent =
    knownGraded > 0 ? Math.round((abLines / knownGraded) * 1000) / 10 : null;

  return {
    plan_id: input.planId,
    store_id: input.storeId,
    groups,
    health_summary: {
      known_graded_lines: knownGraded,
      ab_lines: abLines,
      ab_percent: abPercent,
    },
    recipe_ids: recipeIds,
  };
}

const STORE_UUID_RE = /^[0-9a-f-]{36}$/i;

/** One recipe: missing vs pantry, best `store_products` row per line, rough price sum. */
export async function buildShoppingPreviewForRecipe(input: {
  userId: string | null;
  storeId: string;
  ingredients: Ingredient[];
}): Promise<
  | {
      lines: ShoppingLine[];
      estimated_total_huf: number;
      priced_lines: number;
      approximate_lines: number;
    }
  | { error: string; status: number }
> {
  if (!STORE_UUID_RE.test(input.storeId)) {
    return { error: 'Invalid store_id', status: 400 };
  }

  const seenNames = new Set<string>();
  const unique: Ingredient[] = [];
  for (const ing of input.ingredients) {
    const k = ing.name?.trim().toLowerCase() ?? '';
    if (!k || seenNames.has(k)) continue;
    seenNames.add(k);
    unique.push(ing);
  }

  const storage = input.userId ? await loadUserStorageLines(input.userId) : [];
  const gapRows = computeRecipeStorageGaps(unique, storage);
  const needShopping = rowsMissingForShopping(gapRows);

  const storeRow = await sql`
    SELECT lower(trim(coalesce(chain, ''))) AS chain
    FROM public.stores
    WHERE id = ${input.storeId}::uuid
    LIMIT 1
  `;
  if (!storeRow.length) {
    return { error: 'Store not found', status: 404 };
  }
  const storeChainLower =
    (storeRow[0] as { chain: string } | undefined)?.chain ?? '';

  const now = new Date();
  const monthIndex = now.getMonth();

  const lines: ShoppingLine[] = [];

  for (const gapRow of needShopping) {
    const shopQty = gapRow.shopping_quantity;
    const shopUnit = gapRow.shopping_unit?.trim() || '';
    const resolvedIngredientId = await resolveIngredientIdByName(gapRow.name);
    const aliases = await getAliasesForIngredient(resolvedIngredientId);

    const aldiCatalog = await resolveAldiCatalogForShoppingLine({
      ingredientName: gapRow.name,
      resolvedIngredientId,
      storeChainLower,
    });

    const storePatsIng = huRetailNameLikePatterns(gapRow.name, aliases);
    const storePatsAldi = aldiCatalog
      ? huRetailNameLikePatterns(aldiCatalog.name, aliases)
      : [];
    const storePatsEn =
      aldiCatalog?.en_name?.trim()
        ? huRetailNameLikePatterns(aldiCatalog.en_name, aliases)
        : [];
    const merged = [
      ...new Set([...storePatsIng, ...storePatsAldi, ...storePatsEn]),
    ];
    const token =
      gapRow.name.trim().split(/\s+/).find((w) => w.length >= 3) ?? gapRow.name.trim();
    const storeLikePats =
      merged.length > 0 ? merged : [`%${token.slice(0, 48)}%`];

    const candidates = await fetchStoreProductCandidatesForShoppingLine({
      storeId: input.storeId,
      ingredientName: gapRow.name,
      storeLikePats,
      aldiCatalog,
    });

    rerankCandidates(candidates, {
      ingredientName: gapRow.name,
      aliases,
      catalogNameHu: aldiCatalog?.name ?? null,
    });

    const best = candidates[0] ?? null;

    const season_note = await seasonNoteForIngredient(gapRow.name, monthIndex);

    const packInfo = aldiCatalog
      ? parseRetailerPackSize(aldiCatalog.pack_size, aldiCatalog.pack_unit)
      : null;
    const rec = best
      ? packsNeeded(shopQty, shopUnit, packInfo?.size ?? null, packInfo?.unit ?? null)
      : { packs: 1, reconciled: false };

    const bestPick = best
      ? toShoppingProductPick(best, packInfo)
      : aldiCatalog && aldiCatalog.price_huf != null
        ? toCatalogFallbackPick(aldiCatalog, packInfo)
        : null;

    lines.push({
      ingredient_name: gapRow.name,
      ingredient_id: gapRow.id,
      quantity: shopQty,
      unit: shopUnit,
      aisle: best?.aisle_category?.trim() || 'other',
      retailer_catalog_product_id: aldiCatalog?.id ?? null,
      retailer_catalog_name_hu: aldiCatalog?.name ?? null,
      best_product: bestPick,
      alternative_products: alternativesFromSortedCandidates(candidates, packInfo),
      season_note,
      coverage: gapRow.matched ? 'insufficient' : 'missing',
      packs_needed: rec.packs,
      pack_reconciled: rec.reconciled,
    });
  }

  let estimated_total_huf = 0;
  let priced_lines = 0;
  let approximate_lines = 0;
  for (const line of lines) {
    const p = line.best_product?.price_huf;
    if (typeof p === 'number' && Number.isFinite(p)) {
      const packs = line.packs_needed ?? 1;
      estimated_total_huf += p * packs;
      priced_lines += 1;
      if (line.pack_reconciled === false) approximate_lines += 1;
    }
  }

  return { lines, estimated_total_huf, priced_lines, approximate_lines };
}
