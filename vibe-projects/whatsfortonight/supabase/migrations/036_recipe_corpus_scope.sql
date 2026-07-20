-- Recipe corpus scoping for fast default discovery/search.
-- Lightweight version to avoid storage bloat on constrained Neon projects.
-- NOTE: We intentionally avoid full-table UPDATE backfills and GIN indexes.

-- Default role/source metadata for future writes.
ALTER TABLE public.recipes
ALTER COLUMN recipe_data SET DEFAULT
  jsonb_set(
    jsonb_set(
      '{}'::jsonb,
      '{_wftCorpusRole}',
      to_jsonb('secondary'::text),
      true
    ),
    '{_wftCorpusSource}',
    to_jsonb('wider-database'::text),
    true
  );

-- Scope selector index used by local discover/search filters.
CREATE INDEX IF NOT EXISTS idx_recipes_corpus_source
  ON public.recipes ((recipe_data->>'_wftCorpusSource'));

-- Role selector for future primary/secondary filtering.
CREATE INDEX IF NOT EXISTS idx_recipes_corpus_role
  ON public.recipes ((recipe_data->>'_wftCorpusRole'));

-- Primary/default corpus lookup index.
CREATE INDEX IF NOT EXISTS idx_recipes_default_corpus_lookup
  ON public.recipes (created_at DESC, cuisine, category, prep_time)
  WHERE (recipe_data->>'_wftCorpusSource') IN ('bbc-goodfood', 'epicurious-13k');
