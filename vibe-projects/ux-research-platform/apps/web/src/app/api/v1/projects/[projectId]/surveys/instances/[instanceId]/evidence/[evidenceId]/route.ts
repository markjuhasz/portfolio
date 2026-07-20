import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";

type RouteParams = {
  params: Promise<{ projectId: string; instanceId: string; evidenceId: string }>;
};

export async function DELETE(_request: Request, { params }: RouteParams) {
  const { projectId, instanceId, evidenceId } = await params;

  const row = await prisma.surveyEvidence.findFirst({
    where: { id: evidenceId, projectId, surveyInstanceId: instanceId },
    include: { surveyInstance: { select: { name: true } } }
  });
  if (!row) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const linkOr = [
    {
      fromEntityType: "survey-aggregate" as const,
      fromEntityId: evidenceId,
      toEntityType: "observation" as const
    },
    {
      fromEntityType: "survey-response" as const,
      fromEntityId: evidenceId,
      toEntityType: "observation" as const
    },
    {
      fromEntityType: "observation" as const,
      toEntityType: "survey-aggregate" as const,
      toEntityId: evidenceId
    },
    {
      fromEntityType: "observation" as const,
      toEntityType: "survey-response" as const,
      toEntityId: evidenceId
    }
  ];

  await prisma.$transaction([
    prisma.evidenceLink.deleteMany({
      where: { projectId, OR: linkOr }
    }),
    prisma.surveyEvidence.delete({ where: { id: evidenceId } })
  ]);

  const preview =
    row.answerText.length > 80 ? `${row.answerText.slice(0, 80)}…` : row.answerText;
  const summary = `Removed survey evidence: ${row.surveyInstance.name} — ${row.questionKey}: ${preview || "(empty)"}`;
  await prisma.projectActivity.create({
    data: {
      projectId,
      kind: "survey_evidence_unpromoted",
      entityType: "survey-evidence",
      entityId: evidenceId,
      summary: summary.slice(0, 512)
    }
  });

  return NextResponse.json({ ok: true });
}
