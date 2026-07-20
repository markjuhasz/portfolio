import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";

type RouteParams = {
  params: Promise<{ projectId: string; manualEvidenceId: string }>;
};

export async function DELETE(_request: Request, { params }: RouteParams) {
  const { projectId, manualEvidenceId } = await params;

  const row = await prisma.manualEvidence.findFirst({
    where: { id: manualEvidenceId, projectId },
    select: { id: true }
  });
  if (!row) {
    return NextResponse.json({ error: "Manual evidence not found" }, { status: 404 });
  }

  await prisma.$transaction([
    prisma.evidenceLink.deleteMany({
      where: {
        projectId,
        OR: [
          { fromEntityType: "manual-evidence", fromEntityId: manualEvidenceId },
          { toEntityType: "manual-evidence", toEntityId: manualEvidenceId }
        ]
      }
    }),
    prisma.manualEvidence.delete({ where: { id: manualEvidenceId } })
  ]);

  return NextResponse.json({ ok: true });
}
