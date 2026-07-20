-- Retailer storefront catalog (URL-keyed), raw snapshots, prices, nutrition, OFF + ingredient mapping.
-- Complements barcoded public.store_products (store_id, ean).

-- Raw HTML/JSON snapshots per fetch
CREATE TABLE IF NOT EXISTS public.store_products_raw (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_store_chain TEXT NOT NULL,
  source_url TEXT NOT NULL,
  raw_html TEXT NOT NULL DEFAULT '',
  raw_json JSONB,
  scraped_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  checksum TEXT NOT NULL,
  UNIQUE (source_store_chain, source_url, checksum)
);

CREATE INDEX IF NOT EXISTS idx_store_products_raw_chain_url
  ON public.store_products_raw (source_store_chain, source_url);
CREATE INDEX IF NOT EXISTS idx_store_products_raw_scraped
  ON public.store_products_raw (scraped_at DESC);

-- Normalized product (one row per public product URL)
CREATE TABLE IF NOT EXISTS public.retailer_catalog_products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_chain TEXT NOT NULL,
  region TEXT NOT NULL DEFAULT 'HU',
  name TEXT NOT NULL,
  brand TEXT,
  category TEXT,
  breadcrumbs_json JSONB,
  pack_size TEXT,
  unit TEXT,
  image_url TEXT,
  source_url TEXT NOT NULL,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ingredients_text TEXT,
  allergen_text TEXT,
  storage_notes TEXT,
  availability_text TEXT,
  barcode_hint TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (store_chain, source_url)
);

CREATE INDEX IF NOT EXISTS idx_retailer_catalog_products_chain
  ON public.retailer_catalog_products (store_chain);
CREATE INDEX IF NOT EXISTS idx_retailer_catalog_products_name_lower
  ON public.retailer_catalog_products (lower(name));

CREATE INDEX IF NOT EXISTS idx_retailer_catalog_products_barcode
  ON public.retailer_catalog_products (barcode_hint)
  WHERE barcode_hint IS NOT NULL;

-- Point-in-time prices (at most one row per product per calendar day in UTC)
CREATE TABLE IF NOT EXISTS public.retailer_catalog_prices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  retailer_catalog_product_id UUID NOT NULL
    REFERENCES public.retailer_catalog_products(id) ON DELETE CASCADE,
  price NUMERIC(14, 4),
  currency TEXT NOT NULL DEFAULT 'HUF',
  promo_price NUMERIC(14, 4),
  scraped_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  scraped_at_utc_date DATE GENERATED ALWAYS AS (((scraped_at AT TIME ZONE 'UTC'))::date) STORED,
  CONSTRAINT uq_retailer_catalog_prices_product_day
    UNIQUE (retailer_catalog_product_id, scraped_at_utc_date)
);

CREATE INDEX IF NOT EXISTS idx_retailer_catalog_prices_product
  ON public.retailer_catalog_prices (retailer_catalog_product_id, scraped_at DESC);

-- Nutrition per 100g/ml (snapshot; latest used by app scripts)
CREATE TABLE IF NOT EXISTS public.retailer_catalog_nutrition (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  retailer_catalog_product_id UUID NOT NULL
    REFERENCES public.retailer_catalog_products(id) ON DELETE CASCADE,
  energy_kj NUMERIC(14, 4),
  energy_kcal NUMERIC(14, 4),
  fat NUMERIC(14, 4),
  saturated_fat NUMERIC(14, 4),
  carbs NUMERIC(14, 4),
  sugar NUMERIC(14, 4),
  fiber NUMERIC(14, 4),
  protein NUMERIC(14, 4),
  salt NUMERIC(14, 4),
  nutrition_basis TEXT NOT NULL DEFAULT '100g',
  scraped_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (retailer_catalog_product_id)
);

-- Open Food Facts + optional future canonical link (one row per catalog product)
CREATE TABLE IF NOT EXISTS public.retailer_catalog_off_matching (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  retailer_catalog_product_id UUID NOT NULL
    REFERENCES public.retailer_catalog_products(id) ON DELETE CASCADE,
  open_food_facts_barcode TEXT,
  canonical_product_id UUID,
  match_confidence REAL NOT NULL DEFAULT 0,
  match_method TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (retailer_catalog_product_id)
);

CREATE INDEX IF NOT EXISTS idx_retailer_off_matching_barcode
  ON public.retailer_catalog_off_matching (open_food_facts_barcode)
  WHERE open_food_facts_barcode IS NOT NULL;

-- Planner: map storefront SKU to internal ingredient taxonomy
DO $$ BEGIN
  CREATE TYPE public.retailer_ingredient_mapping_type AS ENUM ('exact', 'substitute', 'broad_match');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS public.retailer_catalog_ingredient_map (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  retailer_catalog_product_id UUID NOT NULL
    REFERENCES public.retailer_catalog_products(id) ON DELETE CASCADE,
  ingredient_id UUID NOT NULL REFERENCES public.ingredients(id) ON DELETE CASCADE,
  mapping_type public.retailer_ingredient_mapping_type NOT NULL DEFAULT 'broad_match',
  confidence REAL NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (retailer_catalog_product_id, ingredient_id)
);

CREATE INDEX IF NOT EXISTS idx_retailer_ing_map_ingredient
  ON public.retailer_catalog_ingredient_map (ingredient_id);

-- Category discovery (bootstrap crawl)
CREATE TABLE IF NOT EXISTS public.retailer_discovered_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  label TEXT NOT NULL,
  url TEXT NOT NULL,
  parent_url TEXT,
  discovered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (url)
);

CREATE INDEX IF NOT EXISTS idx_retailer_discovered_categories_parent
  ON public.retailer_discovered_categories (parent_url);

COMMENT ON TABLE public.store_products_raw IS 'Raw storefront snapshots for re-parsing without re-crawl.';
COMMENT ON TABLE public.retailer_catalog_products IS 'Normalized URL-keyed retailer catalog; not the barcoded store_products table.';
COMMENT ON TABLE public.retailer_catalog_prices IS 'Snapshot prices; not guaranteed stock truth.';
COMMENT ON TABLE public.retailer_catalog_off_matching IS 'Open Food Facts barcode match and confidence for retailer SKUs.';
