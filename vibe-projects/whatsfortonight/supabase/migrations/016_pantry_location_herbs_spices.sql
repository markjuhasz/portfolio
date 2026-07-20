-- Add Herbs & spices storage slot for pantry items
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_enum e
    JOIN pg_type t ON e.enumtypid = t.oid
    WHERE t.typname = 'pantry_location'
      AND e.enumlabel = 'herbs_spices'
  ) THEN
    ALTER TYPE public.pantry_location ADD VALUE 'herbs_spices';
  END IF;
END
$$;
