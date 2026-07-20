import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";

type RouteParams = {
  params: Promise<{ projectId: string; highlightId: string }>;
};

export async function DELETE(_request: Request, { params }: RouteParams) {
  const { projectId, highlightId } = await params;

  const row = await prisma.highlight.findFirst({
    where: { id: highlightId, projectId },
    select: { id: true }
  });
  if (!row) {
    return NextResponse.json({ error: "Highlight not found" }, { status: 404 });
  }

  await prisma.$transaction([
    prisma.observationHighlight.deleteMany({
      where: { highlightId }
    }),
    prisma.evidenceLink.deleteMany({
      where: {
        projectId,
        OR: [
          { fromEntityType: "highlight", fromEntityId: highlightId },
          { toEntityType: "highlight", toEntityId: highlightId }
        ]
      }
    }),
    prisma.highlight.delete({ where: { id: highlightId } })
  ]);

  return NextResponse.json({ ok: true });
}
