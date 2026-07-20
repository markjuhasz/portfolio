-- Phase 1/2/3 foundation: quotation provenance, code graph, co-occurrence, suggestions.

ALTER TABLE "AnalysisChunk"
  ADD COLUMN "stableQuoteId" TEXT,
  ADD COLUMN "pipelineType" TEXT,
  ADD COLUMN "sourceRecordId" TEXT,
  ADD COLUMN "method" TEXT,
  ADD COLUMN "capturedAt" TIMESTAMP(3),
  ADD COLUMN "participantId" TEXT;

ALTER TABLE "AnalysisChunk"
  ADD CONSTRAINT "AnalysisChunk_participantId_fkey"
  FOREIGN KEY ("participantId") REFERENCES "Participant"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

-- Deterministic backfill per project ordered by creation/id.
WITH ranked AS (
  SELECT
    "id",
    "projectId",
    ROW_NUMBER() OVER (PARTITION BY "projectId" ORDER BY "createdAt" ASC, "id" ASC) AS rn
  FROM "AnalysisChunk"
)
UPDATE "AnalysisChunk" c
SET "stableQuoteId" = CONCAT('Q-', LEFT(c."projectId", 8), '-', LPAD(r.rn::TEXT, 6, '0'))
FROM ranked r
WHERE c."id" = r."id"
  AND c."stableQuoteId" IS NULL;

CREATE INDEX "AnalysisChunk_projectId_stableQuoteId_idx" ON "AnalysisChunk"("projectId", "stableQuoteId");
CREATE INDEX "AnalysisChunk_projectId_pipelineType_idx" ON "AnalysisChunk"("projectId", "pipelineType");
CREATE UNIQUE INDEX "AnalysisChunk_projectId_stableQuoteId_key" ON "AnalysisChunk"("projectId", "stableQuoteId");

CREATE TABLE "CodeGroup" (
  "id" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "projectId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "color" TEXT,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "CodeGroup_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CodeGroupMembership" (
  "projectId" TEXT NOT NULL,
  "codeId" TEXT NOT NULL,
  "groupId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CodeGroupMembership_pkey" PRIMARY KEY ("codeId", "groupId")
);

CREATE TABLE "CodeGroupEdge" (
  "id" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "projectId" TEXT NOT NULL,
  "parentGroupId" TEXT NOT NULL,
  "childGroupId" TEXT NOT NULL,
  CONSTRAINT "CodeGroupEdge_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CodeCooccurrenceStat" (
  "projectId" TEXT NOT NULL,
  "codeAId" TEXT NOT NULL,
  "codeBId" TEXT NOT NULL,
  "chunkCount" INTEGER NOT NULL,
  "normalizedScore" DOUBLE PRECISION,
  "byPipeline" JSONB,
  "byMethod" JSONB,
  "byParticipant" JSONB,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CodeCooccurrenceStat_pkey" PRIMARY KEY ("projectId", "codeAId", "codeBId")
);

CREATE TABLE "CodeSuggestion" (
  "id" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "projectId" TEXT NOT NULL,
  "chunkId" TEXT NOT NULL,
  "codeId" TEXT NOT NULL,
  "confidence" DOUBLE PRECISION,
  "rationale" TEXT,
  "model" TEXT,
  "modelVersion" TEXT,
  "status" TEXT NOT NULL,
  "source" TEXT NOT NULL,
  CONSTRAINT "CodeSuggestion_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "CodeGroup_projectId_idx" ON "CodeGroup"("projectId");
CREATE UNIQUE INDEX "CodeGroup_projectId_name_key" ON "CodeGroup"("projectId", "name");
CREATE INDEX "CodeGroupMembership_projectId_groupId_idx" ON "CodeGroupMembership"("projectId", "groupId");
CREATE UNIQUE INDEX "CodeGroupEdge_parentGroupId_childGroupId_key" ON "CodeGroupEdge"("parentGroupId", "childGroupId");
CREATE INDEX "CodeGroupEdge_projectId_parentGroupId_idx" ON "CodeGroupEdge"("projectId", "parentGroupId");
CREATE INDEX "CodeGroupEdge_projectId_childGroupId_idx" ON "CodeGroupEdge"("projectId", "childGroupId");
CREATE INDEX "CodeCooccurrenceStat_projectId_chunkCount_idx" ON "CodeCooccurrenceStat"("projectId", "chunkCount");
CREATE INDEX "CodeSuggestion_projectId_chunkId_status_idx" ON "CodeSuggestion"("projectId", "chunkId", "status");
CREATE INDEX "CodeSuggestion_projectId_codeId_status_idx" ON "CodeSuggestion"("projectId", "codeId", "status");

ALTER TABLE "CodeGroup"
  ADD CONSTRAINT "CodeGroup_projectId_fkey"
  FOREIGN KEY ("projectId") REFERENCES "Project"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CodeGroupMembership"
  ADD CONSTRAINT "CodeGroupMembership_projectId_fkey"
  FOREIGN KEY ("projectId") REFERENCES "Project"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CodeGroupMembership"
  ADD CONSTRAINT "CodeGroupMembership_codeId_fkey"
  FOREIGN KEY ("codeId") REFERENCES "Code"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CodeGroupMembership"
  ADD CONSTRAINT "CodeGroupMembership_groupId_fkey"
  FOREIGN KEY ("groupId") REFERENCES "CodeGroup"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CodeGroupEdge"
  ADD CONSTRAINT "CodeGroupEdge_projectId_fkey"
  FOREIGN KEY ("projectId") REFERENCES "Project"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CodeGroupEdge"
  ADD CONSTRAINT "CodeGroupEdge_parentGroupId_fkey"
  FOREIGN KEY ("parentGroupId") REFERENCES "CodeGroup"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CodeGroupEdge"
  ADD CONSTRAINT "CodeGroupEdge_childGroupId_fkey"
  FOREIGN KEY ("childGroupId") REFERENCES "CodeGroup"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CodeCooccurrenceStat"
  ADD CONSTRAINT "CodeCooccurrenceStat_projectId_fkey"
  FOREIGN KEY ("projectId") REFERENCES "Project"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CodeCooccurrenceStat"
  ADD CONSTRAINT "CodeCooccurrenceStat_codeAId_fkey"
  FOREIGN KEY ("codeAId") REFERENCES "Code"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CodeCooccurrenceStat"
  ADD CONSTRAINT "CodeCooccurrenceStat_codeBId_fkey"
  FOREIGN KEY ("codeBId") REFERENCES "Code"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CodeSuggestion"
  ADD CONSTRAINT "CodeSuggestion_projectId_fkey"
  FOREIGN KEY ("projectId") REFERENCES "Project"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CodeSuggestion"
  ADD CONSTRAINT "CodeSuggestion_chunkId_fkey"
  FOREIGN KEY ("chunkId") REFERENCES "AnalysisChunk"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CodeSuggestion"
  ADD CONSTRAINT "CodeSuggestion_codeId_fkey"
  FOREIGN KEY ("codeId") REFERENCES "Code"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
