-- Denormalized speaker line(s) for analysis chunks aligned to transcript segments.
ALTER TABLE "AnalysisChunk" ADD COLUMN "speakerSummary" TEXT;

-- Enforce FK for transcriptSegmentId (column existed without constraint).
UPDATE "AnalysisChunk" c
SET "transcriptSegmentId" = NULL
WHERE c."transcriptSegmentId" IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM "TranscriptSegment" s WHERE s."id" = c."transcriptSegmentId"
  );

ALTER TABLE "AnalysisChunk"
  ADD CONSTRAINT "AnalysisChunk_transcriptSegmentId_fkey"
  FOREIGN KEY ("transcriptSegmentId") REFERENCES "TranscriptSegment"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
