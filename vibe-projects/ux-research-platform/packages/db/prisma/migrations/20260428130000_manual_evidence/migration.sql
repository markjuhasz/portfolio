-- CreateTable
CREATE TABLE "ManualEvidence" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "projectId" TEXT NOT NULL,
    "title" TEXT,
    "bodyText" TEXT NOT NULL,

    CONSTRAINT "ManualEvidence_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ManualEvidence_projectId_updatedAt_idx" ON "ManualEvidence"("projectId", "updatedAt" DESC);

-- AddForeignKey
ALTER TABLE "ManualEvidence" ADD CONSTRAINT "ManualEvidence_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
