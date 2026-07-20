-- CreateTable
CREATE TABLE "ArtifactRetrievalChunk" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "projectId" TEXT NOT NULL,
    "sourceKind" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "chunkIndex" INTEGER NOT NULL DEFAULT 0,
    "synthesisJobId" TEXT,
    "workflowNodeId" TEXT,
    "title" TEXT,
    "content" TEXT NOT NULL,
    "embedding" vector(768) NOT NULL,

    CONSTRAINT "ArtifactRetrievalChunk_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ArtifactRetrievalChunk_sourceKind_sourceId_chunkIndex_key" ON "ArtifactRetrievalChunk"("sourceKind", "sourceId", "chunkIndex");

-- CreateIndex
CREATE INDEX "ArtifactRetrievalChunk_projectId_idx" ON "ArtifactRetrievalChunk"("projectId");

-- AddForeignKey
ALTER TABLE "ArtifactRetrievalChunk" ADD CONSTRAINT "ArtifactRetrievalChunk_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
