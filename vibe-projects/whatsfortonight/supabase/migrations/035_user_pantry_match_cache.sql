-- Pantry-match caching primitives:
-- - user_storage_versions: bump version whenever pantry/shelf changes for a user
-- - user_recipe_match_cache: cached per-user per-store pantry match signals

CREATE TABLE IF NOT EXISTS public.user_storage_versions (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  pantry_version BIGINT NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.user_recipe_match_cache (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  recipe_id UUID NOT NULL REFERENCES public.recipes(id) ON DELETE CASCADE,
  store_key TEXT NOT NULL DEFAULT '',
  pantry_version BIGINT NOT NULL,
  pantry_coverage DOUBLE PRECISION,
  low_pantry_availability BOOLEAN,
  availability_at_store DOUBLE PRECISION,
  low_store_availability BOOLEAN,
  pantry_matched_count INTEGER,
  missing_ingredient_count INTEGER,
  missing_ingredient_sample JSONB,
  score DOUBLE PRECISION,
  computed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, recipe_id, store_key)
);

CREATE INDEX IF NOT EXISTS idx_user_recipe_match_cache_user_version_score
  ON public.user_recipe_match_cache (user_id, pantry_version, score DESC NULLS LAST);

CREATE INDEX IF NOT EXISTS idx_user_recipe_match_cache_user_version_coverage
  ON public.user_recipe_match_cache (user_id, pantry_version, pantry_coverage DESC NULLS LAST);

CREATE INDEX IF NOT EXISTS idx_user_recipe_match_cache_user_store_version
  ON public.user_recipe_match_cache (user_id, store_key, pantry_version);
