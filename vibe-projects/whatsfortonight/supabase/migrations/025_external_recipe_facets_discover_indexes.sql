-- Support browse/discovery filters (prep time) on facet table

CREATE INDEX IF NOT EXISTS idx_external_recipe_facets_prep_time
  ON public.external_recipe_facets (prep_time)
  WHERE prep_time IS NOT NULL;
