-- DropIndex
DROP INDEX "ResearchEmbedding_embedding_hnsw_idx";

-- AlterTable
ALTER TABLE "Persona" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "ProjectDocument" ALTER COLUMN "updatedAt" DROP DEFAULT;
