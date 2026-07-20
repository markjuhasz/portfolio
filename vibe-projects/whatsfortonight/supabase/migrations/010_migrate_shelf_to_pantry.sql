-- One-time copy of legacy shelf_items into pantry_items (idempotent per shelf row)
-- Maps: fridge -> fridge; essential, spice, other -> pantry
-- Skips quietly if shelf_items does not exist (fresh DBs).

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'shelf_items'
  ) THEN
    INSERT INTO public.pantry_items (
      user_id,
      ingredient_id,
      custom_label,
      location,
      quantity,
      unit,
      best_before,
      notes,
      legacy_shelf_item_id,
      created_at,
      updated_at
    )
    SELECT
      si.user_id,
      NULL::uuid,
      si.item_name,
      CASE si.category
        WHEN 'fridge' THEN 'fridge'::public.pantry_location
        ELSE 'pantry'::public.pantry_location
      END,
      COALESCE(si.quantity, 1),
      COALESCE(si.unit, ''),
      (si.expires_at AT TIME ZONE 'UTC')::date,
      NULL,
      si.id,
      COALESCE(si.added_at, NOW()),
      NOW()
    FROM public.shelf_items si
    ON CONFLICT (legacy_shelf_item_id) DO NOTHING;
  END IF;
END $$;
