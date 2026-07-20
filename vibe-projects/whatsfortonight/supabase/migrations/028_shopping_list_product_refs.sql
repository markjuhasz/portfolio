-- Shopping list rows can remember which store SKU / catalog row was selected when added.
-- This lets the saved list show snapshot prices, a matched-SKU chip, and allows the
-- picker in RecipeShoppingPanel to persist alternative choices.

ALTER TABLE public.shopping_list
  ADD COLUMN IF NOT EXISTS store_product_store_id UUID,
  ADD COLUMN IF NOT EXISTS store_product_ean TEXT,
  ADD COLUMN IF NOT EXISTS retailer_catalog_product_id UUID
    REFERENCES public.retailer_catalog_products(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS price_huf_snapshot NUMERIC,
  ADD COLUMN IF NOT EXISTS nutriscore_grade_snapshot TEXT,
  ADD COLUMN IF NOT EXISTS packs_needed NUMERIC;

CREATE INDEX IF NOT EXISTS idx_shopping_list_store_product
  ON public.shopping_list (store_product_store_id, store_product_ean)
  WHERE store_product_ean IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_shopping_list_retailer_catalog_product
  ON public.shopping_list (retailer_catalog_product_id)
  WHERE retailer_catalog_product_id IS NOT NULL;

COMMENT ON COLUMN public.shopping_list.store_product_ean IS
  'Barcode of the chosen store_products row when the user confirmed a specific SKU.';
COMMENT ON COLUMN public.shopping_list.price_huf_snapshot IS
  'Price captured at add-time (store_products.price_huf * packs_needed is the row total).';
COMMENT ON COLUMN public.shopping_list.packs_needed IS
  'How many packs of the matched SKU cover the recipe need (reconciled units), NULL when unknown.';
