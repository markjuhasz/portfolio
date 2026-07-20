-- Recipe- and TSV-friendly ingredient names that were missing from 020 but are used in
-- data/ingredient-aliases-en-hu.tsv (and many English recipes). Idempotent by lower(name).

INSERT INTO public.ingredients (name, category, nutriscore_grade, additives_risk)
SELECT v.name, v.category, NULL::text, NULL::text
FROM (VALUES
  ('Blueberries', 'fruit'),
  ('Strawberries', 'fruit'),
  ('Raspberries', 'fruit'),
  ('Blackberries', 'fruit'),
  ('Cherries', 'fruit'),
  ('Grapes', 'fruit'),
  ('Peach', 'fruit'),
  ('Plum', 'fruit'),
  ('Watermelon', 'fruit'),
  ('Cantaloupe', 'fruit'),
  ('Kiwi', 'fruit'),
  ('Cheese', 'dairy')
) AS v(name, category)
WHERE NOT EXISTS (
  SELECT 1 FROM public.ingredients i
  WHERE lower(trim(i.name)) = lower(trim(v.name))
);
