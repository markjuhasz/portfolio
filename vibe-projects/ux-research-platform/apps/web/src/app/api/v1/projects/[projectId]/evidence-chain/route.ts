import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";
import {
  buildEvidenceChainForChunk,
  buildEvidenceChainForObservation,
  buildEvidenceChainForRecommendation
} from "@web/lib/evidence-chain-chat";

type RouteParams = {
  params: Promise<{ projectId: string }>;
};

export async function GET(request: Request, { params }: RouteParams) {
  const { projectId } = await params;
  const { searchParams } = new URL(request.url);
  const chunkId = searchParams.get("chunkId")?.trim() ?? "";
  const observationId = searchParams.get("observationId")?.trim() ?? "";
  const recommendationId = searchParams.get("recommendationId")?.trim() ?? "";

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true, organization: { select: { slug: true } } }
  });
  if (!project) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const spaceId = project.organization.slug;

  if (chunkId) {
    const data = await buildEvidenceChainForChunk(prisma, projectId, chunkId, spaceId);
    return NextResponse.json(data);
  }
  if (observationId) {
    const data = await buildEvidenceChainForObservation(
      prisma,
      projectId,
      observationId,
      spaceId
    );
    return NextResponse.json(data);
  }
  if (recommendationId) {
    const data = await buildEvidenceChainForRecommendation(
      prisma,
      projectId,
      recommendationId,
      spaceId
    );
    return NextResponse.json(data);
  }

  return NextResponse.json(
    { error: "Provide chunkId, observationId, or recommendationId query parameter" },
    { status: 400 }
  );
}
