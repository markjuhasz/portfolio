-- Migration: Essentials Table
-- Creates table for pantry essentials (flour, spices, etc.) that aren't fridge items

CREATE TABLE IF NOT EXISTS public.essentials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  item_name TEXT NOT NULL,
  quantity NUMERIC DEFAULT 1,
  unit TEXT DEFAULT '',
  added_at TIMESTAMPTZ DEFAULT NOW()
);

-- Index for performance
CREATE INDEX IF NOT EXISTS idx_essentials_user_id ON public.essentials(user_id);

-- Enable RLS
ALTER TABLE public.essentials ENABLE ROW LEVEL SECURITY;

-- RLS Policies: Users can manage their own essentials
CREATE POLICY "Users can manage own essentials" ON public.essentials
  FOR ALL USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

