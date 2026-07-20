import Link from "next/link";
import { prisma } from "@web/lib/prisma";
import { DeliverableQuotePanel } from "../../deliverable-quote-panel";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string; personaId: string }>;
};

function jsonStringList(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return v.filter((x): x is string => typeof x === "string");
}

export default async function PersonaDetailPage({ params }: PageParams) {
  const { spaceId, projectId, personaId } = await params;

  const [project, persona] = await Promise.all([
    prisma.project.findUnique({
      where: { id: projectId },
      select: { id: true, name: true }
    }),
    prisma.persona.findUnique({ where: { id: personaId } })
  ]);

  if (!project || !persona || persona.projectId !== projectId) {
    return null;
  }

  const evidenceLinks = await prisma.evidenceLink.findMany({
    where: {
      projectId,
      toEntityType: "persona",
      toEntityId: personaId,
      fromEntityType: "highlight"
    }
  });

  const highlightIds = evidenceLinks.map(l => l.fromEntityId);
  const highlightSelect = {
    id: true,
    quoteText: true,
    interviewId: true,
    transcriptSegmentId: true,
    interview: { select: { id: true, title: true } }
  } as const;

  const [linkedHighlights, allProjectHighlights] = await Promise.all([
    highlightIds.length > 0
      ? prisma.highlight.findMany({
          where: { id: { in: highlightIds } },
          select: highlightSelect
        })
      : Promise.resolve([]),
    prisma.highlight.findMany({
      where: { projectId },
      orderBy: { createdAt: "desc" },
      select: highlightSelect
    })
  ]);

  const mapRow = (h: (typeof linkedHighlights)[number]) => ({
    id: h.id,
    quoteText: h.quoteText,
    interviewId: h.interviewId ?? h.interview?.id ?? null,
    transcriptSegmentId: h.transcriptSegmentId,
    interviewTitle: h.interview?.title ?? null
  });

  const deliverablesBase = `/spaces/${spaceId}/projects/${projectId}/deliverables`;
  const listHref = `/spaces/${spaceId}/projects/${projectId}/library/personas`;
  const revalidatePath = `${deliverablesBase}/personas/${personaId}`;

  const goals = jsonStringList(persona.goals);
  const painPoints = jsonStringList(persona.painPoints);

  return (
    <div className="flex flex-1 flex-col gap-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          {persona.name}
        </h1>
        {persona.demographics && (
          <p className="max-w-2xl text-sm text-foreground/90">{persona.demographics}</p>
        )}
        {persona.behaviors && (
          <p className="max-w-2xl text-sm text-muted-foreground">{persona.behaviors}</p>
        )}
      </header>

      <div className="grid gap-6 md:grid-cols-3">
        <section className="md:col-span-2 space-y-4 text-sm text-foreground">
          {goals.length > 0 && (
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Goals
              </h2>
              <ul className="mt-2 list-inside list-disc space-y-1 text-foreground/90">
                {goals.map((g, i) => (
                  <li key={i}>{g}</li>
                ))}
              </ul>
            </div>
          )}
          {painPoints.length > 0 && (
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Pain points
              </h2>
              <ul className="mt-2 list-inside list-disc space-y-1 text-foreground/90">
                {painPoints.map((p, i) => (
                  <li key={i}>{p}</li>
                ))}
              </ul>
            </div>
          )}
        </section>
        <DeliverableQuotePanel
          spaceId={spaceId}
          projectId={projectId}
          toEntityType="persona"
          toEntityId={personaId}
          revalidatePath={revalidatePath}
          linkedHighlights={linkedHighlights.map(mapRow)}
          allProjectHighlights={allProjectHighlights.map(mapRow)}
          panelTitle="Link quotes to this persona"
        />
      </div>

      <Link
        href={listHref}
        className="text-xs text-muted-foreground hover:text-foreground"
      >
        ← Back to personas
      </Link>
    </div>
  );
}
