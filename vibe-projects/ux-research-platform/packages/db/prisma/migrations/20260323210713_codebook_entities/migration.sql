-- AlterTable
ALTER TABLE "Code" ADD COLUMN     "codebookId" TEXT;

-- CreateTable
CREATE TABLE "Codebook" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "projectId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,

    CONSTRAINT "Codebook_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CodebookExampleChunk" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "projectId" TEXT NOT NULL,
    "codebookId" TEXT NOT NULL,
    "codeId" TEXT,
    "text" TEXT NOT NULL,
    "notes" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "CodebookExampleChunk_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Codebook_projectId_idx" ON "Codebook"("projectId");

-- CreateIndex
CREATE UNIQUE INDEX "Codebook_projectId_name_key" ON "Codebook"("projectId", "name");

-- CreateIndex
CREATE INDEX "CodebookExampleChunk_projectId_idx" ON "CodebookExampleChunk"("projectId");

-- CreateIndex
CREATE INDEX "CodebookExampleChunk_codebookId_sortOrder_idx" ON "CodebookExampleChunk"("codebookId", "sortOrder");

-- AddForeignKey
ALTER TABLE "Code" ADD CONSTRAINT "Code_codebookId_fkey" FOREIGN KEY ("codebookId") REFERENCES "Codebook"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Codebook" ADD CONSTRAINT "Codebook_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CodebookExampleChunk" ADD CONSTRAINT "CodebookExampleChunk_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CodebookExampleChunk" ADD CONSTRAINT "CodebookExampleChunk_codebookId_fkey" FOREIGN KEY ("codebookId") REFERENCES "Codebook"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CodebookExampleChunk" ADD CONSTRAINT "CodebookExampleChunk_codeId_fkey" FOREIGN KEY ("codeId") REFERENCES "Code"("id") ON DELETE SET NULL ON UPDATE CASCADE;
