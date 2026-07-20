import Link from "next/link";
import { prisma } from "@web/lib/prisma";
import { DeliverableQuotePanel } from "../../deliverable-quote-panel";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string; stepId: string }>;
};

export default async function JourneyStepDetailPage({ params }: PageParams) {
  const { spaceId, projectId, stepId } = await params;

  const [project, step] = await Promise.all([
    prisma.project.findUnique({
      where: { id: projectId },
      select: { id: true, name: true }
    }),
    prisma.journeyStep.findUnique({ where: { id: stepId } })
  ]);

  if (!project || !step || step.projectId !== projectId) {
    return null;
  }

  const evidenceLinks = await prisma.evidenceLink.findMany({
    where: {
      projectId,
      toEntityType: "journey-step",
      toEntityId: stepId,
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
  const listHref = `/spaces/${spaceId}/projects/${projectId}/library/journey-maps`;
  const revalidatePath = `${deliverablesBase}/journey/${stepId}`;

  return (
    <div className="flex flex-1 flex-col gap-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          {step.stage}
        </h1>
        {step.userGoal && (
          <p className="max-w-2xl text-sm text-foreground/90">{step.userGoal}</p>
        )}
      </header>

      <div className="grid gap-6 md:grid-cols-3">
        <section className="md:col-span-2 space-y-4 text-sm text-foreground">
          {step.touchpoints && (
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Touchpoints
              </h2>
              <p className="mt-2 whitespace-pre-wrap text-foreground/90">
                {step.touchpoints}
              </p>
            </div>
          )}
          {step.painPoints && (
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Pain points
              </h2>
              <p className="mt-2 whitespace-pre-wrap text-foreground/90">
                {step.painPoints}
              </p>
            </div>
          )}
          {step.opportunities && (
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Opportunities
              </h2>
              <p className="mt-2 whitespace-pre-wrap text-foreground/90">
                {step.opportunities}
              </p>
            </div>
          )}
        </section>
        <DeliverableQuotePanel
          spaceId={spaceId}
          projectId={projectId}
          toEntityType="journey-step"
          toEntityId={stepId}
          revalidatePath={revalidatePath}
          linkedHighlights={linkedHighlights.map(mapRow)}
          allProjectHighlights={allProjectHighlights.map(mapRow)}
          panelTitle="Link quotes to this journey step"
        />
      </div>

      <Link href={listHref} className="text-xs text-muted-foreground hover:text-foreground">
        ← Back to journey steps
      </Link>
    </div>
  );
}
