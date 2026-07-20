import { sql } from '@/lib/db';

/** Single pantry row with ingredient, store product, and optional Aldi retailer catalog enrichment. */
export async function fetchPantryDetailRow(
  itemId: string
): Promise<Record<string, unknown> | undefined> {
  const rows = await sql`
    SELECT
      pi.*,
      i.name AS ingredient_name,
      i.category AS ingredient_category,
      i.nutriscore_grade AS ingredient_nutriscore_grade,
      i.additives_risk AS ingredient_additives_risk,
      sp.name AS store_product_name,
      sp.per_100g_nutrition AS store_product_per_100g_nutrition,
      sp.raw_off AS store_product_raw_off,
      rcp.id AS rcp_id,
      rcp.name AS rcp_name,
      rcp.brand AS rcp_brand,
      rcp.source_url AS rcp_source_url,
      rcp.seo_category_slug AS rcp_seo_category_slug,
      rcp.seo_product_slug AS rcp_seo_product_slug,
      rcpn.energy_kj AS rcpn_energy_kj,
      rcpn.energy_kcal AS rcpn_energy_kcal,
      rcpn.fat AS rcpn_fat,
      rcpn.saturated_fat AS rcpn_saturated_fat,
      rcpn.carbs AS rcpn_carbs,
      rcpn.sugar AS rcpn_sugar,
      rcpn.fiber AS rcpn_fiber,
      rcpn.protein AS rcpn_protein,
      rcpn.salt AS rcpn_salt,
      rcpn.nutrition_basis AS rcp_nutrition_basis,
      rcpn.nutriscore_score AS rcpn_nutriscore_score,
      rcpn.nutriscore_grade AS rcpn_nutriscore_grade,
      rcm.open_food_facts_barcode AS rcp_off_barcode,
      rcp_off_name.rcp_off_english_name AS rcp_off_english_name
    FROM public.pantry_items pi
    LEFT JOIN public.ingredients i ON i.id = pi.ingredient_id
    LEFT JOIN public.store_products sp
      ON sp.store_id = pi.store_product_store_id
      AND sp.ean = pi.store_product_ean
    LEFT JOIN public.retailer_catalog_products rcp
      ON rcp.id = pi.retailer_catalog_product_id
      AND COALESCE(rcp.grocery_kind, 'unknown') <> 'non_food'
    LEFT JOIN public.retailer_catalog_nutrition rcpn
      ON rcpn.retailer_catalog_product_id = rcp.id
    LEFT JOIN public.retailer_catalog_off_matching rcm
      ON rcm.retailer_catalog_product_id = rcp.id
    LEFT JOIN LATERAL (
      SELECT sp2.name AS rcp_off_english_name
      FROM public.store_products sp2
      INNER JOIN public.stores s ON s.id = sp2.store_id
        AND lower(trim(coalesce(s.chain, ''))) = 'aldi'
      WHERE sp2.ean = regexp_replace(coalesce(rcm.open_food_facts_barcode, ''), '[^0-9]', '', 'g')
        AND length(regexp_replace(coalesce(rcm.open_food_facts_barcode, ''), '[^0-9]', '', 'g')) >= 8
      ORDER BY sp2.updated_at DESC NULLS LAST
      LIMIT 1
    ) rcp_off_name ON rcm.id IS NOT NULL
    WHERE pi.id = ${itemId}::uuid
    LIMIT 1
  `;
  return rows[0] as Record<string, unknown> | undefined;
}
