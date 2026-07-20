import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";
import { deleteEmbeddingsByProjectId } from "@db/rag";

type RouteParams = {
  params: Promise<{ projectId: string }>;
};

export async function POST(_request: Request, { params }: RouteParams) {
  const { projectId } = await params;

  if (!projectId) {
    return NextResponse.json({ error: "projectId is required" }, { status: 400 });
  }

  // Delete dependent records first: transcript segments, highlights, transcripts.
  await deleteEmbeddingsByProjectId(prisma, projectId);

  await prisma.interviewParticipant.deleteMany({
    where: {
      interview: {
        projectId
      }
    }
  });

  await prisma.transcriptSegment.deleteMany({
    where: {
      transcript: {
        interview: {
          projectId
        }
      }
    }
  });

  await prisma.highlight.deleteMany({
    where: {
      interview: {
        projectId
      }
    }
  });

  await prisma.transcript.deleteMany({
    where: {
      interview: {
        projectId
      }
    }
  });

  await prisma.interview.deleteMany({
    where: { projectId }
  });

  return NextResponse.json({ ok: true });
}

