-- AlterTable
ALTER TABLE "Code" ADD COLUMN     "deprecatedAt" TIMESTAMP(3),
ADD COLUMN     "supersededByCodeId" TEXT;

-- AddForeignKey
ALTER TABLE "Code" ADD CONSTRAINT "Code_supersededByCodeId_fkey" FOREIGN KEY ("supersededByCodeId") REFERENCES "Code"("id") ON DELETE SET NULL ON UPDATE CASCADE;
