import Link from "next/link";
import { notFound } from "next/navigation";
import { FileText, FolderOpen, NotebookPen } from "lucide-react";

import { OverviewCollectingCalendar } from "@web/components/project-overview/overview-collecting-calendar";
import { OverviewMetricTiles } from "@web/components/project-overview/overview-metric-tiles";
import { OverviewOutcomesLists } from "@web/components/project-overview/overview-outcomes-lists";
import { OverviewRecentEvidence } from "@web/components/project-overview/overview-recent-evidence";
import { OverviewRecentParticipants } from "@web/components/project-overview/overview-recent-participants";
import { OverviewRecentSynthesisRuns } from "@web/components/project-overview/overview-recent-synthesis-runs";
import { OverviewTopCodesBars } from "@web/components/project-overview/overview-top-codes-bars";
import { formatRelativeTimeShort } from "@web/lib/format-relative-time";
import { loadProjectOverviewData } from "@web/lib/project-overview-data";

function truthyEnv(v: string | undefined): boolean {
  const t = (v ?? "").toLowerCase().trim();
  return t === "true" || t === "1" || t === "yes";
}

function formatActivityDate(d: Date): string {
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string }>;
};

export default async function ProjectHomePage({ params }: PageParams) {
  const { spaceId, projectId } = await params;

  if (!projectId) {
    notFound();
  }

  const safeLocalMode = truthyEnv(process.env.SAFE_LOCAL_MODE);

  const data = await loadProjectOverviewData(projectId);

  if (!data) {
    return (
      <div className="text-sm text-red-400">
        Project not found. Check the URL or create the project via the API.
      </div>
    );
  }

  const { project, readme } = data;
  const base = `/spaces/${spaceId}/projects/${project.id}`;

  const readmeUpdated = readme?.lastRevisionAt ?? readme?.updatedAt ?? null;

  return (
    <div className="flex flex-1 flex-col gap-10">
      <header className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">
              {project.name}
            </h1>
            <p className="text-sm text-muted-foreground">
              {project.summary ?? "No summary yet."}
            </p>
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="size-1.5 shrink-0 rounded-full bg-tertiary"
                  aria-hidden
                />
                <span className="text-foreground/90">{project.status}</span>
              </span>
              {project.productArea ? (
                <>
                  <span className="text-border/50">·</span>
                  <span>{project.productArea}</span>
                </>
              ) : null}
              {project.lastActivityAt ? (
                <>
                  <span className="text-border/50">·</span>
                  <span>
                    Activity{" "}
                    <time dateTime={project.lastActivityAt.toISOString()}>
                      {formatRelativeTimeShort(project.lastActivityAt)}
                    </time>
                  </span>
                </>
              ) : null}
              {readmeUpdated ? (
                <>
                  <span className="text-border/50">·</span>
                  <span>
                    README{" "}
                    <time dateTime={readmeUpdated.toISOString()}>
                      {formatRelativeTimeShort(readmeUpdated)}
                    </time>
                  </span>
                </>
              ) : null}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`${base}/collecting/planning/research-plan`}
              className="inline-flex size-9 items-center justify-center rounded-md border border-border/35 bg-card/50 text-foreground/90 ring-1 ring-border/20 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
              title="Research plan"
            >
              <FileText className="size-4" aria-hidden />
              <span className="sr-only">Research plan</span>
            </Link>
            <Link
              href={`${base}/readme`}
              className="inline-flex size-9 items-center justify-center rounded-md border border-border/35 bg-card/50 text-foreground/90 ring-1 ring-border/20 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
              title="README"
            >
              <NotebookPen className="size-4" aria-hidden />
              <span className="sr-only">README</span>
            </Link>
            <Link
              href={`${base}/discover/research-plans`}
              className="inline-flex size-9 items-center justify-center rounded-md border border-border/35 bg-card/50 text-foreground/90 ring-1 ring-border/20 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
              title="Saved assets"
            >
              <FolderOpen className="size-4" aria-hidden />
              <span className="sr-only">Saved assets</span>
            </Link>
            {!safeLocalMode && (
              <Link
                href={`${base}/readme`}
                className="rounded-md border border-border/25 bg-primary/10 px-3 py-1.5 text-xs font-medium text-primary hover:bg-primary/15"
              >
                AI README tools
              </Link>
            )}
          </div>
        </div>

        <div className="rounded-lg bg-card/35 px-4 py-3 text-xs text-muted-foreground ring-1 ring-border/20">
          {readmeUpdated ? (
            <span>
              Living doc last updated{" "}
              <time
                className="text-foreground/90"
                dateTime={readmeUpdated.toISOString()}
              >
                {formatActivityDate(readmeUpdated)}
              </time>
              .
            </span>
          ) : (
            <span>No README revisions yet — open README to add content.</span>
          )}
        </div>
      </header>

      <section className="space-y-4">
        <div className="space-y-1">
          <h2 className="text-sm font-semibold text-foreground">Collecting</h2>
          <p className="text-xs text-muted-foreground">
            Fieldwork schedule, new evidence, and participant roster.
          </p>
        </div>
        <div className="grid gap-4 lg:grid-cols-3">
          <OverviewCollectingCalendar base={base} rows={data.collectingCalendar} />
          <OverviewRecentEvidence base={base} items={data.recentEvidence} />
          <OverviewRecentParticipants
            base={base}
            participants={data.recentParticipants}
          />
        </div>
      </section>

      <section className="space-y-4">
        <div className="space-y-1">
          <h2 className="text-sm font-semibold text-foreground">Coding</h2>
          <p className="text-xs text-muted-foreground">
            Code usage, synthesis runs, and coding coverage.
          </p>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <OverviewTopCodesBars base={base} rows={data.topCodes} />
          <OverviewRecentSynthesisRuns base={base} runs={data.recentSynthesisRuns} />
        </div>
        <OverviewMetricTiles
          base={base}
          coding={data.coding}
          totalInterviewCount={data.totalInterviewCount}
        />
      </section>

      <section className="space-y-4">
        <div className="space-y-1">
          <h2 className="text-sm font-semibold text-foreground">Outcomes</h2>
          <p className="text-xs text-muted-foreground">
            Observations, recommendations, and synthesis output.
          </p>
        </div>
        <OverviewOutcomesLists
          base={base}
          observations={data.observations}
          recommendations={data.recommendations}
          synthesisRuns={data.recentSynthesisRuns}
        />
      </section>
    </div>
  );
}
