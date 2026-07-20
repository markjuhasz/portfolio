import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";

type RouteParams = {
  params: Promise<{ projectId: string }>;
};

export async function POST(_request: Request, { params }: RouteParams) {
  const { projectId } = await params;

  const [personas, steps, tasks, plans] = await Promise.all([
    prisma.persona.findMany({
      where: { projectId },
      select: { id: true }
    }),
    prisma.journeyStep.findMany({
      where: { projectId },
      select: { id: true }
    }),
    prisma.usabilityTask.findMany({
      where: { projectId },
      select: { id: true }
    }),
    prisma.researchPlan.findMany({
      where: { projectId },
      select: { id: true }
    })
  ]);

  const idByType: { type: string; id: string }[] = [
    ...personas.map(p => ({ type: "persona", id: p.id })),
    ...steps.map(s => ({ type: "journey-step", id: s.id })),
    ...tasks.map(t => ({ type: "usability-task", id: t.id })),
    ...plans.map(p => ({ type: "research-plan", id: p.id }))
  ];

  for (const { type, id } of idByType) {
    await prisma.evidenceLink.deleteMany({
      where: {
        projectId,
        toEntityType: type,
        toEntityId: id
      }
    });
  }

  await prisma.$transaction([
    prisma.persona.deleteMany({ where: { projectId } }),
    prisma.journeyStep.deleteMany({ where: { projectId } }),
    prisma.usabilityTask.deleteMany({ where: { projectId } }),
    prisma.researchPlan.deleteMany({ where: { projectId } })
  ]);

  return NextResponse.json({
    ok: true,
    deleted: idByType.length
  });
}
