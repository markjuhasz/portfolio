import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";

type RouteParams = {
  params: Promise<{ projectId: string }>;
};

export async function POST(_request: Request, { params }: RouteParams) {
  const { projectId } = await params;

  const themes = await prisma.theme.findMany({
    where: { projectId },
    select: { id: true }
  });

  if (themes.length === 0) {
    return NextResponse.json({ ok: true, deleted: 0 });
  }

  const themeIds = themes.map(t => t.id);

  await prisma.$transaction([
    prisma.evidenceLink.deleteMany({
      where: {
        projectId,
        OR: [
          {
            fromEntityType: "theme",
            fromEntityId: { in: themeIds }
          },
          {
            toEntityType: "theme",
            toEntityId: { in: themeIds }
          }
        ]
      }
    }),
    prisma.theme.deleteMany({
      where: {
        projectId,
        id: { in: themeIds }
      }
    })
  ]);

  return NextResponse.json({ ok: true, deleted: themeIds.length });
}

