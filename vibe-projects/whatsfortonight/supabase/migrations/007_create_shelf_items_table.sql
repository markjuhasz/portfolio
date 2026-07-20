-- Migration: Shelf Items Table
-- Combines fridge_items and essentials into a unified shelf_items table with categories

CREATE TABLE IF NOT EXISTS public.shelf_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  item_name TEXT NOT NULL,
  quantity NUMERIC DEFAULT 1,
  unit TEXT DEFAULT '',
  category TEXT NOT NULL CHECK (category IN ('fridge', 'essential', 'spice', 'other')),
  added_at TIMESTAMPTZ DEFAULT NOW(),
  expires_at TIMESTAMPTZ
);

-- Index for performance
CREATE INDEX IF NOT EXISTS idx_shelf_items_user_id ON public.shelf_items(user_id);
CREATE INDEX IF NOT EXISTS idx_shelf_items_category ON public.shelf_items(category);

-- Enable RLS
ALTER TABLE public.shelf_items ENABLE ROW LEVEL SECURITY;

-- RLS Policies: Users can manage their own shelf items
CREATE POLICY "Users can manage own shelf items" ON public.shelf_items
  FOR ALL USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Migrate existing fridge_items to shelf_items (if fridge_items table exists)
DO $$
BEGIN
  IF EXISTS (SELECT FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'fridge_items') THEN
    INSERT INTO public.shelf_items (user_id, item_name, quantity, unit, category, added_at, expires_at)
    SELECT user_id, item_name, quantity, unit, 'fridge'::TEXT, added_at, expires_at
    FROM public.fridge_items
    WHERE NOT EXISTS (
      SELECT 1 FROM public.shelf_items si 
      WHERE si.user_id = fridge_items.user_id 
      AND si.item_name = fridge_items.item_name
      AND si.category = 'fridge'
    );
  END IF;
END $$;

-- Migrate existing essentials to shelf_items (if essentials table exists)
DO $$
BEGIN
  IF EXISTS (SELECT FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'essentials') THEN
    INSERT INTO public.shelf_items (user_id, item_name, quantity, unit, category, added_at, expires_at)
    SELECT user_id, item_name, quantity, unit, 'essential'::TEXT, added_at, NULL
    FROM public.essentials
    WHERE NOT EXISTS (
      SELECT 1 FROM public.shelf_items si 
      WHERE si.user_id = essentials.user_id 
      AND si.item_name = essentials.item_name
      AND si.category = 'essential'
    );
  END IF;
END $$;

-- Note: The old tables (fridge_items, essentials) can be dropped in a future migration
-- after confirming the migration worked correctly

