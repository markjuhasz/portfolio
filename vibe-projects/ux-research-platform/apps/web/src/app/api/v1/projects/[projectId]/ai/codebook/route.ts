import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";
import { getCodebookForProject } from "@web/server/research-ai/services/codes";

type RouteParams = { params: Promise<{ projectId: string }> };

export async function GET(request: Request, ctx: RouteParams) {
  const { projectId } = await ctx.params;
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true }
  });
  if (!project) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const url = new URL(request.url);
  const codebookId = url.searchParams.get("codebookId")?.trim() ?? undefined;
  const result = await getCodebookForProject(prisma, projectId, codebookId);
  if (!result.entity) {
    return NextResponse.json(
      { error: "Codebook not found", warnings: result.warnings },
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
