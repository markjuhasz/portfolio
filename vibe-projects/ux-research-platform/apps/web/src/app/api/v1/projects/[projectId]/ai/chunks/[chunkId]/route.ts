import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";
import { getChunkById } from "@web/server/research-ai/services/chunks";

type RouteParams = { params: Promise<{ projectId: string; chunkId: string }> };

export async function GET(_request: Request, ctx: RouteParams) {
  const { projectId, chunkId } = await ctx.params;
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true }
  });
  if (!project) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const result = await getChunkById(prisma, projectId, chunkId);
  if (!result.entity) {
    return NextResponse.json(
      { error: "Chunk not found", warnings: result.warnings },
      { status: 404 }
    );
  }

  return NextResponse.json({
    entity: result.entity,
    linkedSources: result.linkedSources,
    provenance: [],
    display: {},
    warnings: result.warnings
  });
}
