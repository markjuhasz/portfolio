import Link from "next/link";
import { DeleteAllButton } from "@web/components/delete-all-button";
import {
  getInterviewDraftLabel,
  participantNamesFromInterviewParticipants
} from "@web/lib/interview-draft-label";
import { prisma, isPrismaDbUnavailableError } from "@web/lib/prisma";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string }>;
};

export default async function InterviewsPage({ params }: PageParams) {
  const { spaceId, projectId } = await params;

  let project: { id: string; name: string } | null;
  let interviews: Awaited<
    ReturnType<
      typeof prisma.interview.findMany<{
        include: {
          participants: {
            include: {
              participant: { select: { displayName: true; email: true } };
            };
          };
        };
      }>
    >
  >;
  try {
    [project, interviews] = await Promise.all([
      prisma.project.findUnique({
        where: { id: projectId },
        select: { id: true, name: true }
      }),
      prisma.interview.findMany({
        where: { projectId },
        orderBy: { scheduledAt: "asc" },
        include: {
          participants: {
            include: {
              participant: { select: { displayName: true, email: true } }
            }
          }
        }
      })
    ]);
  } catch (e) {
    if (isPrismaDbUnavailableError(e)) {
      return (
        <div className="flex flex-1 flex-col gap-4 rounded-md border border-amber-500/35 dark:border-amber-700/50 bg-amber-500/10 dark:bg-amber-950/25 p-6 text-sm text-foreground">
          <h1 className="text-lg font-semibold text-amber-100">Database unreachable</h1>
          <p className="text-muted-foreground">
            The app cannot connect to Postgres (e.g. Neon paused, wrong{" "}
            <span className="font-mono text-foreground/90">DATABASE_URL</span>, or no network). Start or resume your Neon
            branch, confirm env in <span className="font-mono text-foreground/90">.env</span>, then reload.
          </p>
          <Link
            href={`/spaces/${spaceId}/projects/${projectId}`}
            className="w-fit rounded border border-border/55 px-3 py-1.5 text-xs text-foreground hover:bg-muted"
          >
            Back to project
          </Link>
        </div>
      );
    }
    throw e;
  }

  if (!project) {
    return null;
  }

  const upcoming = interviews.filter(
    i => i.status === "scheduled" || i.status === "pending"
  );
  const past = interviews.filter(
    i => i.status === "completed" || i.status === "canceled"
  );

  return (
    <div className="flex flex-1 flex-col gap-6">
      <header className="flex items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Interviews
          </h1>
          <p className="text-sm text-muted-foreground">
            Upcoming and past interviews for this project.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {interviews.length > 0 && (
            <DeleteAllButton
              action={`/api/v1/projects/${projectId}/interviews/delete-all`}
              label="Delete all interviews"
              confirmMessage="Delete all interviews for this project? This removes their transcripts and highlights. This cannot be undone."
              successMessage="All interviews for this project have been deleted."
            />
          )}
          <Link
            href={`/spaces/${spaceId}/projects/${projectId}/interviews/new`}
            className="rounded bg-muted px-3 py-1.5 text-xs font-medium text-foreground hover:bg-card"
          >
            New interview
          </Link>
        </div>
      </header>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-foreground">Upcoming</h2>
        <div className="rounded-md border border-border/40 bg-card/40 text-xs">
          {upcoming.map(i => (
            <Link
              key={i.id}
              href={`/spaces/${spaceId}/projects/${projectId}/interviews/${i.id}`}
              className="block border-b border-border/40 px-3 py-2 last:border-b-0 hover:bg-muted/60"
            >
              <span className="font-medium text-foreground">
                {getInterviewDraftLabel(
                  i,
                  participantNamesFromInterviewParticipants(i.participants),
                  "default"
                )}
              </span>
              <span className="ml-2 text-foreground/90">
                {(i.scheduledAt ?? i.createdAt).toISOString().slice(0, 16)}
              </span>
            </Link>
          ))}
          {upcoming.length === 0 && (
            <div className="px-3 py-4 text-xs text-muted-foreground">
              No upcoming interviews.
            </div>
          )}
        </div>
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-foreground">Past</h2>
        <div className="rounded-md border border-border/40 bg-card/40 text-xs">
          {past.map(i => (
            <Link
              key={i.id}
              href={`/spaces/${spaceId}/projects/${projectId}/interviews/${i.id}`}
              className="block border-b border-border/40 px-3 py-2 last:border-b-0 hover:bg-muted/60"
            >
              <span className="font-medium text-foreground">
                {getInterviewDraftLabel(
                  i,
                  participantNamesFromInterviewParticipants(i.participants),
                  "past"
                )}
              </span>
              <span className="ml-2 text-foreground/90">
                {(i.endedAt ?? i.createdAt).toISOString().slice(0, 16)}
              </span>
            </Link>
          ))}
          {past.length === 0 && (
            <div className="px-3 py-4 text-xs text-muted-foreground">
              No past interviews.
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

