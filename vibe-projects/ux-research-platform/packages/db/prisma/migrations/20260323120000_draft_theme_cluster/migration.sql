-- CreateTable
CREATE TABLE "DraftTheme" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "projectId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "obsIds" TEXT[],
    "confidence" DOUBLE PRECISION,
    "sourceSynthesisJobId" TEXT,
    "workflowNodeId" TEXT,
    "outputNodeId" TEXT,

    CONSTRAINT "DraftTheme_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DraftTheme_projectId_idx" ON "DraftTheme"("projectId");

-- CreateIndex
CREATE INDEX "DraftTheme_sourceSynthesisJobId_idx" ON "DraftTheme"("sourceSynthesisJobId");

-- AddForeignKey
ALTER TABLE "DraftTheme" ADD CONSTRAINT "DraftTheme_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DraftTheme" ADD CONSTRAINT "DraftTheme_sourceSynthesisJobId_fkey" FOREIGN KEY ("sourceSynthesisJobId") REFERENCES "SynthesisJob"("id") ON DELETE SET NULL ON UPDATE CASCADE;
