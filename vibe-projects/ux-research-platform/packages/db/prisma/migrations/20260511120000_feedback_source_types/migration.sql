-- CreateTable
CREATE TABLE "FeedbackSourceType" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "projectId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "archivedAt" TIMESTAMP(3),

    CONSTRAINT "FeedbackSourceType_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FeedbackSourceType_projectId_archivedAt_idx" ON "FeedbackSourceType"("projectId", "archivedAt");

-- AddForeignKey
ALTER TABLE "FeedbackSourceType" ADD CONSTRAINT "FeedbackSourceType_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AlterTable
ALTER TABLE "FeedbackItem" ADD COLUMN "feedbackSourceTypeId" TEXT;

-- AddForeignKey
ALTER TABLE "FeedbackItem" ADD CONSTRAINT "FeedbackItem_feedbackSourceTypeId_fkey" FOREIGN KEY ("feedbackSourceTypeId") REFERENCES "FeedbackSourceType"("id") ON DELETE SET NULL ON UPDATE CASCADE;
