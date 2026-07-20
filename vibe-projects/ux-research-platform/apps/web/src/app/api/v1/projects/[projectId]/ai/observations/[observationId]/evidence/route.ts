import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";
import { getObservationEvidence } from "@web/server/research-ai/services/observations";

type RouteParams = {
  params: Promise<{ projectId: string; observationId: string }>;
};

export async function GET(_request: Request, ctx: RouteParams) {
  const { projectId, observationId } = await ctx.params;
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true }
  });
  if (!project) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const result = await getObservationEvidence(prisma, projectId, observationId);
  if (!result.entity) {
    return NextResponse.json(
      { error: "Observation not found", warnings: result.warnings },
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
