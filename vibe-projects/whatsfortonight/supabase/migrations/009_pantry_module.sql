-- Pantry module: catalog (stores, ingredients, store_products), starter kit, pantry_items
-- Run on Neon after 008_create_auth_users.sql

-- Location enum for pantry items
DO $$ BEGIN
  CREATE TYPE public.pantry_location AS ENUM ('fridge', 'freezer', 'pantry', 'other');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- Stores (minimal; required for store_products.store_id)
CREATE TABLE IF NOT EXISTS public.stores (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT UNIQUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

INSERT INTO public.stores (id, name, slug)
SELECT '00000000-0000-4000-8000-000000000001'::uuid, 'Generic / unknown', 'generic'
WHERE NOT EXISTS (SELECT 1 FROM public.stores WHERE slug = 'generic' OR id = '00000000-0000-4000-8000-000000000001'::uuid);

-- Global ingredient catalog
CREATE TABLE IF NOT EXISTS public.ingredients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'other',
  nutriscore_grade TEXT,
  additives_risk TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ingredients_name_lower ON public.ingredients (lower(name));
CREATE INDEX IF NOT EXISTS idx_ingredients_category ON public.ingredients (category);

-- Barcoded products (Open Food Facts and similar)
CREATE TABLE IF NOT EXISTS public.store_products (
  ean TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE RESTRICT,
  nutriscore_grade TEXT,
  per_100g_nutrition JSONB DEFAULT '{}'::jsonb,
  raw_off JSONB,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_store_products_name_lower ON public.store_products (lower(name));
CREATE INDEX IF NOT EXISTS idx_store_products_store_id ON public.store_products (store_id);

-- Starter kit definition (references ingredients)
CREATE TABLE IF NOT EXISTS public.pantry_starter_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ingredient_id UUID NOT NULL REFERENCES public.ingredients(id) ON DELETE CASCADE,
  default_quantity NUMERIC NOT NULL DEFAULT 1,
  default_unit TEXT NOT NULL DEFAULT '',
  default_location public.pantry_location NOT NULL DEFAULT 'pantry',
  sort_order INTEGER NOT NULL DEFAULT 0,
  UNIQUE (ingredient_id)
);

-- User pantry rows
CREATE TABLE IF NOT EXISTS public.pantry_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  ingredient_id UUID REFERENCES public.ingredients(id) ON DELETE SET NULL,
  custom_label TEXT,
  store_product_ean TEXT REFERENCES public.store_products(ean) ON DELETE SET NULL,
  location public.pantry_location NOT NULL DEFAULT 'pantry',
  quantity NUMERIC NOT NULL DEFAULT 1,
  unit TEXT NOT NULL DEFAULT '',
  best_before DATE,
  health_score TEXT,
  notes TEXT,
  legacy_shelf_item_id UUID UNIQUE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT pantry_items_label_or_ingredient CHECK (
    ingredient_id IS NOT NULL
    OR (custom_label IS NOT NULL AND length(trim(custom_label)) > 0)
  )
);

CREATE INDEX IF NOT EXISTS idx_pantry_items_user_location ON public.pantry_items (user_id, location);
CREATE INDEX IF NOT EXISTS idx_pantry_items_user_best_before ON public.pantry_items (user_id, best_before);
CREATE INDEX IF NOT EXISTS idx_pantry_items_user_id ON public.pantry_items (user_id);

CREATE INDEX IF NOT EXISTS idx_pantry_items_expiring ON public.pantry_items (user_id, best_before)
  WHERE best_before IS NOT NULL;

ALTER TABLE public.pantry_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can manage own pantry items" ON public.pantry_items;

CREATE POLICY "Users can manage own pantry items" ON public.pantry_items
  FOR ALL USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Seed ingredients (idempotent by name)
INSERT INTO public.ingredients (name, category, nutriscore_grade, additives_risk)
SELECT v.name, v.category, v.nutriscore_grade, v.additives_risk
FROM (VALUES
  ('Salt', 'spice', NULL, 'low'),
  ('Black pepper', 'spice', NULL, 'low'),
  ('Olive oil', 'oil', 'c', 'low'),
  ('Vegetable oil', 'oil', 'd', 'low'),
  ('All-purpose flour', 'bakery', NULL, 'low'),
  ('Granulated sugar', 'bakery', NULL, 'low'),
  ('Baking powder', 'bakery', NULL, 'low'),
  ('White rice', 'grain', NULL, 'low'),
  ('Pasta', 'grain', NULL, 'low'),
  ('Garlic', 'veg', NULL, 'low'),
  ('Onion', 'veg', NULL, 'low'),
  ('Milk', 'dairy', 'b', 'low'),
  ('Butter', 'dairy', 'd', 'medium'),
  ('Eggs', 'protein', 'a', 'low'),
  ('Soy sauce', 'condiment', 'c', 'medium'),
  ('Vinegar', 'condiment', NULL, 'low'),
  ('Honey', 'bakery', 'c', 'low'),
  ('Canned tomatoes', 'veg', 'a', 'low'),
  ('Chicken stock', 'other', 'c', 'medium'),
  ('Paprika', 'spice', NULL, 'low')
) AS v(name, category, nutriscore_grade, additives_risk)
WHERE NOT EXISTS (
  SELECT 1 FROM public.ingredients i WHERE lower(i.name) = lower(v.name)
);

-- Starter kit rows (link to seeded ingredients by name)
INSERT INTO public.pantry_starter_items (ingredient_id, default_quantity, default_unit, default_location, sort_order)
SELECT i.id, s.qty, s.u, s.loc::public.pantry_location, s.ord
FROM (VALUES
  ('Salt', 1, 'pcs', 'pantry', 1),
  ('Black pepper', 1, 'pcs', 'pantry', 2),
  ('Olive oil', 500, 'ml', 'pantry', 3),
  ('Vegetable oil', 500, 'ml', 'pantry', 4),
  ('All-purpose flour', 1000, 'g', 'pantry', 5),
  ('Granulated sugar', 500, 'g', 'pantry', 6),
  ('Baking powder', 1, 'pcs', 'pantry', 7),
  ('White rice', 1000, 'g', 'pantry', 8),
  ('Pasta', 500, 'g', 'pantry', 9),
  ('Garlic', 1, 'heads', 'pantry', 10),
  ('Onion', 4, 'pcs', 'pantry', 11),
  ('Milk', 1, 'L', 'fridge', 12),
  ('Butter', 250, 'g', 'fridge', 13),
  ('Eggs', 10, 'pcs', 'fridge', 14),
  ('Soy sauce', 1, 'pcs', 'pantry', 15),
  ('Vinegar', 500, 'ml', 'pantry', 16),
  ('Honey', 1, 'pcs', 'pantry', 17),
  ('Canned tomatoes', 2, 'pcs', 'pantry', 18),
  ('Chicken stock', 1, 'L', 'pantry', 19),
  ('Paprika', 1, 'pcs', 'pantry', 20)
) AS s(name, qty, u, loc, ord)
JOIN public.ingredients i ON lower(i.name) = lower(s.name)
ON CONFLICT (ingredient_id) DO NOTHING;
