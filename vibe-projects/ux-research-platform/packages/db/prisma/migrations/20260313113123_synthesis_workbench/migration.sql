-- AlterTable
ALTER TABLE "EvidenceLink" ADD COLUMN     "evidenceStrength" TEXT,
ADD COLUMN     "sourceMethod" TEXT;

-- CreateTable
CREATE TABLE "SynthesisRoleProfile" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "name" TEXT NOT NULL,
    "prompt" TEXT NOT NULL,

    CONSTRAINT "SynthesisRoleProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SynthesisJob" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "projectId" TEXT NOT NULL,
    "roleProfileId" TEXT,
    "inputs" JSONB[],
    "model" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "task" TEXT NOT NULL,
    "rawOutput" TEXT,
    "outputType" TEXT NOT NULL,
    "outputData" JSONB,
    "status" TEXT NOT NULL,

    CONSTRAINT "SynthesisJob_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SynthesisRoleProfile_name_key" ON "SynthesisRoleProfile"("name");

-- AddForeignKey
ALTER TABLE "SynthesisJob" ADD CONSTRAINT "SynthesisJob_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SynthesisJob" ADD CONSTRAINT "SynthesisJob_roleProfileId_fkey" FOREIGN KEY ("roleProfileId") REFERENCES "SynthesisRoleProfile"("id") ON DELETE SET NULL ON UPDATE CASCADE;
