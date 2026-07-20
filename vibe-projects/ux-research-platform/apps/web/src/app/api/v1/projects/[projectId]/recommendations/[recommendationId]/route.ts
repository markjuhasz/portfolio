import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";

type RouteParams = {
  params: Promise<{ projectId: string; recommendationId: string }>;
};

export async function DELETE(_request: Request, { params }: RouteParams) {
  const { projectId, recommendationId } = await params;

  const rec = await prisma.recommendation.findFirst({
    where: { id: recommendationId, projectId },
    select: { id: true }
  });
  if (!rec) {
    return NextResponse.json({ error: "Recommendation not found" }, { status: 404 });
  }

  await prisma.$transaction([
    prisma.evidenceLink.deleteMany({
      where: {
        projectId,
        OR: [
          {
            toEntityType: { in: ["recommendation", "roadmap-item"] },
            toEntityId: recommendationId
          },
          {
            fromEntityType: "recommendation",
            fromEntityId: recommendationId
          }
        ]
      }
    }),
    prisma.recommendation.delete({
      where: { id: recommendationId, projectId }
    })
  ]);

  return NextResponse.json({ ok: true });
}
