-- AlterTable
ALTER TABLE "SynthesisJob" ADD COLUMN     "workflow" JSONB,
ADD COLUMN     "templateId" TEXT;

-- CreateTable
CREATE TABLE "IaTree" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "projectId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "sourceSynthesisJobId" TEXT,

    CONSTRAINT "IaTree_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IaTreeNode" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "treeId" TEXT NOT NULL,
    "parentId" TEXT,
    "label" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "meta" JSONB,

    CONSTRAINT "IaTreeNode_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "IaTree_projectId_idx" ON "IaTree"("projectId");

-- CreateIndex
CREATE INDEX "IaTreeNode_treeId_idx" ON "IaTreeNode"("treeId");

-- AddForeignKey
ALTER TABLE "IaTree" ADD CONSTRAINT "IaTree_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IaTreeNode" ADD CONSTRAINT "IaTreeNode_treeId_fkey" FOREIGN KEY ("treeId") REFERENCES "IaTree"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IaTreeNode" ADD CONSTRAINT "IaTreeNode_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "IaTreeNode"("id") ON DELETE CASCADE ON UPDATE CASCADE;
