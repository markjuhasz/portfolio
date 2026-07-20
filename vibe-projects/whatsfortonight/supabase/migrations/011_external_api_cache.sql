-- External API response caching, request logging, optional enrichment rows

CREATE TABLE IF NOT EXISTS public.external_recipe_cache (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source TEXT NOT NULL,
  cache_kind TEXT NOT NULL DEFAULT 'response',
  external_key TEXT NOT NULL,
  raw_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  normalized_json JSONB,
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  UNIQUE (source, cache_kind, external_key)
);

CREATE INDEX IF NOT EXISTS idx_external_recipe_cache_expires
  ON public.external_recipe_cache (expires_at);

CREATE TABLE IF NOT EXISTS public.external_product_cache (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source TEXT NOT NULL DEFAULT 'openfoodfacts',
  external_key TEXT NOT NULL,
  raw_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  normalized_json JSONB,
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  UNIQUE (source, external_key)
);

CREATE INDEX IF NOT EXISTS idx_external_product_cache_expires
  ON public.external_product_cache (expires_at);

CREATE TABLE IF NOT EXISTS public.api_request_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider TEXT NOT NULL,
  endpoint TEXT NOT NULL,
  method TEXT NOT NULL DEFAULT 'GET',
  status_code INT,
  duration_ms INT,
  error_message TEXT,
  meta JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_api_request_log_created ON public.api_request_log (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_api_request_log_provider ON public.api_request_log (provider);

CREATE TABLE IF NOT EXISTS public.store_product_enrichment (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ean TEXT NOT NULL REFERENCES public.store_products(ean) ON DELETE CASCADE,
  source TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (ean, source)
);
