import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";

type RouteParams = {
  params: Promise<{ projectId: string }>;
};

export async function GET(_request: Request, { params }: RouteParams) {
  const { projectId } = await params;
  const [codes, assignments, chunks] = await Promise.all([
    prisma.code.findMany({
      where: { projectId },
      select: { id: true, label: true, description: true, codebookId: true }
    }),
    prisma.chunkCodeAssignment.findMany({
      where: { chunk: { projectId } },
      include: { chunk: { select: { pipelineType: true, method: true, participantId: true } } }
    }),
    prisma.analysisChunk.count({ where: { projectId } })
  ]);

  const byCode = new Map<
    string,
    {
      count: number;
      byPipeline: Record<string, number>;
      byMethod: Record<string, number>;
      byParticipant: Record<string, number>;
    }
  >();

  for (const a of assignments) {
    const cur = byCode.get(a.codeId) ?? {
      count: 0,
      byPipeline: {},
      byMethod: {},
      byParticipant: {}
    };
    cur.count += 1;
    const pipeline = a.chunk.pipelineType ?? "unknown";
    const method = a.chunk.method ?? "unknown";
    const participant = a.chunk.participantId ?? "unknown";
    cur.byPipeline[pipeline] = (cur.byPipeline[pipeline] ?? 0) + 1;
    cur.byMethod[method] = (cur.byMethod[method] ?? 0) + 1;
    cur.byParticipant[participant] = (cur.byParticipant[participant] ?? 0) + 1;
    byCode.set(a.codeId, cur);
  }

  return NextResponse.json({
    totalChunks: chunks,
    usage: codes.map(c => {
      const s = byCode.get(c.id);
      return {
        codeId: c.id,
        label: c.label,
        description: c.description,
        codebookId: c.codebookId,
        assignmentCount: s?.count ?? 0,
        byPipeline: s?.byPipeline ?? {},
        byMethod: s?.byMethod ?? {},
        byParticipant: s?.byParticipant ?? {}
      };
    })
  });
}
