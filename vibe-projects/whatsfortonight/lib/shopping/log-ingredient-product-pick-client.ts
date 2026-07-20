import type { IngredientProductPickSource } from '@/lib/shopping/ingredient-product-pick-events';

export type LogIngredientProductPickClientInput = {
  storeId: string;
  recipeId: string | null;
  ingredientId: string | null;
  ingredientNameSnapshot: string;
  productNameSnapshot: string;
  storeProductEan: string | null;
  retailerCatalogProductId: string | null;
  source: IngredientProductPickSource;
};

/** Best-effort analytics POST; does not throw (swallows network / 401). */
export function logIngredientProductPickClient(input: LogIngredientProductPickClientInput): void {
  const ean = (input.storeProductEan ?? '').trim();
  const cat = (input.retailerCatalogProductId ?? '').trim();
  if (!ean && !cat) return;

  void fetch('/api/recipes/ingredient-product-pick', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({
      store_id: input.storeId,
      recipe_id: input.recipeId,
      ingredient_id: input.ingredientId,
      ingredient_name_snapshot: input.ingredientNameSnapshot,
      product_name_snapshot: input.productNameSnapshot,
      store_product_ean: ean || null,
      retailer_catalog_product_id: cat || null,
      source: input.source,
    }),
  }).catch(() => {});
}
