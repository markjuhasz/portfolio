-- Optional draftKey column (idempotent).
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = current_schema()
      AND table_name = 'DraftTheme'
      AND column_name = 'draftKey'
  ) THEN
    ALTER TABLE "DraftTheme" ADD COLUMN "draftKey" TEXT;
  END IF;
END $$;
