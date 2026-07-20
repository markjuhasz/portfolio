import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";
import { getRecommendationChain } from "@web/server/research-ai/services/recommendations";

type RouteParams = {
  params: Promise<{ projectId: string; recommendationId: string }>;
};

export async function GET(_request: Request, ctx: RouteParams) {
  const { projectId, recommendationId } = await ctx.params;
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true }
  });
  if (!project) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const result = await getRecommendationChain(prisma, projectId, recommendationId);
  if (!result.entity) {
    return NextResponse.json(
      { error: "Recommendation not found", warnings: result.warnings },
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
