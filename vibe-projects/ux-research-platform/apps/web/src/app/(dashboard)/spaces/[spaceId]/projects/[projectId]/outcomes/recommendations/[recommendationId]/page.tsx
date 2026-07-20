import Link from "next/link";
import { notFound } from "next/navigation";
import { DeleteEntityButton } from "@web/components/delete-entity-button";
import { SourceList } from "@web/components/source-links";
import type { SourceRef } from "@web/lib/source-links";
import { prisma } from "@web/lib/prisma";

export const dynamic = "force-dynamic";

type PageParams = {
  params: Promise<{
    spaceId: string;
    projectId: string;
    recommendationId: string;
  }>;
};

function asStringArray(json: unknown): string[] {
  if (!Array.isArray(json)) return [];
  return json.filter((x): x is string => typeof x === "string" && x.length > 0);
}

export default async function RecommendationDetailPage({ params }: PageParams) {
  const { spaceId, projectId, recommendationId } = await params;

  const recommendation = await prisma.recommendation.findFirst({
    where: { id: recommendationId, projectId }
  });

  if (!recommendation) {
    notFound();
  }

  const [project, observationNameById, obsLinks] = await Promise.all([
    prisma.project.findUnique({
      where: { id: projectId },
      select: { name: true }
    }),
    prisma.observation
      .findMany({
        where: { projectId },
        select: { id: true, name: true }
      })
      .then(rows => new Map(rows.map(r => [r.id, r.name]))),
    prisma.evidenceLink.findMany({
      where: {
        projectId,
        toEntityType: { in: ["recommendation", "roadmap-item"] },
        toEntityId: recommendationId,
        fromEntityType: "observation"
      }
    })
  ]);

  const fromJson = asStringArray(recommendation.sourceObservationIds);
  const fromLinks = obsLinks.map(l => l.fromEntityId);
  const mergedObservationIds = [...new Set([...fromJson, ...fromLinks])];

  const linkedObservations =
    mergedObservationIds.length > 0
      ? await prisma.observation.findMany({
          where: { projectId, id: { in: mergedObservationIds } },
          include: {
            highlights: {
              include: {
                highlight: {
                  select: {
                    id: true,
                    quoteText: true,
                    interviewId: true,
                    interview: { select: { id: true, title: true } }
                  }
                }
              }
            },
            analysisChunks: {
              include: {
                chunk: {
                  select: {
                    id: true,
                    text: true,
                    interview: { select: { id: true, title: true } }
                  }
                }
              }
            }
          }
        })
      : [];

  const sourceRefs: SourceRef[] = [];
  for (const obs of linkedObservations) {
    for (const oh of obs.highlights) {
      const h = oh.highlight;
      const iid = h.interviewId ?? h.interview?.id;
      if (iid) {
        sourceRefs.push({
          kind: "highlight",
          id: h.id,
          interviewId: iid,
          label: h.interview?.title ? `Quote · ${h.interview.title}` : "Quote"
        });
      }
    }
    for (const ac of obs.analysisChunks) {
      const ch = ac.chunk;
      sourceRefs.push({
        kind: "chunk",
        id: ch.id,
        label: ch.interview?.title ? `Chunk · ${ch.interview.title}` : "Chunk"
      });
    }
  }

  return (
    <div className="flex flex-1 flex-col gap-6">
      <header className="space-y-2">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">
              {recommendation.title}
            </h1>
            {recommendation.description && (
              <p className="text-sm text-foreground/90">{recommendation.description}</p>
            )}
            <div className="flex flex-wrap gap-2 text-[11px] text-muted-foreground">
              <span className="rounded border border-border/50 px-2 py-0.5">
                {recommendation.status}
              </span>
              {recommendation.priority && (
                <span className="rounded border border-amber-700/60 px-2 py-0.5 text-amber-700/90 dark:text-amber-600 dark:text-amber-400/90">
                  {recommendation.priority}
                </span>
              )}
              {recommendation.effort && (
                <span className="rounded border border-border/55 px-2 py-0.5">
                  effort {recommendation.effort}
                </span>
              )}
            </div>
          </div>
          <DeleteEntityButton
            action={`/api/v1/projects/${projectId}/recommendations/${recommendationId}`}
            label="Delete recommendation"
            confirmMessage="Delete this recommendation and its evidence links? This cannot be undone."
            redirectTo={`/spaces/${spaceId}/projects/${projectId}/outcomes/recommendations`}
          />
        </div>
      </header>

      <section className="space-y-2">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Linked observations
        </h2>
        {mergedObservationIds.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            No observations linked. Links are created when recommendations are generated from
            observation-backed workflows or the UX report apply flow.
          </p>
        ) : (
          <ul className="flex flex-wrap gap-2">
            {mergedObservationIds.map(oid => (
              <li key={oid}>
                <Link
                  href={`/spaces/${spaceId}/projects/${projectId}/observations/${oid}`}
                  className="rounded-full border border-border/55 px-3 py-1 text-xs text-sky-300 hover:bg-muted/60"
                >
                  {observationNameById.get(oid) ?? oid.slice(0, 8) + "…"}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="space-y-2">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Sources
        </h2>
        <p className="text-xs text-muted-foreground">
          Quotes and coded chunks from linked observations (when stored in the data model).
        </p>
        <SourceList
          spaceId={spaceId}
          projectId={projectId}
          refs={sourceRefs}
          max={6}
          emptyMessage="No transcript or chunk links on linked observations yet."
        />
      </section>
    </div>
  );
}
