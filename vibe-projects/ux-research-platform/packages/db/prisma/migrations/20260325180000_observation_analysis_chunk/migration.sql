-- CreateTable
CREATE TABLE "ObservationAnalysisChunk" (
    "observationId" TEXT NOT NULL,
    "chunkId" TEXT NOT NULL,

    CONSTRAINT "ObservationAnalysisChunk_pkey" PRIMARY KEY ("observationId","chunkId")
);

-- CreateIndex
CREATE INDEX "ObservationAnalysisChunk_chunkId_idx" ON "ObservationAnalysisChunk"("chunkId");

-- AddForeignKey
ALTER TABLE "ObservationAnalysisChunk" ADD CONSTRAINT "ObservationAnalysisChunk_observationId_fkey" FOREIGN KEY ("observationId") REFERENCES "Observation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ObservationAnalysisChunk" ADD CONSTRAINT "ObservationAnalysisChunk_chunkId_fkey" FOREIGN KEY ("chunkId") REFERENCES "AnalysisChunk"("id") ON DELETE CASCADE ON UPDATE CASCADE;
