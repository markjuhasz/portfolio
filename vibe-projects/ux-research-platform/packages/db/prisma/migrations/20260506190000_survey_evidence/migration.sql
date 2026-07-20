-- CreateTable
CREATE TABLE "SurveyEvidence" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "projectId" TEXT NOT NULL,
    "surveyInstanceId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "questionKey" TEXT NOT NULL,
    "answerText" TEXT NOT NULL,
    "bucketCount" INTEGER,
    "totalCount" INTEGER,
    "pct" DOUBLE PRECISION,
    "responseRowIndex" INTEGER,
    "title" TEXT,
    "note" TEXT,
    "sourceKey" TEXT NOT NULL,

    CONSTRAINT "SurveyEvidence_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SurveyEvidence_sourceKey_key" ON "SurveyEvidence"("sourceKey");

-- CreateIndex
CREATE INDEX "SurveyEvidence_projectId_surveyInstanceId_idx" ON "SurveyEvidence"("projectId", "surveyInstanceId");

-- AddForeignKey
ALTER TABLE "SurveyEvidence" ADD CONSTRAINT "SurveyEvidence_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SurveyEvidence" ADD CONSTRAINT "SurveyEvidence_surveyInstanceId_fkey" FOREIGN KEY ("surveyInstanceId") REFERENCES "SurveyInstance"("id") ON DELETE CASCADE ON UPDATE CASCADE;
