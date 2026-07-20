import { NextResponse } from "next/server";
import {
  getInterviewDraftLabel,
  participantNamesFromInterviewParticipants
} from "@web/lib/interview-draft-label";
import { prisma } from "@web/lib/prisma";

type RouteParams = {
  params: Promise<{ interviewId: string }>;
};

/**
 * Minimal interview record for clients (e.g. breadcrumbs) without loading the full page.
 */
export async function GET(_request: Request, { params }: RouteParams) {
  const { interviewId } = await params;
  if (!interviewId) {
    return NextResponse.json({ error: "interviewId required" }, { status: 400 });
  }

  const row = await prisma.interview.findUnique({
    where: { id: interviewId },
    select: {
      id: true,
      projectId: true,
      title: true,
      status: true,
      createdAt: true,
      scheduledAt: true,
      endedAt: true,
      participants: {
        include: {
          participant: { select: { displayName: true, email: true } }
        }
      }
    }
  });

  if (!row) {
    return NextResponse.json({ error: "Interview not found" }, { status: 404 });
  }

  const names = participantNamesFromInterviewParticipants(row.participants ?? []);
  const context =
    row.status === "completed" || row.status === "canceled" ? "past" : "default";
  const displayLabel = getInterviewDraftLabel(
    {
      title: row.title,
      createdAt: row.createdAt,
      scheduledAt: row.scheduledAt,
      endedAt: row.endedAt
    },
    names,
    context
  );

  return NextResponse.json({
    id: row.id,
    projectId: row.projectId,
    title: row.title,
    displayLabel
  });
}
