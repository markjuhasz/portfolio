-- CreateTable
CREATE TABLE "SurveyTemplate" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "projectId" TEXT,
    "name" TEXT NOT NULL,
    "questions" JSONB NOT NULL,

    CONSTRAINT "SurveyTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SurveyInstance" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "projectId" TEXT NOT NULL,
    "templateId" TEXT,
    "name" TEXT NOT NULL,
    "sourceFileName" TEXT,
    "csvData" TEXT,
    "responses" JSONB[] NOT NULL DEFAULT ARRAY[]::JSONB[],

    CONSTRAINT "SurveyInstance_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SurveyTemplate_projectId_idx" ON "SurveyTemplate"("projectId");

-- CreateIndex
CREATE INDEX "SurveyInstance_projectId_idx" ON "SurveyInstance"("projectId");

-- CreateIndex
CREATE INDEX "SurveyInstance_templateId_idx" ON "SurveyInstance"("templateId");

-- AddForeignKey
ALTER TABLE "SurveyTemplate" ADD CONSTRAINT "SurveyTemplate_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SurveyInstance" ADD CONSTRAINT "SurveyInstance_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SurveyInstance" ADD CONSTRAINT "SurveyInstance_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "SurveyTemplate"("id") ON DELETE SET NULL ON UPDATE CASCADE;
