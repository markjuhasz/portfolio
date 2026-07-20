import Link from "next/link";
import { prisma } from "@web/lib/prisma";
import { DeleteAllButton } from "@web/components/delete-all-button";
import { AddRecommendationMapButton } from "@web/components/project-map/project-outcome-modals";

export const dynamic = "force-dynamic";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string }>;
};

function asStringArray(json: unknown): string[] {
  if (!Array.isArray(json)) return [];
  return json.filter((x): x is string => typeof x === "string" && x.length > 0);
}

export default async function OutcomesRecommendationsPage({ params }: PageParams) {
  const { spaceId, projectId } = await params;

  const [project, recommendations, observationNameById] = await Promise.all([
    prisma.project.findUnique({
      where: { id: projectId },
      select: { id: true, name: true }
    }),
    prisma.recommendation.findMany({
      where: { projectId },
      orderBy: { createdAt: "desc" }
    }),
    prisma.observation
      .findMany({
        where: { projectId },
        select: { id: true, name: true }
      })
      .then(rows => new Map(rows.map(r => [r.id, r.name])))
  ]);

  if (!project) {
    return null;
  }

  const recIds = recommendations.map(r => r.id);
  const obsLinks =
    recIds.length > 0
      ? await prisma.evidenceLink.findMany({
          where: {
            projectId,
            toEntityType: { in: ["recommendation", "roadmap-item"] },
            toEntityId: { in: recIds },
            fromEntityType: "observation"
          }
        })
      : [];

  const observationIdsByRec = new Map<string, Set<string>>();
  for (const link of obsLinks) {
    const set = observationIdsByRec.get(link.toEntityId) ?? new Set<string>();
    set.add(link.fromEntityId);
    observationIdsByRec.set(link.toEntityId, set);
  }

  return (
    <div className="flex flex-1 flex-col gap-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          Recommendations
        </h1>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <p className="text-sm text-muted-foreground">
            Research-backed suggestions saved from synthesis, the UX report flow, or the Pro
            workbench.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <AddRecommendationMapButton
              projectId={projectId}
              className="inline-flex w-auto min-w-[11rem] rounded border border-border/55 bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
            />
            {recommendations.length > 0 && (
              <DeleteAllButton
                action={`/api/v1/projects/${projectId}/recommendations/delete-all`}
                label="Delete all recommendations"
                confirmMessage="Delete all recommendations for this project? This removes their project map links. This cannot be undone."
                successMessage="All recommendations have been deleted."
              />
            )}
          </div>
        </div>
      </header>

      <div className="rounded-md border border-border/40 bg-card/40">
        {recommendations.map(rec => {
          const fromJson = asStringArray(rec.sourceObservationIds);
          const fromLinks = [...(observationIdsByRec.get(rec.id) ?? [])];
          const merged = [...new Set([...fromJson, ...fromLinks])];

          return (
            <div
              key={rec.id}
              className="border-b border-border/40 px-3 py-3 text-xs last:border-b-0"
            >
              <Link
                href={`/spaces/${spaceId}/projects/${projectId}/outcomes/recommendations/${rec.id}`}
                className="block rounded hover:bg-muted/40 -mx-1 px-1 py-0.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium text-foreground">{rec.title}</span>
                  <div className="flex flex-wrap items-center gap-2 text-[10px] text-muted-foreground">
                    <span className="rounded border border-border/50 px-1.5 py-0.5">
                      {rec.status}
                    </span>
                    {rec.priority && (
                      <span className="rounded border border-amber-700/60 px-1.5 py-0.5 text-amber-700/90 dark:text-amber-600 dark:text-amber-400/90">
                        {rec.priority}
                      </span>
                    )}
                    {rec.effort && (
                      <span className="rounded border border-border/55 px-1.5 py-0.5">
                        effort {rec.effort}
                      </span>
                    )}
                  </div>
                </div>
                {rec.description && (
                  <div className="mt-1 line-clamp-2 text-foreground/90">{rec.description}</div>
                )}
              </Link>
              {merged.length > 0 && (
                <div className="mt-2 space-y-1">
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Linked observations
                  </div>
                  <ul className="flex flex-wrap gap-2">
                    {merged.map(oid => (
                      <li key={oid}>
                        <Link
                          href={`/spaces/${spaceId}/projects/${projectId}/observations/${oid}`}
                          className="rounded border border-border/50 bg-background/50 px-2 py-0.5 text-[11px] text-sky-300 hover:bg-muted/90"
                        >
                          {observationNameById.get(oid) ?? oid.slice(0, 8) + "…"}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          );
        })}
        {recommendations.length === 0 && (
          <div className="px-3 py-4 text-xs text-muted-foreground">
            No recommendations yet. Run the Pro workbench with an{" "}
            <strong>Observations</strong> input and a <strong>Recommendations</strong> output,
            save items from <strong>Synthesis</strong>, or apply a UX research report.
          </div>
        )}
      </div>
    </div>
  );
}
