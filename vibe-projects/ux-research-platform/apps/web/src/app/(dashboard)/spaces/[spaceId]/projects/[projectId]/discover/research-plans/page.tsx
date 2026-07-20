import Link from "next/link";
import { notFound } from "next/navigation";

import {
  getProjectArtefactMeta,
  getResearchPlansForProject,
  jsonStringList
} from "@web/lib/project-artefact-queries";

export const dynamic = "force-dynamic";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string }>;
};

export default async function ResearchPlansPage({ params }: PageParams) {
  const { spaceId, projectId } = await params;

  const project = await getProjectArtefactMeta(projectId);
  if (!project) {
    notFound();
  }

  const allPlans = await getResearchPlansForProject(projectId);
  const projBase = `/spaces/${spaceId}/projects/${projectId}`;
  const detailBase = `${projBase}/deliverables`;

  return (
    <div className="flex flex-1 flex-col gap-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          Research Plans
        </h1>
        <p className="text-sm text-muted-foreground">
          Saved from synthesis (UX research report). Evidence quotes are linked on
          each plan.
        </p>
      </header>

      <section className="space-y-3">
        {allPlans.length > 0 ? (
          <div className="space-y-2">
            {allPlans.map((plan, idx) => (
              <Link
                key={plan.id}
                href={`${detailBase}/plans/${plan.id}`}
                className="block rounded-md border border-border/40 bg-card/40 p-4 text-sm hover:bg-muted/80"
              >
                <div className="font-medium text-foreground">
                  {idx === 0 ? "Latest" : "Earlier"} ·{" "}
                  {plan.createdAt.toISOString().slice(0, 10)}
                </div>
                <div className="mt-1 text-[11px] text-muted-foreground">
                  {jsonStringList(plan.primaryQuestions).length} research questions ·{" "}
                  {jsonStringList(plan.usabilityObjectives).length} usability objectives
                </div>
              </Link>
            ))}
          </div>
        ) : (
          <div className="rounded-md border border-border/40 bg-card/40 px-4 py-6 text-xs text-muted-foreground">
            No research plan saved yet. Run a UX research report in Synthesis and
            choose &quot;Save to project&quot;.
          </div>
        )}
      </section>
    </div>
  );
}
