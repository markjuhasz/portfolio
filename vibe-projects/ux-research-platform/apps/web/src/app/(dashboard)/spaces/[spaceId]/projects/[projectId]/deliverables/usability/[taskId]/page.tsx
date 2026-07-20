import Link from "next/link";
import { prisma } from "@web/lib/prisma";
import { DeliverableQuotePanel } from "../../deliverable-quote-panel";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string; taskId: string }>;
};

export default async function UsabilityTaskDetailPage({ params }: PageParams) {
  const { spaceId, projectId, taskId } = await params;

  const [project, task] = await Promise.all([
    prisma.project.findUnique({
      where: { id: projectId },
      select: { id: true, name: true }
    }),
    prisma.usabilityTask.findUnique({ where: { id: taskId } })
  ]);

  if (!project || !task || task.projectId !== projectId) {
    return null;
  }

  const evidenceLinks = await prisma.evidenceLink.findMany({
    where: {
      projectId,
      toEntityType: "usability-task",
      toEntityId: taskId,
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
  const listHref = `/spaces/${spaceId}/projects/${projectId}/library/usability-tasks`;
  const revalidatePath = `${deliverablesBase}/usability/${taskId}`;

  return (
    <div className="flex flex-1 flex-col gap-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          {task.name}
        </h1>
      </header>

      <div className="grid gap-6 md:grid-cols-3">
        <section className="md:col-span-2 space-y-4 text-sm text-foreground">
          {task.scenario && (
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Scenario
              </h2>
              <p className="mt-2 whitespace-pre-wrap text-foreground/90">
                {task.scenario}
              </p>
            </div>
          )}
          {task.successCriteria && (
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Success criteria
              </h2>
              <p className="mt-2 whitespace-pre-wrap text-foreground/90">
                {task.successCriteria}
              </p>
            </div>
          )}
          {task.metricsNote && (
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Metrics
              </h2>
              <p className="mt-2 whitespace-pre-wrap text-foreground/90">
                {task.metricsNote}
              </p>
            </div>
          )}
        </section>
        <DeliverableQuotePanel
          spaceId={spaceId}
          projectId={projectId}
          toEntityType="usability-task"
          toEntityId={taskId}
          revalidatePath={revalidatePath}
          linkedHighlights={linkedHighlights.map(mapRow)}
          allProjectHighlights={allProjectHighlights.map(mapRow)}
          panelTitle="Link quotes to this usability task"
        />
      </div>

      <Link href={listHref} className="text-xs text-muted-foreground hover:text-foreground">
        ← Back to usability tasks
      </Link>
    </div>
  );
}
