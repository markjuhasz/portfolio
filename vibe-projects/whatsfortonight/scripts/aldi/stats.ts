/**
 * Aggregate pipeline statistics for logging / run summary.
 */

import '../load-env';
import { createNeonSql } from '../../lib/db/neon';
import { SOURCE_STORE_CHAIN } from './constants';

export type AldiPipelineStats = {
  categories: number;
  products: number;
  withPrice: number;
  withNutrition: number;
  offMatched: number;
  ingredientMapped: number;
  needsReview: number;
};

export async function getAldiPipelineStats(): Promise<AldiPipelineStats> {
  const sql = createNeonSql();

  const [cat] = await sql`
    SELECT COUNT(*)::int AS n FROM public.retailer_discovered_categories
  `;
  const [prod] = await sql`
    SELECT COUNT(*)::int AS n FROM public.retailer_catalog_products
    WHERE store_chain = ${SOURCE_STORE_CHAIN}
  `;
  const [price] = await sql`
    SELECT COUNT(DISTINCT p.id)::int AS n
    FROM public.retailer_catalog_products p
    INNER JOIN public.retailer_catalog_prices pr ON pr.retailer_catalog_product_id = p.id
    WHERE p.store_chain = ${SOURCE_STORE_CHAIN}
      AND pr.price IS NOT NULL
  `;
  const [nut] = await sql`
    SELECT COUNT(*)::int AS n
    FROM public.retailer_catalog_nutrition n
    INNER JOIN public.retailer_catalog_products p ON p.id = n.retailer_catalog_product_id
    WHERE p.store_chain = ${SOURCE_STORE_CHAIN}
  `;
  const [off] = await sql`
    SELECT COUNT(*)::int AS n
    FROM public.retailer_catalog_off_matching m
    INNER JOIN public.retailer_catalog_products p ON p.id = m.retailer_catalog_product_id
    WHERE p.store_chain = ${SOURCE_STORE_CHAIN}
      AND m.open_food_facts_barcode IS NOT NULL
      AND m.match_confidence >= 0.75
  `;
  const [ing] = await sql`
    SELECT COUNT(*)::int AS n
    FROM public.retailer_catalog_ingredient_map im
    INNER JOIN public.retailer_catalog_products p ON p.id = im.retailer_catalog_product_id
    WHERE p.store_chain = ${SOURCE_STORE_CHAIN}
      AND im.confidence >= 0.5
  `;
  const [rev] = await sql`
    SELECT COUNT(DISTINCT p.id)::int AS n
    FROM public.retailer_catalog_products p
    LEFT JOIN public.retailer_catalog_off_matching m ON m.retailer_catalog_product_id = p.id
    LEFT JOIN public.retailer_catalog_ingredient_map im ON im.retailer_catalog_product_id = p.id
    WHERE p.store_chain = ${SOURCE_STORE_CHAIN}
      AND (
        m.id IS NULL
        OR m.open_food_facts_barcode IS NULL
        OR m.match_confidence < 0.75
        OR im.id IS NULL
        OR im.confidence < 0.5
      )
  `;

  return {
    categories: (cat as { n: number }).n,
    products: (prod as { n: number }).n,
    withPrice: (price as { n: number }).n,
    withNutrition: (nut as { n: number }).n,
    offMatched: (off as { n: number }).n,
    ingredientMapped: (ing as { n: number }).n,
    needsReview: (rev as { n: number }).n,
  };
}

export function formatStats(s: AldiPipelineStats): string {
  return [
    `Categories (discovered): ${s.categories}`,
    `Products (catalog): ${s.products}`,
    `With parsed price: ${s.withPrice}`,
    `With nutrition: ${s.withNutrition}`,
    `Matched to Open Food Facts: ${s.offMatched}`,
    `Mapped to ingredients: ${s.ingredientMapped}`,
    `Requiring review: ${s.needsReview}`,
  ].join('\n');
}
