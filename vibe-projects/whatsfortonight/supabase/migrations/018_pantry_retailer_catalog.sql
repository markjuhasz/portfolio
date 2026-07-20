-- Link pantry items to Aldi HU retailer catalog rows (storefront snapshot) when no barcoded SKU is used.

ALTER TABLE public.pantry_items
  ADD COLUMN IF NOT EXISTS retailer_catalog_product_id UUID
    REFERENCES public.retailer_catalog_products(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_pantry_items_retailer_catalog_product
  ON public.pantry_items (retailer_catalog_product_id)
  WHERE retailer_catalog_product_id IS NOT NULL;

COMMENT ON COLUMN public.pantry_items.retailer_catalog_product_id IS
  'Optional FK to retailer_catalog_products (e.g. Aldi storefront scrape) for detail + nutrition when not using store_products EAN.';
