import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";

type RouteParams = {
  params: Promise<{ projectId: string }>;
};

export async function POST(_request: Request, { params }: RouteParams) {
  const { projectId } = await params;

  const observations = await prisma.observation.findMany({
    where: { projectId },
    select: { id: true }
  });

  if (observations.length === 0) {
    return NextResponse.json({ ok: true, deleted: 0 });
  }

  const ids = observations.map(o => o.id);

  await prisma.$transaction([
    prisma.evidenceLink.deleteMany({
      where: {
        projectId,
        OR: [
          { fromEntityType: "observation", fromEntityId: { in: ids } },
          { toEntityType: "observation", toEntityId: { in: ids } }
        ]
      }
    }),
    prisma.observation.deleteMany({
      where: { projectId, id: { in: ids } }
    })
  ]);

  return NextResponse.json({ ok: true, deleted: ids.length });
}
