-- CreateTable
CREATE TABLE "ProjectReadmeSuggestion" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "projectReadmeId" TEXT NOT NULL,
    "suggestedTitle" TEXT,
    "suggestedContentMarkdown" TEXT NOT NULL,
    "changeSummary" TEXT,
    "status" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "fromEntityType" TEXT,
    "fromEntityId" TEXT,

    CONSTRAINT "ProjectReadmeSuggestion_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "ProjectReadmeSuggestion" ADD CONSTRAINT "ProjectReadmeSuggestion_projectReadmeId_fkey" FOREIGN KEY ("projectReadmeId") REFERENCES "ProjectReadme"("id") ON DELETE CASCADE ON UPDATE CASCADE;
