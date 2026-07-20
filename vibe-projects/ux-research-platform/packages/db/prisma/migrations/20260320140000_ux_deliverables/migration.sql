-- AlterTable
ALTER TABLE "RoadmapItem" ADD COLUMN     "priority" TEXT,
ADD COLUMN     "effort" TEXT;

-- CreateTable
CREATE TABLE "ResearchPlan" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "projectId" TEXT NOT NULL,
    "primaryQuestions" JSONB NOT NULL DEFAULT '[]',
    "methodsNote" TEXT,
    "participantNote" TEXT,
    "accessibilityNote" TEXT,
    "usabilityObjectives" JSONB NOT NULL DEFAULT '[]',
    "sourceSynthesisJobId" TEXT,

    CONSTRAINT "ResearchPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Persona" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "projectId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "demographics" TEXT,
    "behaviors" TEXT,
    "goals" JSONB NOT NULL DEFAULT '[]',
    "painPoints" JSONB NOT NULL DEFAULT '[]',
    "quoteHints" JSONB NOT NULL DEFAULT '[]',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "sourceSynthesisJobId" TEXT,

    CONSTRAINT "Persona_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JourneyStep" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "projectId" TEXT NOT NULL,
    "stage" TEXT NOT NULL,
    "userGoal" TEXT,
    "touchpoints" TEXT,
    "painPoints" TEXT,
    "opportunities" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "sourceSynthesisJobId" TEXT,

    CONSTRAINT "JourneyStep_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UsabilityTask" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "projectId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "scenario" TEXT,
    "successCriteria" TEXT,
    "metricsNote" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "sourceSynthesisJobId" TEXT,

    CONSTRAINT "UsabilityTask_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "ResearchPlan" ADD CONSTRAINT "ResearchPlan_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Persona" ADD CONSTRAINT "Persona_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JourneyStep" ADD CONSTRAINT "JourneyStep_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UsabilityTask" ADD CONSTRAINT "UsabilityTask_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
