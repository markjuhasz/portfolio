import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";

type RouteParams = {
  params: Promise<{ projectId: string; observationId: string }>;
};

export async function DELETE(_request: Request, { params }: RouteParams) {
  const { projectId, observationId } = await params;

  const obs = await prisma.observation.findFirst({
    where: { id: observationId, projectId },
    select: { id: true }
  });
  if (!obs) {
    return NextResponse.json({ error: "Observation not found" }, { status: 404 });
  }

  await prisma.$transaction([
    prisma.evidenceLink.deleteMany({
      where: {
        projectId,
        OR: [
          { fromEntityType: "observation", fromEntityId: observationId },
          { toEntityType: "observation", toEntityId: observationId }
        ]
      }
    }),
    prisma.observation.delete({
      where: { id: observationId, projectId }
    })
  ]);

  return NextResponse.json({ ok: true });
}
