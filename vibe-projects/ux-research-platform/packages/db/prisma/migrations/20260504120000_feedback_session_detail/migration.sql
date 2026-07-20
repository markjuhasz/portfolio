-- AlterTable: allow chunks to belong to a feedback session instead of an interview
ALTER TABLE "AnalysisChunk" ALTER COLUMN "interviewId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "FeedbackItem" ADD COLUMN "summaryText" TEXT;

-- AlterTable
ALTER TABLE "Highlight" ADD COLUMN "feedbackItemId" TEXT;

-- AlterTable
ALTER TABLE "AnalysisChunk" ADD COLUMN "feedbackItemId" TEXT;

-- AddForeignKey
ALTER TABLE "Highlight" ADD CONSTRAINT "Highlight_feedbackItemId_fkey" FOREIGN KEY ("feedbackItemId") REFERENCES "FeedbackItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnalysisChunk" ADD CONSTRAINT "AnalysisChunk_feedbackItemId_fkey" FOREIGN KEY ("feedbackItemId") REFERENCES "FeedbackItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateIndex
CREATE INDEX "AnalysisChunk_projectId_feedbackItemId_idx" ON "AnalysisChunk"("projectId", "feedbackItemId");
