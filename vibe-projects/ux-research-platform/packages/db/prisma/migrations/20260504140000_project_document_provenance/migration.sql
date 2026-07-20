-- AlterTable: project document provenance (origin, creator, optional user link)
ALTER TABLE "ProjectDocument" ADD COLUMN     "origin" TEXT NOT NULL DEFAULT 'manual';
ALTER TABLE "ProjectDocument" ADD COLUMN     "creatorLabel" TEXT;
ALTER TABLE "ProjectDocument" ADD COLUMN     "createdByUserId" TEXT;

-- AddForeignKey
ALTER TABLE "ProjectDocument" ADD CONSTRAINT "ProjectDocument_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateIndex
CREATE INDEX "ProjectDocument_origin_idx" ON "ProjectDocument"("origin");

-- CreateIndex
CREATE INDEX "ProjectDocument_projectId_createdAt_idx" ON "ProjectDocument"("projectId", "createdAt" DESC);
