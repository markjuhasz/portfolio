"use server";

import { prisma } from "@web/lib/prisma";
import { redirect } from "next/navigation";
import { seedInterviewTitleAfterCreate } from "@web/lib/interview-seed-default-title";

export async function createInterview(formData: FormData) {
  const pid = formData.get("projectId") as string;
  const sid = formData.get("spaceId") as string;
  const participantIds = formData.getAll("participantIds").filter(Boolean) as string[];
  const status = (formData.get("status") as string) || "scheduled";
  const scheduledAtRaw = formData.get("scheduledAt") as string | null;
  if (!pid || !sid) return;

  const interview = await prisma.interview.create({
    data: {
      projectId: pid,
      status,
      scheduledAt: scheduledAtRaw ? new Date(scheduledAtRaw) : null
    }
  });

  if (participantIds.length > 0) {
    await prisma.interviewParticipant.createMany({
      data: participantIds.map(participantId => ({
        interviewId: interview.id,
        participantId
      }))
    });
  }

  await seedInterviewTitleAfterCreate(interview.id);

  redirect(`/spaces/${sid}/projects/${pid}/interviews/${interview.id}`);
}
