-- Budapest MVP: multi-store offers (store_id, ean), store geo, curated pricing, ingredient seasonality

-- 1) Stores: chain + coordinates
ALTER TABLE public.stores
  ADD COLUMN IF NOT EXISTS chain TEXT,
  ADD COLUMN IF NOT EXISTS lat DOUBLE PRECISION NOT NULL DEFAULT 47.4979,
  ADD COLUMN IF NOT EXISTS lng DOUBLE PRECISION NOT NULL DEFAULT 19.0402;

UPDATE public.stores SET chain = 'other' WHERE slug = 'generic' AND chain IS NULL;

-- 2) Ingredients: Hungary-centric seasonality (12 months, 0..1)
ALTER TABLE public.ingredients
  ADD COLUMN IF NOT EXISTS seasonal_by_month JSONB DEFAULT NULL;

COMMENT ON COLUMN public.ingredients.seasonal_by_month IS 'Array of 12 numbers index 0=Jan .. 11=Dec, scores 0..1';

-- 3) store_products: pricing + aisle + composite PK prep
ALTER TABLE public.store_products
  ADD COLUMN IF NOT EXISTS price_huf NUMERIC(12,2),
  ADD COLUMN IF NOT EXISTS availability_confidence REAL,
  ADD COLUMN IF NOT EXISTS aisle_category TEXT,
  ADD COLUMN IF NOT EXISTS seasonal_score REAL;

ALTER TABLE public.store_products DROP CONSTRAINT IF EXISTS store_products_availability_confidence_check;
ALTER TABLE public.store_products ADD CONSTRAINT store_products_availability_confidence_check
  CHECK (availability_confidence IS NULL OR (availability_confidence >= 0 AND availability_confidence <= 1));

ALTER TABLE public.store_products DROP CONSTRAINT IF EXISTS store_products_seasonal_score_check;
ALTER TABLE public.store_products ADD CONSTRAINT store_products_seasonal_score_check
  CHECK (seasonal_score IS NULL OR (seasonal_score >= 0 AND seasonal_score <= 1));

-- 4) Enrichment: add store_id before composite PK on store_products
ALTER TABLE public.store_product_enrichment
  ADD COLUMN IF NOT EXISTS store_id UUID;

UPDATE public.store_product_enrichment spe
SET store_id = sp.store_id
FROM public.store_products sp
WHERE spe.ean = sp.ean AND spe.store_id IS NULL;

DELETE FROM public.store_product_enrichment WHERE store_id IS NULL;

ALTER TABLE public.store_product_enrichment ALTER COLUMN store_id SET NOT NULL;

ALTER TABLE public.store_product_enrichment DROP CONSTRAINT IF EXISTS store_product_enrichment_ean_fkey;
ALTER TABLE public.store_product_enrichment DROP CONSTRAINT IF EXISTS store_product_enrichment_ean_source_key;

-- 5) Pantry: drop FK to ean-only PK, add store_id for composite reference
ALTER TABLE public.pantry_items DROP CONSTRAINT IF EXISTS pantry_items_store_product_ean_fkey;

ALTER TABLE public.pantry_items
  ADD COLUMN IF NOT EXISTS store_product_store_id UUID;

UPDATE public.pantry_items pi
SET store_product_store_id = sp.store_id
FROM public.store_products sp
WHERE pi.store_product_ean IS NOT NULL
  AND sp.ean = pi.store_product_ean
  AND pi.store_product_store_id IS NULL;

-- Orphan EANs (no matching product): clear to satisfy composite FK usage
UPDATE public.pantry_items
SET store_product_ean = NULL, store_product_store_id = NULL
WHERE store_product_ean IS NOT NULL AND store_product_store_id IS NULL;

-- 6) Switch store_products primary key to (store_id, ean)
ALTER TABLE public.store_products DROP CONSTRAINT IF EXISTS store_products_pkey;
ALTER TABLE public.store_products ADD PRIMARY KEY (store_id, ean);

CREATE INDEX IF NOT EXISTS idx_store_products_ean ON public.store_products (ean);

-- 7) Re-attach foreign keys
ALTER TABLE public.pantry_items
  ADD CONSTRAINT pantry_items_store_product_fk
  FOREIGN KEY (store_product_store_id, store_product_ean)
  REFERENCES public.store_products (store_id, ean)
  ON DELETE SET NULL;

ALTER TABLE public.store_product_enrichment
  ADD CONSTRAINT store_product_enrichment_store_product_fk
  FOREIGN KEY (store_id, ean)
  REFERENCES public.store_products (store_id, ean)
  ON DELETE CASCADE;

ALTER TABLE public.store_product_enrichment
  ADD CONSTRAINT store_product_enrichment_store_source_key UNIQUE (store_id, ean, source);

-- 8) Seed Budapest chain stores (idempotent by slug)
INSERT INTO public.stores (id, name, slug, chain, lat, lng)
VALUES
  ('10000000-0000-4000-8000-000000000001'::uuid, 'Tesco Budapest', 'tesco-budapest', 'tesco', 47.4979, 19.0402),
  ('10000000-0000-4000-8000-000000000002'::uuid, 'Spar Corvin', 'spar-corvin', 'spar', 47.486, 19.056),
  ('10000000-0000-4000-8000-000000000003'::uuid, 'Lidl Blaha', 'lidl-blaha', 'lidl', 47.498, 19.062),
  ('10000000-0000-4000-8000-000000000004'::uuid, 'Aldi Budapest', 'aldi-budapest', 'aldi', 47.492, 19.045)
ON CONFLICT (slug) DO UPDATE SET
  name = EXCLUDED.name,
  chain = EXCLUDED.chain,
  lat = EXCLUDED.lat,
  lng = EXCLUDED.lng;
