import Link from "next/link";
import { prisma } from "@web/lib/prisma";
import { DeleteAllButton } from "@web/components/delete-all-button";
import { AddObservationMapButton } from "@web/components/project-map/project-outcome-modals";
import { cleanEvidenceSurfaceText } from "@web/lib/evidence-text";

export const dynamic = "force-dynamic";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string }>;
};

export default async function OutcomesObservationsPage({ params }: PageParams) {
  const { spaceId, projectId } = await params;

  const [project, observations] = await Promise.all([
    prisma.project.findUnique({
      where: { id: projectId },
      select: { id: true, name: true }
    }),
    prisma.observation.findMany({
      where: { projectId },
      orderBy: { updatedAt: "desc" },
      include: {
        themes: {
          include: { theme: { select: { id: true, name: true } } },
          orderBy: { sortOrder: "asc" }
        },
        _count: {
          select: {
            highlights: true,
            analysisChunks: true
          }
        }
      }
    })
  ]);

  if (!project) {
    return null;
  }

  return (
    <div className="flex flex-1 flex-col gap-6">
      <header className="space-y-2">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">
              Outcomes · Observations
            </h1>
            <p className="text-sm text-muted-foreground">
              All observations generated or curated in this project.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <AddObservationMapButton
              projectId={projectId}
              className="inline-flex w-auto min-w-[10rem] rounded border border-border/55 bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
            />
            {observations.length > 0 && (
              <DeleteAllButton
                action={`/api/v1/projects/${projectId}/observations/delete-all`}
                label="Delete all observations"
                confirmMessage="Delete all observations for this project? This removes their evidence links and codebook tags. This cannot be undone."
                successMessage="All observations have been deleted."
              />
            )}
          </div>
        </div>
      </header>

      <div className="rounded-md border border-border/40 bg-card/40">
        {observations.map(obs => {
          const evidenceCount =
            obs._count.highlights + obs._count.analysisChunks;
          return (
          <Link
            key={obs.id}
            href={`/spaces/${spaceId}/projects/${projectId}/observations/${obs.id}`}
            className="block border-b border-border/40 px-3 py-3 text-xs last:border-b-0 hover:bg-muted/60"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-medium text-foreground">{obs.name}</div>
              <span className="shrink-0 rounded border border-border/50 px-1.5 py-0.5 text-[10px] text-muted-foreground">
                {evidenceCount === 1 ? "1 evidence" : `${evidenceCount} evidence`}
              </span>
            </div>
            {obs.summary && (
              <div className="mt-1 line-clamp-2 text-foreground/90">
                {cleanEvidenceSurfaceText(obs.summary)}
              </div>
            )}
            {obs.themes.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1">
                {obs.themes.map(ot => (
                  <span
                    key={ot.themeId}
                    className="rounded border border-border/50 px-1.5 py-0.5 text-[10px] text-muted-foreground"
                  >
                    {ot.theme.name}
                  </span>
                ))}
              </div>
            )}
          </Link>
          );
        })}
        {observations.length === 0 && (
          <div className="px-3 py-6 text-xs text-muted-foreground">
            No observations yet. Save from workbench/synthesis outputs.
          </div>
        )}
      </div>
    </div>
  );
}
