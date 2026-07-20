import { sql } from '@/lib/db';

/** Storefront rows: default excludes non_food; `all` includes cleaning/paper SKUs. */
export type GroceryKindFilter = 'groceries' | 'food_drink' | 'unknown' | 'all';

export function sqlGroceryKindFilter(scope: GroceryKindFilter) {
  switch (scope) {
    case 'food_drink':
      return sql`p.grocery_kind = 'food_drink'`;
    case 'unknown':
      return sql`COALESCE(p.grocery_kind, 'unknown') = 'unknown'`;
    case 'all':
      return sql`TRUE`;
    default:
      return sql`COALESCE(p.grocery_kind, 'unknown') <> 'non_food'`;
  }
}

/**
 * Lexical storefront match. Raw HTML/JSON scan is optional (expensive); off by default (WHA-8).
 */
export function sqlStorefrontLexicalMatch(
  pattern: string,
  includeRawSnapshot: boolean
) {
  const rawExists = includeRawSnapshot
    ? sql`
            OR EXISTS (
              SELECT 1
              FROM public.store_products_raw r
              WHERE r.source_store_chain = p.store_chain
                AND r.source_url = p.source_url
                AND (
                  lower(r.raw_html) LIKE lower(${pattern})
                  OR lower(coalesce(r.raw_json::text, '')) LIKE lower(${pattern})
                )
            )
          `
    : sql``;

  return sql`(
            lower(p.name) LIKE lower(${pattern})
            OR lower(coalesce(p.en_name, '')) LIKE lower(${pattern})
            OR lower(coalesce(p.brand, '')) LIKE lower(${pattern})
            OR lower(coalesce(p.category, '')) LIKE lower(${pattern})
            OR lower(coalesce(p.pack_size, '')) LIKE lower(${pattern})
            OR lower(coalesce(p.unit, '')) LIKE lower(${pattern})
            OR lower(coalesce(p.ingredients_text, '')) LIKE lower(${pattern})
            OR lower(coalesce(p.allergen_text, '')) LIKE lower(${pattern})
            OR lower(coalesce(p.storage_notes, '')) LIKE lower(${pattern})
            OR lower(coalesce(p.availability_text, '')) LIKE lower(${pattern})
            OR lower(coalesce(p.seo_product_slug, '')) LIKE lower(${pattern})
            OR lower(coalesce(p.seo_category_slug, '')) LIKE lower(${pattern})
            OR lower(coalesce(p.barcode_hint, '')) LIKE lower(${pattern})
            OR lower(coalesce(p.source_url, '')) LIKE lower(${pattern})
            ${rawExists}
          )`;
}
