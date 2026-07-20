import { prisma } from "@web/lib/prisma";
import { deleteEmbeddingsByTranscriptId } from "@db/rag";

/** Deletes all transcripts (and segments) for an interview and related transcript embeddings. */
export async function removeTranscriptsForInterview(interviewId: string): Promise<void> {
  const existing = await prisma.transcript.findMany({
    where: { interviewId },
    select: { id: true }
  });
  for (const t of existing) {
    await deleteEmbeddingsByTranscriptId(prisma, t.id);
  }
  await prisma.transcriptSegment.deleteMany({
    where: { transcript: { interviewId } }
  });
  await prisma.transcript.deleteMany({
    where: { interviewId }
  });
}
