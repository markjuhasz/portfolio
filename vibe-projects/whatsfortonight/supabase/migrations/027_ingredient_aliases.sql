-- WHA-8 / shopping-list matches: bilingual aliases for public.ingredients (e.g. "leek" → "Leeks",
-- "póréhagyma" → "Leeks"). Used by resolveIngredientIdByName and huRetailNameLikePatterns so
-- LIKE search on retailer_catalog_products / store_products covers HU shelf wording.

CREATE TABLE IF NOT EXISTS public.ingredient_aliases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ingredient_id UUID NOT NULL
    REFERENCES public.ingredients(id) ON DELETE CASCADE,
  alias TEXT NOT NULL,
  locale TEXT NOT NULL DEFAULT 'en',
  source TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Unique per (ingredient, case-folded alias, locale)
CREATE UNIQUE INDEX IF NOT EXISTS uq_ingredient_aliases_ing_alias_locale
  ON public.ingredient_aliases (ingredient_id, lower(alias), locale);

-- Case-folded alias lookup
CREATE INDEX IF NOT EXISTS idx_ingredient_aliases_alias_lower
  ON public.ingredient_aliases (lower(alias));

CREATE INDEX IF NOT EXISTS idx_ingredient_aliases_ingredient
  ON public.ingredient_aliases (ingredient_id);

COMMENT ON TABLE public.ingredient_aliases IS
  'EN/HU synonyms for public.ingredients; used by recipe → shopping resolution to bridge recipe wording and HU shelf wording.';
COMMENT ON COLUMN public.ingredient_aliases.locale IS
  'BCP-47-style language tag (e.g. en, hu).';
COMMENT ON COLUMN public.ingredient_aliases.source IS
  'Free-form tag for provenance (e.g. "seed:en-hu-v1", "manual", "breadcrumb-mining").';
