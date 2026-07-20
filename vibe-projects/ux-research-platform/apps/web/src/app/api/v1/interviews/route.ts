import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";
import { seedInterviewTitleAfterCreate } from "@web/lib/interview-seed-default-title";
import { recordProjectActivity } from "@db/project-activity";
import { queueOpenVikingMemorySync } from "@web/lib/openviking-memory-queue";

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));

  const {
    projectId,
    participantIds,
    status,
    scheduledAt
  }: {
    projectId: string;
    participantIds?: string[];
    status?: string;
    scheduledAt?: string;
  } = body;

  if (!projectId) {
    return NextResponse.json({ error: "projectId is required" }, { status: 400 });
  }

  const interview = await prisma.interview.create({
    data: {
      projectId,
      status: status ?? "scheduled",
      scheduledAt: scheduledAt ? new Date(scheduledAt) : null
    }
  });

  const ids = Array.isArray(participantIds) ? participantIds.filter(Boolean) : [];
  if (ids.length > 0) {
    await prisma.interviewParticipant.createMany({
      data: ids.map(participantId => ({
        interviewId: interview.id,
        participantId
      }))
    });
  }

  await seedInterviewTitleAfterCreate(interview.id);

  const withTitle = await prisma.interview.findUnique({
    where: { id: interview.id }
  });

  try {
    await recordProjectActivity(prisma, {
      projectId,
      kind: "interview_created",
      entityType: "interview",
      entityId: interview.id,
      summary: `Interview created: ${withTitle?.title?.trim() || "untitled"}`
    });
  } catch (e) {
    console.warn("[project-activity] interview_created failed:", e);
  }
  void queueOpenVikingMemorySync(projectId).catch(err =>
    console.warn("[openviking-memory] queue failed:", err)
  );

  return NextResponse.json(withTitle ?? interview, { status: 201 });
}

