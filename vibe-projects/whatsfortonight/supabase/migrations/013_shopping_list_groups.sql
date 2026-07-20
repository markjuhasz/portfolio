-- Group shopping rows into named lists: one manual list per user + one per meal plan.

CREATE TABLE IF NOT EXISTS public.shopping_lists (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('manual', 'meal_plan')),
  meal_plan_id UUID REFERENCES public.meal_plans(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS shopping_lists_one_manual_per_user
  ON public.shopping_lists (user_id)
  WHERE kind = 'manual';

CREATE UNIQUE INDEX IF NOT EXISTS shopping_lists_one_per_meal_plan
  ON public.shopping_lists (user_id, meal_plan_id)
  WHERE meal_plan_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_shopping_lists_user_id ON public.shopping_lists (user_id);

ALTER TABLE public.shopping_list
  ADD COLUMN IF NOT EXISTS list_id UUID REFERENCES public.shopping_lists(id) ON DELETE CASCADE;

-- Backfill: one manual list per user that already has shopping rows, attach items
INSERT INTO public.shopping_lists (user_id, name, kind)
SELECT DISTINCT sl.user_id, 'Shopping', 'manual'
FROM public.shopping_list sl
WHERE NOT EXISTS (
  SELECT 1
  FROM public.shopping_lists lst
  WHERE lst.user_id = sl.user_id AND lst.kind = 'manual'
);

UPDATE public.shopping_list sl
SET list_id = lst.id
FROM public.shopping_lists lst
WHERE lst.user_id = sl.user_id
  AND lst.kind = 'manual'
  AND sl.list_id IS NULL;

ALTER TABLE public.shopping_list
  ALTER COLUMN list_id SET NOT NULL;

CREATE INDEX IF NOT EXISTS idx_shopping_list_list_id ON public.shopping_list (list_id);
