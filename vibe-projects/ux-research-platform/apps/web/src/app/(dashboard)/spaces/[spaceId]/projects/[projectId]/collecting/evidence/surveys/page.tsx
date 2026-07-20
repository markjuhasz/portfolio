import { prisma } from "@web/lib/prisma";
import { SurveyWorkspace } from "@web/components/survey-workspace";
import { surveyStatsFromResponses } from "@web/lib/surveys";

export const dynamic = "force-dynamic";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string }>;
};

export default async function CollectingEvidenceSurveysPage({ params }: PageParams) {
  const { spaceId, projectId } = await params;
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true, name: true }
  });
  if (!project) return null;

  const [templates, instances] = await Promise.all([
    prisma.surveyTemplate.findMany({
      where: { OR: [{ projectId }, { projectId: null }] },
      orderBy: [{ projectId: "desc" }, { updatedAt: "desc" }]
    }),
    prisma.surveyInstance.findMany({
      where: { projectId },
      include: { template: { select: { id: true, name: true } } },
      orderBy: { updatedAt: "desc" }
    })
  ]);

  return (
    <div className="flex flex-1 flex-col gap-4">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          Evidence · Surveys
        </h1>
        <p className="text-sm text-muted-foreground">
          Upload survey CSV files, create manual responses, and browse existing survey instances.
        </p>
      </header>
      <SurveyWorkspace
        spaceId={spaceId}
        projectId={projectId}
        initialTemplates={templates}
        initialInstances={instances.map(i => ({
          ...i,
          responses: (Array.isArray(i.responses) ? i.responses : [])
            .filter(row => !!row && typeof row === "object" && !Array.isArray(row))
            .map(row => {
              const out: Record<string, string> = {};
              for (const [k, v] of Object.entries(row as Record<string, unknown>)) {
                out[k] = typeof v === "string" ? v : String(v ?? "");
              }
              return out;
            }),
          stats: surveyStatsFromResponses(i.responses)
        }))}
      />
    </div>
  );
}
