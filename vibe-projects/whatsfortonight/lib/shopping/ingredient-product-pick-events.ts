import { sql } from '@/lib/db';

export type IngredientProductPickSource = 'recipe_shopping_panel' | 'ingredient_badge';

export type InsertIngredientProductPickEventInput = {
  userId: string;
  storeId: string;
  recipeId: string | null;
  ingredientId: string | null;
  ingredientNameSnapshot: string;
  productNameSnapshot: string;
  storeProductEan: string | null;
  retailerCatalogProductId: string | null;
  source: IngredientProductPickSource;
};

/**
 * Persists a single user product choice for analytics (mapping / ranking improvements).
 * Caller must ensure at least one of EAN or catalog id is set (matches DB CHECK).
 */
export async function insertIngredientProductPickEvent(
  input: InsertIngredientProductPickEventInput
): Promise<void> {
  const ean = (input.storeProductEan ?? '').trim();
  const catalogId = (input.retailerCatalogProductId ?? '').trim();
  if (!ean && !catalogId) return;

  await sql`
    INSERT INTO public.ingredient_product_pick_events (
      user_id,
      store_id,
      recipe_id,
      ingredient_id,
      ingredient_name_snapshot,
      product_name_snapshot,
      store_product_ean,
      retailer_catalog_product_id,
      source
    ) VALUES (
      ${input.userId}::uuid,
      ${input.storeId}::uuid,
      ${input.recipeId ? input.recipeId : null}::uuid,
      ${input.ingredientId ? input.ingredientId : null}::uuid,
      ${input.ingredientNameSnapshot.trim().slice(0, 500)},
      ${input.productNameSnapshot.trim().slice(0, 500)},
      ${ean ? ean.slice(0, 32) : null},
      ${catalogId ? catalogId : null}::uuid,
      ${input.source}
    )
  `;
}
