-- ROKSH CategoryProductList exposes categorySEOName + sEOName for public /termekek/{cat}/{slug} URLs.

ALTER TABLE public.retailer_catalog_products
  ADD COLUMN IF NOT EXISTS seo_category_slug TEXT,
  ADD COLUMN IF NOT EXISTS seo_product_slug TEXT;

COMMENT ON COLUMN public.retailer_catalog_products.seo_category_slug IS
  'ROKSH categorySEOName (e.g. halak) for shop.aldi.hu/termekek/{cat}/{product}';
COMMENT ON COLUMN public.retailer_catalog_products.seo_product_slug IS
  'ROKSH sEOName slug for the product path and ?s= search param';

CREATE INDEX IF NOT EXISTS idx_retailer_catalog_products_seo_product_lower
  ON public.retailer_catalog_products (lower(seo_product_slug))
  WHERE seo_product_slug IS NOT NULL;
