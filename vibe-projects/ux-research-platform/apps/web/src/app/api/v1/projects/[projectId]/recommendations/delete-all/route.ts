import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";

type RouteParams = {
  params: Promise<{ projectId: string }>;
};

export async function POST(_request: Request, { params }: RouteParams) {
  const { projectId } = await params;

  const recs = await prisma.recommendation.findMany({
    where: { projectId },
    select: { id: true }
  });

  if (recs.length === 0) {
    return NextResponse.json({ ok: true, deleted: 0 });
  }

  const ids = recs.map(r => r.id);

  await prisma.$transaction([
    prisma.evidenceLink.deleteMany({
      where: {
        projectId,
        OR: [
          {
            toEntityType: { in: ["recommendation", "roadmap-item"] },
            toEntityId: { in: ids }
          },
          {
            fromEntityType: "recommendation",
            fromEntityId: { in: ids }
          }
        ]
      }
    }),
    prisma.recommendation.deleteMany({
      where: { projectId, id: { in: ids } }
    })
  ]);

  return NextResponse.json({ ok: true, deleted: ids.length });
}
