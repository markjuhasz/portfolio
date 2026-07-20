-- CreateTable
CREATE TABLE "CodebookExampleChunkCode" (
    "exampleChunkId" TEXT NOT NULL,
    "codeId" TEXT NOT NULL,
    "confidence" DOUBLE PRECISION,

    CONSTRAINT "CodebookExampleChunkCode_pkey" PRIMARY KEY ("exampleChunkId","codeId")
);

-- CreateIndex
CREATE INDEX "CodebookExampleChunkCode_codeId_idx" ON "CodebookExampleChunkCode"("codeId");

-- AddForeignKey
ALTER TABLE "CodebookExampleChunkCode" ADD CONSTRAINT "CodebookExampleChunkCode_exampleChunkId_fkey" FOREIGN KEY ("exampleChunkId") REFERENCES "CodebookExampleChunk"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CodebookExampleChunkCode" ADD CONSTRAINT "CodebookExampleChunkCode_codeId_fkey" FOREIGN KEY ("codeId") REFERENCES "Code"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Migrate existing single-code links
INSERT INTO "CodebookExampleChunkCode" ("exampleChunkId", "codeId", "confidence")
SELECT "id", "codeId", NULL
FROM "CodebookExampleChunk"
WHERE "codeId" IS NOT NULL;

-- DropForeignKey
ALTER TABLE "CodebookExampleChunk" DROP CONSTRAINT "CodebookExampleChunk_codeId_fkey";

-- AlterTable
ALTER TABLE "CodebookExampleChunk" DROP COLUMN "codeId";
