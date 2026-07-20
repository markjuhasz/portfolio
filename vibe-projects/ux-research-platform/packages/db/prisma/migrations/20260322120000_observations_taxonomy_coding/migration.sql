-- Drop insights (plan: no data migration)
DROP TABLE IF EXISTS "Insight";

-- Remove highlight-level tags
DROP TABLE IF EXISTS "HighlightTag";
DROP TABLE IF EXISTS "Tag";

-- Legacy "Theme" rows become atomic observations
ALTER TABLE "Theme" RENAME TO "Observation";
ALTER TABLE "Observation" RENAME CONSTRAINT "Theme_pkey" TO "Observation_pkey";
ALTER TABLE "Observation" RENAME CONSTRAINT "Theme_projectId_fkey" TO "Observation_projectId_fkey";
ALTER TABLE "Observation" ADD COLUMN IF NOT EXISTS "confidence" DOUBLE PRECISION;

-- New taxonomy catalog (same logical name, new table)
CREATE TABLE "Theme" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "projectId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "observationCount" INTEGER NOT NULL DEFAULT 0,
    "confidence" DOUBLE PRECISION,
    CONSTRAINT "Theme_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "Theme_projectId_idx" ON "Theme"("projectId");

ALTER TABLE "Theme" ADD CONSTRAINT "Theme_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "ObservationTheme" (
    "observationId" TEXT NOT NULL,
    "themeId" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "ObservationTheme_pkey" PRIMARY KEY ("observationId","themeId")
);

ALTER TABLE "ObservationTheme" ADD CONSTRAINT "ObservationTheme_observationId_fkey" FOREIGN KEY ("observationId") REFERENCES "Observation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ObservationTheme" ADD CONSTRAINT "ObservationTheme_themeId_fkey" FOREIGN KEY ("themeId") REFERENCES "Theme"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "ObservationHighlight" (
    "observationId" TEXT NOT NULL,
    "highlightId" TEXT NOT NULL,
    CONSTRAINT "ObservationHighlight_pkey" PRIMARY KEY ("observationId","highlightId")
);

ALTER TABLE "ObservationHighlight" ADD CONSTRAINT "ObservationHighlight_observationId_fkey" FOREIGN KEY ("observationId") REFERENCES "Observation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ObservationHighlight" ADD CONSTRAINT "ObservationHighlight_highlightId_fkey" FOREIGN KEY ("highlightId") REFERENCES "Highlight"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- LLMCode-style coding tables
CREATE TABLE "AnalysisChunk" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "projectId" TEXT NOT NULL,
    "interviewId" TEXT NOT NULL,
    "transcriptSegmentId" TEXT,
    "text" TEXT NOT NULL,
    "startCharIndex" INTEGER,
    "endCharIndex" INTEGER,
    "sequenceIndex" INTEGER,
    "sourceSynthesisJobId" TEXT,
    "workflowNodeId" TEXT,
    CONSTRAINT "AnalysisChunk_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AnalysisChunk_projectId_idx" ON "AnalysisChunk"("projectId");
CREATE INDEX "AnalysisChunk_interviewId_idx" ON "AnalysisChunk"("interviewId");

ALTER TABLE "AnalysisChunk" ADD CONSTRAINT "AnalysisChunk_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AnalysisChunk" ADD CONSTRAINT "AnalysisChunk_interviewId_fkey" FOREIGN KEY ("interviewId") REFERENCES "Interview"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "Code" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "projectId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "description" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "sourceSynthesisJobId" TEXT,
    CONSTRAINT "Code_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "Code_projectId_idx" ON "Code"("projectId");

ALTER TABLE "Code" ADD CONSTRAINT "Code_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "ChunkCodeAssignment" (
    "chunkId" TEXT NOT NULL,
    "codeId" TEXT NOT NULL,
    "confidence" DOUBLE PRECISION,
    "source" TEXT NOT NULL,
    CONSTRAINT "ChunkCodeAssignment_pkey" PRIMARY KEY ("chunkId","codeId")
);

ALTER TABLE "ChunkCodeAssignment" ADD CONSTRAINT "ChunkCodeAssignment_chunkId_fkey" FOREIGN KEY ("chunkId") REFERENCES "AnalysisChunk"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ChunkCodeAssignment" ADD CONSTRAINT "ChunkCodeAssignment_codeId_fkey" FOREIGN KEY ("codeId") REFERENCES "Code"("id") ON DELETE CASCADE ON UPDATE CASCADE;
