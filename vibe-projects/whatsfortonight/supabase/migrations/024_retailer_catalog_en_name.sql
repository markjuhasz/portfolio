-- English display/search name for retailer SKUs (translated from HU `name` for ingredient matching & shopping).

ALTER TABLE public.retailer_catalog_products
  ADD COLUMN IF NOT EXISTS en_name TEXT;

ALTER TABLE public.retailer_catalog_products
  ADD COLUMN IF NOT EXISTS en_name_at TIMESTAMPTZ;

COMMENT ON COLUMN public.retailer_catalog_products.en_name IS
  'English grocery label for the product title; used with embeddings and store_products matching.';

CREATE INDEX IF NOT EXISTS idx_retailer_catalog_products_en_name_lower
  ON public.retailer_catalog_products (lower(en_name))
  WHERE en_name IS NOT NULL;
