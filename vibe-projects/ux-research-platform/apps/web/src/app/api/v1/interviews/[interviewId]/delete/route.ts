import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";
import { deleteEmbeddingsByInterview } from "@db/rag";

type RouteParams = {
  params: Promise<{ interviewId: string }>;
};

export async function POST(_request: Request, { params }: RouteParams) {
  const { interviewId } = await params;

  if (!interviewId) {
    return NextResponse.json({ error: "interviewId is required" }, { status: 400 });
  }

  // Delete dependent records first to satisfy foreign key constraints.
  await deleteEmbeddingsByInterview(prisma, interviewId);

  await prisma.interviewParticipant.deleteMany({
    where: { interviewId }
  });

  await prisma.transcriptSegment.deleteMany({
    where: {
      transcript: {
        interviewId
      }
    }
  });

  await prisma.highlight.deleteMany({
    where: { interviewId }
  });

  await prisma.transcript.deleteMany({
    where: { interviewId }
  });

  await prisma.interview.delete({
    where: { id: interviewId }
  });

  return NextResponse.json({ ok: true });
}

