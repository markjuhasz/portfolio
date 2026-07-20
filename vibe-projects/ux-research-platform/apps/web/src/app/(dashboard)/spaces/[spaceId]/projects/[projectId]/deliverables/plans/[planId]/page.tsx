import Link from "next/link";
import { prisma } from "@web/lib/prisma";
import { DeliverableQuotePanel } from "../../deliverable-quote-panel";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string; planId: string }>;
};

function jsonStringList(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return v.filter((x): x is string => typeof x === "string");
}

export default async function ResearchPlanDetailPage({ params }: PageParams) {
  const { spaceId, projectId, planId } = await params;

  const [project, plan] = await Promise.all([
    prisma.project.findUnique({
      where: { id: projectId },
      select: { id: true, name: true }
    }),
    prisma.researchPlan.findUnique({ where: { id: planId } })
  ]);

  if (!project || !plan || plan.projectId !== projectId) {
    return null;
  }

  const evidenceLinks = await prisma.evidenceLink.findMany({
    where: {
      projectId,
      toEntityType: "research-plan",
      toEntityId: planId,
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
  const listHref = `/spaces/${spaceId}/projects/${projectId}/discover/research-plans`;
  const revalidatePath = `${deliverablesBase}/plans/${planId}`;

  const questions = jsonStringList(plan.primaryQuestions);
  const objectives = jsonStringList(plan.usabilityObjectives);

  return (
    <div className="flex flex-1 flex-col gap-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          Research plan
        </h1>
        <p className="text-xs text-muted-foreground">
          Saved {plan.createdAt.toISOString().slice(0, 10)}
        </p>
      </header>

      <div className="grid gap-6 md:grid-cols-3">
        <section className="md:col-span-2 space-y-4 text-sm text-foreground">
          {questions.length > 0 && (
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Primary questions
              </h2>
              <ul className="mt-2 list-inside list-disc space-y-1 text-foreground/90">
                {questions.map((q, i) => (
                  <li key={i}>{q}</li>
                ))}
              </ul>
            </div>
          )}
          {plan.methodsNote && (
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Methods
              </h2>
              <p className="mt-2 whitespace-pre-wrap text-foreground/90">
                {plan.methodsNote}
              </p>
            </div>
          )}
          {plan.participantNote && (
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Participants
              </h2>
              <p className="mt-2 whitespace-pre-wrap text-foreground/90">
                {plan.participantNote}
              </p>
            </div>
          )}
          {plan.accessibilityNote && (
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Accessibility
              </h2>
              <p className="mt-2 whitespace-pre-wrap text-foreground/90">
                {plan.accessibilityNote}
              </p>
            </div>
          )}
          {objectives.length > 0 && (
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Usability objectives
              </h2>
              <ul className="mt-2 list-inside list-disc space-y-1 text-foreground/90">
                {objectives.map((o, i) => (
                  <li key={i}>{o}</li>
                ))}
              </ul>
            </div>
          )}
        </section>
        <DeliverableQuotePanel
          spaceId={spaceId}
          projectId={projectId}
          toEntityType="research-plan"
          toEntityId={planId}
          revalidatePath={revalidatePath}
          linkedHighlights={linkedHighlights.map(mapRow)}
          allProjectHighlights={allProjectHighlights.map(mapRow)}
          panelTitle="Link quotes to this research plan"
        />
      </div>

      <Link href={listHref} className="text-xs text-muted-foreground hover:text-foreground">
        ← Back to research plans
      </Link>
    </div>
  );
}
