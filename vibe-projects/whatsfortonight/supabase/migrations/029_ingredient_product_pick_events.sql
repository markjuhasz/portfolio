-- Anonymous-friendly telemetry: which catalog / shelf SKU users pick for a recipe ingredient.
-- Used to refine retailer_catalog_ingredient_map, aliases, and default ranking (not for RLS-protected PII flows).

CREATE TABLE IF NOT EXISTS public.ingredient_product_pick_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  recipe_id UUID REFERENCES public.recipes(id) ON DELETE SET NULL,
  ingredient_id UUID REFERENCES public.ingredients(id) ON DELETE SET NULL,
  ingredient_name_snapshot TEXT NOT NULL,
  product_name_snapshot TEXT NOT NULL,
  store_product_ean TEXT,
  retailer_catalog_product_id UUID REFERENCES public.retailer_catalog_products(id) ON DELETE SET NULL,
  source TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT ingredient_product_pick_events_source_check
    CHECK (source IN ('recipe_shopping_panel', 'ingredient_badge')),
  CONSTRAINT ingredient_product_pick_events_product_ref_check
    CHECK (
      (store_product_ean IS NOT NULL AND trim(store_product_ean) <> '')
      OR retailer_catalog_product_id IS NOT NULL
    )
);

CREATE INDEX IF NOT EXISTS idx_ingredient_pick_events_user_created
  ON public.ingredient_product_pick_events (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ingredient_pick_events_ingredient_catalog
  ON public.ingredient_product_pick_events (ingredient_id, retailer_catalog_product_id)
  WHERE ingredient_id IS NOT NULL AND retailer_catalog_product_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_ingredient_pick_events_catalog
  ON public.ingredient_product_pick_events (retailer_catalog_product_id)
  WHERE retailer_catalog_product_id IS NOT NULL;

COMMENT ON TABLE public.ingredient_product_pick_events IS
  'User-chosen store/catalog product for a recipe ingredient; append-only signal for mapping quality and ranking.';

COMMENT ON COLUMN public.ingredient_product_pick_events.source IS
  'recipe_shopping_panel = picker in RecipeShoppingPanel; ingredient_badge = IngredientCoverageTrigger popover.';

COMMENT ON COLUMN public.ingredient_product_pick_events.ingredient_name_snapshot IS
  'Recipe wording at pick time (survives ingredient row churn).';

COMMENT ON COLUMN public.ingredient_product_pick_events.product_name_snapshot IS
  'Chosen product display name at pick time.';
