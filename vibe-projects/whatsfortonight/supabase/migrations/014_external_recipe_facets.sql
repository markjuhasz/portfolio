-- Lean listing/facet rows for external recipes (no Groq; ingredients for matching + cards)

CREATE TABLE IF NOT EXISTS public.external_recipe_facets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source TEXT NOT NULL,
  source_id TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  description TEXT,
  cuisine TEXT,
  category TEXT,
  prep_time INT,
  cook_time INT,
  base_servings INT,
  difficulty TEXT,
  ingredients_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  image_url TEXT,
  source_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (source, source_id)
);

CREATE INDEX IF NOT EXISTS idx_external_recipe_facets_cuisine
  ON public.external_recipe_facets (lower(trim(cuisine)));

CREATE INDEX IF NOT EXISTS idx_external_recipe_facets_updated
  ON public.external_recipe_facets (updated_at DESC);
