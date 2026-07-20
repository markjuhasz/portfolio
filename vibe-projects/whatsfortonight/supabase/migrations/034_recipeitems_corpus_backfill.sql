-- Tag legacy rows imported via scripts/import-recipeitems-json.ts (placeholder instructions)
-- so Discovery can filter `source=recipeitems` without re-importing everything.

UPDATE public.recipes r
SET
  recipe_data = jsonb_set(
    jsonb_set(
      COALESCE(r.recipe_data, '{}'::jsonb),
      '{_wftOriginalBlogSource}',
      to_jsonb(r.source_provider),
      true
    ),
    '{_wftCorpus}',
    to_jsonb('recipeitems-latest'::text),
    true
  ),
  source_provider = 'recipeitems'
WHERE r.user_id IS NULL
  AND r.source_id IS NOT NULL
  AND (r.recipe_data #>> '{instructions,detailed,0,text}') = 'Follow source URL instructions.'
  AND COALESCE(r.recipe_data->>'_wftCorpus', '') <> 'recipeitems-latest';
