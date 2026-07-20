import Link from "next/link";
import {
  Activity,
  FileAudio,
  Mic,
  UserPlus,
  Users
} from "lucide-react";

import { projectActivityEntityHref } from "@web/lib/project-entity-links";

import { OverviewActivitySparkline } from "./overview-activity-sparkline";

export type ActivityRow = {
  id: string;
  createdAt: Date;
  kind: string;
  entityType: string | null;
  entityId: string | null;
  summary: string;
};

function activityIcon(kind: string, entityType: string | null) {
  const k = kind.toLowerCase();
  if (k.includes("participant")) return UserPlus;
  if (k.includes("interview")) return Mic;
  if (entityType === "interview") return FileAudio;
  if (entityType === "participant") return Users;
  return Activity;
}

function formatActivityDate(d: Date): string {
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

type Props = {
  spaceId: string;
  projectId: string;
  activities: ActivityRow[];
  sparkline7d: number[];
  maxItems?: number;
};

export function OverviewActivityFeed({
  spaceId,
  projectId,
  activities,
  sparkline7d,
  maxItems = 5
}: Props) {
  const shown = activities.slice(0, maxItems);

  return (
    <div className="rounded-lg bg-card/45 p-4 ring-1 ring-border/25">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Recent activity
          </h3>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            Last seven days
          </p>
        </div>
        <OverviewActivitySparkline counts={sparkline7d} className="shrink-0" />
      </div>
      <ul className="mt-4 space-y-2">
        {shown.map(a => {
          const href = projectActivityEntityHref(
            spaceId,
            projectId,
            a.entityType,
            a.entityId
          );
          const Icon = activityIcon(a.kind, a.entityType);
          const inner = (
            <div className="flex gap-3 rounded-md px-3 py-2.5 ring-1 ring-border/15 transition-colors hover:bg-muted/40 hover:ring-border/25">
              <div className="flex size-9 shrink-0 items-center justify-center rounded-md bg-background/50 text-muted-foreground ring-1 ring-border/20">
                <Icon className="size-4" aria-hidden />
              </div>
              <div className="min-w-0 flex-1">
                <time
                  className="text-[11px] text-muted-foreground"
                  dateTime={a.createdAt.toISOString()}
                >
                  {formatActivityDate(a.createdAt)}
                </time>
                <div className="mt-0.5 text-sm text-foreground/90">
                  <span className="font-medium text-foreground">{a.kind}</span>
                  <span className="text-muted-foreground"> — </span>
                  <span className="text-foreground/85">{a.summary}</span>
                </div>
              </div>
            </div>
          );
          return (
            <li key={a.id}>
              {href ? (
                <Link href={href} className="block focus-visible:outline-none">
                  {inner}
                </Link>
              ) : (
                <div>{inner}</div>
              )}
            </li>
          );
        })}
        {shown.length === 0 && (
          <li className="px-1 py-2 text-xs text-muted-foreground">
            No recent activity. Create interviews or import transcripts to see
            updates here.
          </li>
        )}
      </ul>
      {activities.length > maxItems && (
        <p className="mt-2 text-center text-[11px] text-muted-foreground">
          Showing {maxItems} of {activities.length} recent events
        </p>
      )}
    </div>
  );
}
