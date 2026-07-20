type InterviewDates = {
  title: string | null;
  createdAt: Date;
  scheduledAt: Date | null;
  endedAt: Date | null;
};

/** `past` uses ended date; `default` uses scheduled (or created) date. */
export type InterviewLabelContext = "past" | "default";

function labelDate(interview: InterviewDates, context: InterviewLabelContext): Date {
  if (context === "past") {
    return interview.endedAt ?? interview.createdAt;
  }
  return interview.scheduledAt ?? interview.createdAt;
}

/**
 * List / breadcrumb label when `title` is unset: `YYYY-MM-DD — Participant` (or `Interview YYYY-MM-DD` if no participants).
 * Date source depends on context (scheduled vs ended).
 */
export function getInterviewDraftLabel(
  interview: InterviewDates,
  participantNames: string[],
  context: InterviewLabelContext = "default"
): string {
  const explicit = interview.title?.trim();
  if (explicit) return explicit;

  const dateStr = labelDate(interview, context).toISOString().slice(0, 10);
  const names = participantNames.filter(Boolean);
  if (names.length === 0) {
    return `Interview ${dateStr}`;
  }
  if (names.length === 1) {
    return `${dateStr} — ${names[0]}`;
  }
  return `${dateStr} — ${names[0]} + ${names.length - 1} more`;
}

export function participantNamesFromInterviewParticipants(
  rows: {
    participant: { displayName: string | null; email: string | null } | null;
  }[]
): string[] {
  return rows
    .map((ip) => ip.participant?.displayName || ip.participant?.email)
    .filter(Boolean) as string[];
}

/** Command palette / JSON index: same visible name as interviews list when title is unset. */
export function paletteInterviewDisplayLabel(iv: {
  title: string | null;
  status: string;
  createdAt: string;
  scheduledAt: string | null;
  endedAt: string | null;
  participants: {
    participant: { displayName: string | null; email: string | null };
  }[];
}): string {
  const names = participantNamesFromInterviewParticipants(iv.participants ?? []);
  const context =
    iv.status === "completed" || iv.status === "canceled" ? "past" : "default";
  return getInterviewDraftLabel(
    {
      title: iv.title,
      createdAt: new Date(iv.createdAt),
      scheduledAt: iv.scheduledAt ? new Date(iv.scheduledAt) : null,
      endedAt: iv.endedAt ? new Date(iv.endedAt) : null
    },
    names,
    context
  );
}
