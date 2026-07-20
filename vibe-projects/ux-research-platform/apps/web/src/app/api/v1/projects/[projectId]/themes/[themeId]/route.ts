import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";

type RouteParams = {
  params: Promise<{ projectId: string; themeId: string }>;
};

export async function DELETE(_request: Request, { params }: RouteParams) {
  const { projectId, themeId } = await params;

  const theme = await prisma.theme.findFirst({
    where: { id: themeId, projectId },
    select: { id: true }
  });
  if (!theme) {
    return NextResponse.json({ error: "Theme not found" }, { status: 404 });
  }

  await prisma.$transaction([
    prisma.evidenceLink.deleteMany({
      where: {
        projectId,
        OR: [
          { fromEntityType: "theme", fromEntityId: themeId },
          { toEntityType: "theme", toEntityId: themeId }
        ]
      }
    }),
    prisma.theme.delete({
      where: { id: themeId, projectId }
    })
  ]);

  return NextResponse.json({ ok: true });
}
