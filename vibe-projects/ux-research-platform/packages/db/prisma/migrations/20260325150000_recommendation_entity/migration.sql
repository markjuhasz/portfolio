-- CreateTable
CREATE TABLE "Recommendation" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "projectId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "status" TEXT NOT NULL,
    "priority" TEXT,
    "effort" TEXT,
    "sourceObservationIds" JSONB NOT NULL DEFAULT '[]',
    "sourceSynthesisJobId" TEXT,

    CONSTRAINT "Recommendation_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "Recommendation" ADD CONSTRAINT "Recommendation_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Move existing roadmap rows (historically UX recommendations) into Recommendation
INSERT INTO "Recommendation" (
    "id",
    "createdAt",
    "updatedAt",
    "projectId",
    "title",
    "description",
    "status",
    "priority",
    "effort",
    "sourceObservationIds",
    "sourceSynthesisJobId"
)
SELECT
    "id",
    "createdAt",
    "updatedAt",
    "projectId",
    "title",
    "description",
    "status",
    "priority",
    "effort",
    '[]'::jsonb,
    NULL
FROM "RoadmapItem";

-- Project map / theme links: entity type rename
UPDATE "EvidenceLink"
SET "toEntityType" = 'recommendation'
WHERE "toEntityType" = 'roadmap-item';

DELETE FROM "RoadmapItem";
