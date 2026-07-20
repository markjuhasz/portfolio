-- DropIndex
DROP INDEX IF EXISTS "ResearchEmbedding_embedding_hnsw_idx";

-- AlterTable
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'Persona'
  ) THEN
    ALTER TABLE "Persona" ALTER COLUMN "updatedAt" DROP DEFAULT;
  END IF;
END $$;
