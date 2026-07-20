-- API Ninjas nutrition/OCR enrichment cache + canonical ingredient nutrition profiles

CREATE TABLE IF NOT EXISTS public.external_nutrition_cache (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source TEXT NOT NULL,
  cache_kind TEXT NOT NULL,
  cache_key TEXT NOT NULL,
  query_text TEXT,
  quantity_text TEXT,
  raw_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  normalized_json JSONB,
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  UNIQUE (source, cache_kind, cache_key)
);

CREATE INDEX IF NOT EXISTS idx_external_nutrition_cache_expires
  ON public.external_nutrition_cache (expires_at);

CREATE INDEX IF NOT EXISTS idx_external_nutrition_cache_lookup
  ON public.external_nutrition_cache (source, cache_kind, cache_key);

CREATE TABLE IF NOT EXISTS public.ingredient_nutrition_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ingredient_id UUID NOT NULL REFERENCES public.ingredients(id) ON DELETE CASCADE,
  source TEXT NOT NULL DEFAULT 'apininjas',
  serving_basis TEXT NOT NULL DEFAULT '100g',
  confidence TEXT,
  nutrition_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (ingredient_id, source, serving_basis)
);

CREATE INDEX IF NOT EXISTS idx_ingredient_nutrition_profiles_ingredient
  ON public.ingredient_nutrition_profiles (ingredient_id);
