import { prisma } from "@web/lib/prisma";
import Link from "next/link";
import { DeleteEntityButton } from "@web/components/delete-entity-button";
import { LinkSidePanel } from "@web/components/link-side-panel";
import { SourceList } from "@web/components/source-links";
import type { SourceRef } from "@web/lib/source-links";
import { linkRecommendationsToTheme } from "./link-actions";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string; themeId: string }>;
};

function confidenceLabel(c: number | null | undefined): string {
  if (c == null) return "";
  const pct = Math.round(c * 100);
  if (pct >= 75) return `🟢 ${pct}%`;
  if (pct >= 50) return `🟡 ${pct}%`;
  return `🔴 ${pct}%`;
}

export default async function TaxonomyThemeDetailPage({ params }: PageParams) {
  const { spaceId, projectId, themeId } = await params;

  const [project, theme, observations, themeToRecLinks, allProjectRecommendations] =
    await Promise.all([
      prisma.project.findUnique({
        where: { id: projectId },
        select: { id: true, name: true }
      }),
      prisma.theme.findUnique({
        where: { id: themeId }
      }),
      prisma.observation.findMany({
        where: {
          projectId,
          themes: { some: { themeId } }
        },
        orderBy: { updatedAt: "desc" },
        include: {
          highlights: {
            include: {
              highlight: {
                select: {
                  id: true,
                  quoteText: true,
                  interviewId: true,
                  interview: {
                    select: { id: true, title: true }
                  }
                }
              }
            }
          },
          analysisChunks: {
            include: {
              chunk: {
                select: {
                  id: true,
                  interview: { select: { id: true, title: true } }
                }
              }
            }
          }
        }
      }),
      prisma.evidenceLink.findMany({
        where: {
          projectId,
          fromEntityType: "theme",
          fromEntityId: themeId,
          toEntityType: { in: ["recommendation", "roadmap-item"] }
        }
      }),
      prisma.recommendation.findMany({
        where: { projectId },
        orderBy: { createdAt: "desc" }
      })
    ]);

  if (!project || !theme || theme.projectId !== projectId) {
    return null;
  }

  const recIds = themeToRecLinks.map(l => l.toEntityId);
  const linkedRecommendations =
    recIds.length > 0
      ? await prisma.recommendation.findMany({
          where: { id: { in: recIds } },
          orderBy: { createdAt: "desc" }
        })
      : [];

  const exemplarSourceRefs: SourceRef[] = [];
  for (const obs of observations) {
    for (const oh of obs.highlights) {
      const h = oh.highlight;
      const iid = h.interviewId ?? h.interview?.id;
      if (iid) {
        exemplarSourceRefs.push({
          kind: "highlight",
          id: h.id,
          interviewId: iid,
          label: h.interview?.title ? `Quote · ${h.interview.title}` : "Quote"
        });
      }
    }
    for (const ac of obs.analysisChunks) {
      const ch = ac.chunk;
      exemplarSourceRefs.push({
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
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">
              {theme.name}
            </h1>
            <p className="text-sm text-muted-foreground">
              Codebook tag · {theme.status}
            </p>
            <div className="mt-2 flex flex-wrap gap-2 text-[11px] text-foreground/90">
              <span className="rounded-full border border-border/50 px-2 py-0.5">
                {theme.observationCount} observation{theme.observationCount !== 1 ? "s" : ""}
              </span>
              {theme.confidence != null && (
                <span className="rounded-full border border-border/50 px-2 py-0.5">
                  {confidenceLabel(theme.confidence)}
                </span>
              )}
              <span className="rounded-full border border-border/50 px-2 py-0.5">
                {linkedRecommendations.length} recommendation
                {linkedRecommendations.length !== 1 ? "s" : ""}
              </span>
            </div>
          </div>
          <DeleteEntityButton
            action={`/api/v1/projects/${projectId}/themes/${themeId}`}
            label="Delete tag"
            confirmMessage="Remove this codebook tag? Observation links to it will be removed. This cannot be undone."
            redirectTo={`/spaces/${spaceId}/projects/${projectId}/themes`}
          />
        </div>
      </header>

      <section className="space-y-3">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Observations with this tag
        </h2>
        <div className="rounded-md border border-border/40 bg-card/40 divide-y divide-border/25">
          {observations.length === 0 && (
            <div className="px-3 py-4 text-xs text-muted-foreground">
              No observations tagged with this codebook tag yet.
            </div>
          )}
          {observations.map(obs => (
            <Link
              key={obs.id}
              href={`/spaces/${spaceId}/projects/${projectId}/observations/${obs.id}`}
              className="block px-3 py-3 text-xs hover:bg-muted/60"
            >
              <div className="font-medium text-foreground">{obs.name}</div>
              {obs.summary && (
                <div className="mt-1 line-clamp-2 text-foreground/90">{obs.summary}</div>
              )}
              {obs.confidence != null && (
                <div className="mt-1 text-[11px] text-muted-foreground">
                  Confidence {Math.round(obs.confidence * 100)}%
                </div>
              )}
            </Link>
          ))}
        </div>
      </section>

      <section className="space-y-2">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Exemplar sources
        </h2>
        <p className="text-xs text-muted-foreground">
          Quotes and coded chunks from observations tagged with this theme (when stored).
        </p>
        <SourceList
          spaceId={spaceId}
          projectId={projectId}
          refs={exemplarSourceRefs}
          max={6}
          emptyMessage="No linked quotes or chunks on tagged observations yet."
        />
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Recommendations
          </h2>
          <LinkSidePanel
            title="Link recommendations"
            description="Connect research recommendations informed by this codebook tag."
          >
            <form action={linkRecommendationsToTheme} className="space-y-2">
              <input type="hidden" name="spaceId" value={spaceId} />
              <input type="hidden" name="projectId" value={projectId} />
              <input type="hidden" name="themeId" value={themeId} />
              <div className="max-h-64 space-y-1 overflow-y-auto rounded border border-border/40 bg-background/40 p-2">
                {allProjectRecommendations.length === 0 && (
                  <div className="text-[11px] text-muted-foreground">No recommendations yet.</div>
                )}
                {allProjectRecommendations.map(item => (
                  <label
                    key={item.id}
                    className="flex items-start gap-2 rounded px-1 py-0.5 hover:bg-muted/60"
                  >
                    <input
                      type="checkbox"
                      name="recommendationId"
                      value={item.id}
                      className="mt-0.5 h-3 w-3 rounded border-border/55 bg-background text-foreground"
                    />
                    <span className="text-[11px] text-foreground line-clamp-2">{item.title}</span>
                  </label>
                ))}
              </div>
              <button
                type="submit"
                className="inline-flex items-center justify-center rounded bg-emerald-500 px-3 py-1 text-[11px] font-medium text-white hover:bg-emerald-400"
              >
                Link selected items
              </button>
            </form>
          </LinkSidePanel>
        </div>
        <div className="rounded-md border border-border/40 bg-card/40 divide-y divide-border/25">
          {linkedRecommendations.length === 0 && (
            <div className="px-3 py-4 text-xs text-muted-foreground">
              No recommendations linked to this tag yet.
            </div>
          )}
          {linkedRecommendations.map(item => (
            <Link
              key={item.id}
              href={`/spaces/${spaceId}/projects/${projectId}/outcomes/recommendations/${item.id}`}
              className="block px-3 py-3 text-xs hover:bg-muted/60"
            >
              <div className="font-medium text-foreground">{item.title}</div>
              {item.description && (
                <div className="mt-1 text-foreground/90">{item.description}</div>
              )}
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
