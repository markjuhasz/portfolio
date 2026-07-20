import { notFound } from "next/navigation";
import { prisma } from "@web/lib/prisma";
import { DeleteEntityButton } from "@web/components/delete-entity-button";
import { SurveyDetailShell } from "@web/components/survey-detail-shell";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string; surveyId: string }>;
  searchParams: Promise<{ mode?: string }>;
};

function toRows(input: unknown): Record<string, string>[] {
  if (!Array.isArray(input)) return [];
  return input
    .filter(row => !!row && typeof row === "object" && !Array.isArray(row))
    .map(row => {
      const out: Record<string, string> = {};
      for (const [k, v] of Object.entries(row as Record<string, unknown>)) {
        out[k] = typeof v === "string" ? v : String(v ?? "");
      }
      return out;
    });
}

export default async function SurveyDetailPage({ params, searchParams }: PageParams) {
  const { spaceId, projectId, surveyId } = await params;
  const sp = await searchParams;
  const initialMode = sp?.mode === "edit" ? "edit" : "view";

  const [project, survey] = await Promise.all([
    prisma.project.findUnique({
      where: { id: projectId },
      select: { id: true, name: true }
    }),
    prisma.surveyInstance.findFirst({
      where: { id: surveyId, projectId },
      include: { template: { select: { id: true, name: true } } }
    })
  ]);
  if (!project || !survey) return notFound();

  const rows = toRows(survey.responses);
  const surveysListHref = `/spaces/${spaceId}/projects/${projectId}/collecting/evidence/surveys`;

  return (
    <div className="flex flex-1 flex-col gap-4">
      <header className="space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">
            Use <span className="font-medium text-foreground">View</span> for aggregates and evidence,
            or <span className="font-medium text-foreground">Edit</span> to change responses.
            Deleting removes the whole survey.
          </p>
          <DeleteEntityButton
            action={`/api/v1/projects/${projectId}/surveys/instances/${survey.id}`}
            label="Delete survey"
            confirmMessage="Delete this survey and all stored responses?"
            redirectTo={surveysListHref}
          />
        </div>
      </header>

      <SurveyDetailShell
        projectId={projectId}
        initialMode={initialMode}
        survey={{
          id: survey.id,
          name: survey.name,
          sourceFileName: survey.sourceFileName,
          templateName: survey.template?.name ?? null,
          updatedAtIso: survey.updatedAt.toISOString(),
          closesAtIso: survey.closesAt?.toISOString() ?? null
        }}
        initialRows={rows}
        backHref={surveysListHref}
      />
    </div>
  );
}
