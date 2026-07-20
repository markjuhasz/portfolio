/**
 * retailer_catalog_products.grocery_kind (migration 021) + breadcrumb backfill (022).
 * There is no separate "drink" column: beverages are still food_drink for the DB.
 */

export function retailerCatalogProductSurfacedInApp(
  groceryKind: string | null | undefined
): boolean {
  return (groceryKind ?? 'unknown') !== 'non_food';
}
