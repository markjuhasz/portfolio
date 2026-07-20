-- Recipe corpus ingestion pipeline state and dedupe guards.

CREATE UNIQUE INDEX IF NOT EXISTS idx_recipes_source_provider_source_id_unique
  ON public.recipes (source_provider, source_id)
  WHERE source_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.recipe_ingestion_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  status TEXT NOT NULL DEFAULT 'running'
    CHECK (status IN ('running', 'completed', 'failed', 'cancelled')),
  target_count INT NOT NULL DEFAULT 2000,
  inserted_count INT NOT NULL DEFAULT 0,
  discovered_count INT NOT NULL DEFAULT 0,
  duplicate_count INT NOT NULL DEFAULT 0,
  skipped_count INT NOT NULL DEFAULT 0,
  failed_count INT NOT NULL DEFAULT 0,
  dry_run BOOLEAN NOT NULL DEFAULT FALSE,
  provider TEXT,
  current_query TEXT,
  current_offset INT NOT NULL DEFAULT 0,
  options JSONB NOT NULL DEFAULT '{}'::jsonb,
  last_error TEXT,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_recipe_ingestion_runs_status
  ON public.recipe_ingestion_runs (status, updated_at DESC);

CREATE TABLE IF NOT EXISTS public.recipe_ingestion_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id UUID NOT NULL REFERENCES public.recipe_ingestion_runs(id) ON DELETE CASCADE,
  source TEXT NOT NULL,
  source_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (
      status IN (
        'pending',
        'duplicate',
        'fetched',
        'inserted',
        'skipped',
        'failed',
        'dry_run'
      )
    ),
  title TEXT,
  source_url TEXT,
  image_url TEXT,
  dedupe_key TEXT NOT NULL,
  recipe_id UUID REFERENCES public.recipes(id) ON DELETE SET NULL,
  attempts INT NOT NULL DEFAULT 0,
  error_code TEXT,
  error_message TEXT,
  raw_candidate JSONB NOT NULL DEFAULT '{}'::jsonb,
  raw_detail JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at TIMESTAMPTZ,
  UNIQUE (run_id, source, source_id)
);

CREATE INDEX IF NOT EXISTS idx_recipe_ingestion_items_run_status
  ON public.recipe_ingestion_items (run_id, status, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_recipe_ingestion_items_source
  ON public.recipe_ingestion_items (source, source_id);

