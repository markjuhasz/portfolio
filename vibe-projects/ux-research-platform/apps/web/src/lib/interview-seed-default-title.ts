import { prisma } from "@web/lib/prisma";
import {
  getInterviewDraftLabel,
  participantNamesFromInterviewParticipants
} from "@web/lib/interview-draft-label";

/** After create + participant links: store the same label as list/detail draft title. */
export async function seedInterviewTitleAfterCreate(
  interviewId: string
): Promise<void> {
  const interview = await prisma.interview.findUnique({
    where: { id: interviewId },
    select: {
      createdAt: true,
      scheduledAt: true,
      endedAt: true,
      status: true,
      participants: {
        select: {
          participant: { select: { displayName: true, email: true } }
        }
      }
    }
  });
  if (!interview) return;

  const names = participantNamesFromInterviewParticipants(interview.participants);
  const draftTitle = getInterviewDraftLabel(
    {
      title: null,
      createdAt: interview.createdAt,
      scheduledAt: interview.scheduledAt,
      endedAt: interview.endedAt
    },
    names,
    interview.status === "completed" || interview.status === "canceled"
      ? "past"
      : "default"
  );

  await prisma.interview.update({
    where: { id: interviewId },
    data: { title: draftTitle }
  });
}
