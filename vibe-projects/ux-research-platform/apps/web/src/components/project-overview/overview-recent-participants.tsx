import Link from "next/link";

import type { RecentParticipantRow } from "@web/lib/project-overview-data";
import { formatRelativeTimeShort } from "@web/lib/format-relative-time";

export function OverviewRecentParticipants({
  base,
  participants
}: {
  base: string;
  participants: RecentParticipantRow[];
}) {
  return (
    <div className="rounded-lg bg-card/40 p-4 ring-1 ring-border/20">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Participants
          </h3>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            Recently added to this project.
          </p>
        </div>
        <Link
          href={`${base}/participants`}
          className="inline-flex h-7 shrink-0 items-center justify-center gap-1 rounded-[min(var(--radius-md),12px)] border border-border/35 bg-transparent px-2.5 text-xs font-medium text-foreground no-underline transition-colors outline-none hover:bg-muted/80 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/55 focus-visible:ring-offset-2 focus-visible:ring-offset-background active:translate-y-px"
        >
          Add participant
        </Link>
      </div>
      <div className="mt-3 space-y-0 rounded-md ring-1 ring-border/15">
        {participants.length === 0 ? (
          <div className="px-3 py-5 text-center text-xs text-muted-foreground">
            No participants yet. Use Add participant to open the directory and create one.
          </div>
        ) : (
          participants.map(p => {
            const label =
              p.displayName?.trim() ||
              p.email?.trim() ||
              `Participant ${p.id.slice(0, 8)}`;
            return (
              <Link
                key={p.id}
                href={`${base}/participants/${p.id}`}
                className="block border-b border-border/10 px-3 py-2.5 text-xs last:border-b-0 hover:bg-muted/35"
              >
                <div className="font-medium text-foreground">{label}</div>
                {p.email && p.displayName?.trim() ? (
                  <div className="mt-0.5 truncate text-[11px] text-muted-foreground">
                    {p.email}
                  </div>
                ) : null}
                <div className="mt-1 text-[11px] text-muted-foreground">
                  Added{" "}
                  <time dateTime={p.createdAt.toISOString()}>
                    {formatRelativeTimeShort(p.createdAt)}
                  </time>
                </div>
              </Link>
            );
          })
        )}
      </div>
    </div>
  );
}
