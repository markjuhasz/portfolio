-- Extra staples for HU retail ↔ ingredient mapping (tofu variants, iceberg lettuce).

INSERT INTO public.ingredients (name, category, nutriscore_grade, additives_risk)
SELECT v.name, v.category, v.nutriscore_grade, v.additives_risk
FROM (VALUES
  ('Iceberg lettuce', 'veg', NULL::text, NULL::text),
  ('Smoked tofu', 'protein', NULL::text, 'low'::text),
  ('Teriyaki tofu', 'protein', NULL::text, 'low'::text),
  ('Marinated tofu', 'protein', NULL::text, 'low'::text)
) AS v(name, category, nutriscore_grade, additives_risk)
WHERE NOT EXISTS (
  SELECT 1 FROM public.ingredients i
  WHERE lower(trim(i.name)) = lower(trim(v.name))
);
