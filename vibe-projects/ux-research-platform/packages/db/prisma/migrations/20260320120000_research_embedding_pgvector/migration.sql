-- Enable pgvector (requires extension on the Postgres instance)
CREATE EXTENSION IF NOT EXISTS vector;

-- CreateTable
CREATE TABLE "ResearchEmbedding" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "projectId" TEXT NOT NULL,
    "sourceType" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "textHash" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "interviewId" TEXT,
    "transcriptId" TEXT,
    "embedding" vector(768) NOT NULL,

    CONSTRAINT "ResearchEmbedding_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ResearchEmbedding_sourceType_sourceId_key" ON "ResearchEmbedding"("sourceType", "sourceId");

-- CreateIndex
CREATE INDEX "ResearchEmbedding_projectId_idx" ON "ResearchEmbedding"("projectId");

-- AddForeignKey
ALTER TABLE "ResearchEmbedding" ADD CONSTRAINT "ResearchEmbedding_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Approximate nearest neighbor index (pgvector)
CREATE INDEX "ResearchEmbedding_embedding_hnsw_idx" ON "ResearchEmbedding" USING hnsw ("embedding" vector_cosine_ops);
