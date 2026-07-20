-- Classify retailer SKUs for planner/shopping: edible grocery vs non-food (cleaning, paper, etc.)

ALTER TABLE public.retailer_catalog_products
  ADD COLUMN IF NOT EXISTS grocery_kind TEXT NOT NULL DEFAULT 'unknown';

ALTER TABLE public.retailer_catalog_products
  DROP CONSTRAINT IF EXISTS retailer_catalog_products_grocery_kind_check;

ALTER TABLE public.retailer_catalog_products
  ADD CONSTRAINT retailer_catalog_products_grocery_kind_check
  CHECK (grocery_kind IN ('food_drink', 'non_food', 'unknown'));

ALTER TABLE public.retailer_catalog_products
  ADD COLUMN IF NOT EXISTS grocery_kind_at TIMESTAMPTZ;

COMMENT ON COLUMN public.retailer_catalog_products.grocery_kind IS
  'food_drink = edible/beverage; non_food = exclude from ingredient mapping & recipe shopping; unknown = not yet classified';

CREATE INDEX IF NOT EXISTS idx_retailer_catalog_products_grocery_kind
  ON public.retailer_catalog_products (store_chain, grocery_kind);
