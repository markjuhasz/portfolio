import Link from "next/link";

import {
  getInterviewDraftLabel,
  participantNamesFromInterviewParticipants,
  type InterviewLabelContext
} from "@web/lib/interview-draft-label";
import type { OverviewInterviewRow } from "@web/lib/project-overview-data";
import { cn } from "@web/lib/utils";

function interviewLabelContext(status: string): InterviewLabelContext {
  return status === "completed" || status === "canceled" ? "past" : "default";
}

export type PipelineRow = {
  interview: OverviewInterviewRow;
  bucket: "upcoming" | "recent";
};

function statusBadge(bucket: PipelineRow["bucket"], status: string) {
  if (bucket === "upcoming") {
    return (
      <span className="rounded-full bg-tertiary/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-tertiary">
        Upcoming
      </span>
    );
  }
  if (status === "completed") {
    return (
      <span className="rounded-full bg-muted/80 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
        Completed
      </span>
    );
  }
  if (status === "canceled") {
    return (
      <span className="rounded-full bg-muted/60 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
        Canceled
      </span>
    );
  }
  return (
    <span className="rounded-full bg-primary/12 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary">
      In progress
    </span>
  );
}

function scheduleHint(interview: OverviewInterviewRow, bucket: PipelineRow["bucket"]) {
  if (bucket === "upcoming" && interview.scheduledAt) {
    return (
      <span className="text-[11px] text-muted-foreground">
        {interview.scheduledAt.toLocaleString(undefined, {
          weekday: "short",
          month: "short",
          day: "numeric",
          hour: "2-digit",
          minute: "2-digit"
        })}
      </span>
    );
  }
  if (bucket === "recent" && interview.status === "completed") {
    return (
      <span className="text-[11px] text-muted-foreground">Recorded · open session</span>
    );
  }
  return null;
}

type Props = {
  base: string;
  upcoming: OverviewInterviewRow[];
  recent: OverviewInterviewRow[];
};

export function OverviewFieldworkPipeline({ base, upcoming, recent }: Props) {
  const pipeline: PipelineRow[] = [
    ...upcoming.map(interview => ({ interview, bucket: "upcoming" as const })),
    ...recent.map(interview => ({ interview, bucket: "recent" as const }))
  ].slice(0, 8);

  return (
    <div className="rounded-lg bg-card/45 p-4 ring-1 ring-border/25">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Fieldwork pipeline
        </h3>
        <div className="flex items-center gap-3 text-xs font-medium text-primary">
          <Link
            href={`${base}/collecting/planning/calendar`}
            className="hover:underline"
          >
            Calendar
          </Link>
          <Link
            href={`${base}/collecting/evidence/sessions`}
            className="hover:underline"
          >
            View all →
          </Link>
        </div>
      </div>
      <ul className="mt-3 space-y-2">
        {pipeline.map(({ interview, bucket }) => (
          <li key={interview.id}>
            <Link
              href={`${base}/interviews/${interview.id}`}
              className={cn(
                "block rounded-md px-3 py-2.5 ring-1 ring-border/15 transition-colors hover:bg-muted/40 hover:ring-border/30"
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-medium text-foreground">
                  {getInterviewDraftLabel(
                    interview,
                    participantNamesFromInterviewParticipants(interview.participants),
                    interviewLabelContext(interview.status)
                  )}
                </span>
                {statusBadge(bucket, interview.status)}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                {scheduleHint(interview, bucket)}
              </div>
            </Link>
          </li>
        ))}
      </ul>
      {pipeline.length === 0 && (
        <p className="mt-3 text-xs text-muted-foreground">
          No sessions yet. Schedule interviews from the calendar or sessions list.
        </p>
      )}
    </div>
  );
}
