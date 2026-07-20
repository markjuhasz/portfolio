import Link from "next/link";
import { notFound } from "next/navigation";
import { DeleteEntityButton } from "@web/components/delete-entity-button";
import { SourceLink } from "@web/components/source-links";
import { cleanEvidenceSurfaceText } from "@web/lib/evidence-text";
import { prisma } from "@web/lib/prisma";

type PageParams = {
  params: Promise<{
    spaceId: string;
    projectId: string;
    observationId: string;
  }>;
};

export default async function ObservationDetailPage({ params }: PageParams) {
  const { spaceId, projectId, observationId } = await params;

  const observation = await prisma.observation.findFirst({
    where: { id: observationId, projectId },
    include: {
      themes: {
        include: {
          theme: true
        },
        orderBy: { sortOrder: "asc" }
      },
      highlights: {
        include: {
          highlight: {
            include: {
              interview: {
                select: {
                  id: true,
                  title: true
                }
              }
            }
          }
        }
      }
    }
  });

  if (!observation) {
    notFound();
  }

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { name: true }
  });
  const evidenceLinks = await prisma.evidenceLink.findMany({
    where: {
      projectId,
      toEntityType: "observation",
      toEntityId: observation.id
    },
    orderBy: { createdAt: "asc" }
  });
  const chunkIds = [
    ...new Set(
      evidenceLinks
        .filter(l => l.fromEntityType === "analysis-chunk")
        .map(l => l.fromEntityId)
    )
  ];
  const highlightIds = [
    ...new Set(
      evidenceLinks
        .filter(l => l.fromEntityType === "highlight")
        .map(l => l.fromEntityId)
    )
  ];
  const [linkedChunks, linkedHighlights] = await Promise.all([
    chunkIds.length
      ? prisma.analysisChunk.findMany({
          where: { projectId, id: { in: chunkIds } },
          include: { interview: { select: { id: true, title: true } } }
        })
      : Promise.resolve([]),
    highlightIds.length
      ? prisma.highlight.findMany({
          where: { projectId, id: { in: highlightIds } },
          include: {
            interview: {
              select: {
                id: true,
                title: true
              }
            }
          }
        })
      : Promise.resolve([])
  ]);
  const highlightById = new Map(linkedHighlights.map(h => [h.id, h]));
  const chunkById = new Map(linkedChunks.map(c => [c.id, c]));
  const existingObservationHighlightIds = new Set(
    observation.highlights.map(h => h.highlightId)
  );

  return (
    <div className="flex flex-1 flex-col gap-6">
      <header className="space-y-2">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">
              {observation.name}
            </h1>
            {observation.summary && (
              <p className="text-sm text-foreground/90">
                {cleanEvidenceSurfaceText(observation.summary)}
              </p>
            )}
            {observation.confidence != null && (
              <p className="text-xs text-muted-foreground">
                Confidence {Math.round(observation.confidence * 100)}%
              </p>
            )}
          </div>
          <DeleteEntityButton
            action={`/api/v1/projects/${projectId}/observations/${observationId}`}
            label="Delete observation"
            confirmMessage="Delete this observation and its evidence links? This cannot be undone."
            redirectTo={`/spaces/${spaceId}/projects/${projectId}/outcomes/observations`}
          />
        </div>
      </header>

      <section className="space-y-2">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Codebook tags
        </h2>
        <div className="flex flex-wrap gap-2">
          {observation.themes.length === 0 && (
            <span className="text-xs text-muted-foreground">No codebook tags yet.</span>
          )}
          {observation.themes.map(ot => (
            <Link
              key={ot.themeId}
              href={`/spaces/${spaceId}/projects/${projectId}/themes/${ot.theme.id}`}
              className="rounded-full border border-border/55 px-2 py-1 text-[11px] text-foreground hover:bg-muted/60"
            >
              {ot.theme.name}
            </Link>
          ))}
        </div>
      </section>

      <section className="space-y-2">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Evidence
        </h2>
        <div className="space-y-2 rounded-md border border-border/40 bg-card/40 p-3">
          {observation.highlights.length === 0 && evidenceLinks.length === 0 && (
            <p className="text-xs text-muted-foreground">No linked quotes.</p>
          )}
          {observation.highlights.map(oh => {
            const h = oh.highlight;
            return (
              <div key={`oh-${oh.highlightId}`} className="text-xs text-foreground/90">
                <p className="text-foreground">&ldquo;{cleanEvidenceSurfaceText(h.quoteText)}&rdquo;</p>
                {h.interview && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    <SourceLink
                      spaceId={spaceId}
                      projectId={projectId}
                      sourceRef={{
                        kind: "highlight",
                        id: h.id,
                        interviewId: h.interview.id,
                        label: h.interview.title ?? "Interview"
                      }}
                    >
                      {h.interview.title ?? "Interview"}
                    </SourceLink>
                  </div>
                )}
              </div>
            );
          })}
          {evidenceLinks.map(link => {
            if (link.fromEntityType === "highlight") {
              if (existingObservationHighlightIds.has(link.fromEntityId)) return null;
              const h = highlightById.get(link.fromEntityId);
              if (!h) return null;
              return (
                <div key={`el-h-${link.id}`} className="text-xs text-foreground/90">
                  <p className="text-foreground">&ldquo;{cleanEvidenceSurfaceText(h.quoteText)}&rdquo;</p>
                  {h.interview && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      <SourceLink
                        spaceId={spaceId}
                        projectId={projectId}
                        sourceRef={{
                          kind: "highlight",
                          id: h.id,
                          interviewId: h.interview.id,
                          label: h.interview.title ?? "Interview"
                        }}
                      >
                        {h.interview.title ?? "Interview"}
                      </SourceLink>
                    </div>
                  )}
                </div>
              );
            }
            if (link.fromEntityType === "analysis-chunk") {
              const ch = chunkById.get(link.fromEntityId);
              if (!ch) return null;
              return (
                <div key={`el-c-${link.id}`} className="text-xs text-foreground/90">
                  <p className="text-foreground">&ldquo;{cleanEvidenceSurfaceText(ch.text)}&rdquo;</p>
                  <p className="mt-1 font-mono text-[10px] text-muted-foreground">
                    {ch.stableQuoteId ?? `chunk:${ch.id.slice(0, 8)}`}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <SourceLink
                      spaceId={spaceId}
                      projectId={projectId}
                      sourceRef={{
                        kind: "chunk",
                        id: ch.id,
                        label: "Chunk"
                      }}
                    />
                    {ch.interview ? (
                      <SourceLink
                        spaceId={spaceId}
                        projectId={projectId}
                        sourceRef={{
                          kind: "interview",
                          id: ch.interview.id,
                          label: ch.interview.title ?? "Interview"
                        }}
                      >
                        {ch.interview.title ?? "Interview"}
                      </SourceLink>
                    ) : null}
                  </div>
                </div>
              );
            }
            return null;
          })}
        </div>
      </section>
    </div>
  );
}
