import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";
import { recomputeCodeCooccurrenceStats } from "@web/lib/coding-analytics";

type RouteParams = {
  params: Promise<{ projectId: string }>;
};

export async function GET(request: Request, { params }: RouteParams) {
  const { projectId } = await params;
  const { searchParams } = new URL(request.url);
  const codeId = searchParams.get("codeId")?.trim() ?? "";
  const limit = Number.parseInt(searchParams.get("limit") ?? "25", 10);
  const shouldRecompute = searchParams.get("recompute") === "1";

  if (shouldRecompute) {
    await recomputeCodeCooccurrenceStats(prisma, projectId);
  }

  const rows = await prisma.codeCooccurrenceStat.findMany({
    where: {
      projectId,
      ...(codeId
        ? {
            OR: [{ codeAId: codeId }, { codeBId: codeId }]
          }
        : {})
    },
    include: {
      codeA: { select: { id: true, label: true } },
      codeB: { select: { id: true, label: true } }
    },
    orderBy: [{ chunkCount: "desc" }],
    take: Number.isFinite(limit) && limit > 0 ? Math.min(limit, 200) : 25
  });

  return NextResponse.json({
    pairs: rows.map(r => ({
      codeAId: r.codeAId,
      codeALabel: r.codeA.label,
      codeBId: r.codeBId,
      codeBLabel: r.codeB.label,
      chunkCount: r.chunkCount,
      normalizedScore: r.normalizedScore,
      byPipeline: r.byPipeline,
      byMethod: r.byMethod,
      byParticipant: r.byParticipant
    }))
  });
}
