-- Optional participant profile fields + link to synthetic Persona archetype.
ALTER TABLE "Participant" ADD COLUMN "roleTitle" TEXT;
ALTER TABLE "Participant" ADD COLUMN "department" TEXT;
ALTER TABLE "Participant" ADD COLUMN "location" TEXT;
ALTER TABLE "Participant" ADD COLUMN "productExperience" TEXT;
ALTER TABLE "Participant" ADD COLUMN "usageContext" TEXT;
ALTER TABLE "Participant" ADD COLUMN "internalNotes" TEXT;
ALTER TABLE "Participant" ADD COLUMN "personaId" TEXT;

CREATE INDEX "Participant_personaId_idx" ON "Participant"("personaId");

ALTER TABLE "Participant"
  ADD CONSTRAINT "Participant_personaId_fkey"
  FOREIGN KEY ("personaId") REFERENCES "Persona"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
