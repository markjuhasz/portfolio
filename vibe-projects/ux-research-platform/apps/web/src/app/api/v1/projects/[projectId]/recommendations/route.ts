import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";

type RouteParams = {
  params: Promise<{ projectId: string }>;
};

async function linkObservationsToRecommendation(
  projectId: string,
  recommendationId: string,
  observationIds: string[]
): Promise<void> {
  const unique = [...new Set(observationIds.filter(Boolean))];
  for (const obsId of unique) {
    const obs = await prisma.observation.findFirst({
      where: { id: obsId, projectId },
      select: { id: true }
    });
    if (!obs) continue;
    const exists = await prisma.evidenceLink.findFirst({
      where: {
        projectId,
        fromEntityType: "observation",
        fromEntityId: obsId,
        toEntityType: "recommendation",
        toEntityId: recommendationId
      }
    });
    if (exists) continue;
    await prisma.evidenceLink.create({
      data: {
        projectId,
        fromEntityType: "observation",
        fromEntityId: obsId,
        toEntityType: "recommendation",
        toEntityId: recommendationId,
        relationshipType: "supports",
        sourceMethod: "manual",
        polarity: "PROVES",
        weight: 1
      }
    });
  }
}

export async function POST(request: Request, { params }: RouteParams) {
  const { projectId } = await params;
  const body = (await request.json().catch(() => null)) as {
    title?: unknown;
    description?: unknown;
    status?: unknown;
    priority?: unknown;
    effort?: unknown;
    observationIds?: unknown;
  } | null;

  const title = typeof body?.title === "string" ? body.title.trim() : "";
  const description =
    typeof body?.description === "string" && body.description.trim()
      ? body.description.trim().slice(0, 8000)
      : null;
  const status =
    typeof body?.status === "string" && body.status.trim()
      ? body.status.trim().slice(0, 50)
      : "backlog";
  const priority =
    typeof body?.priority === "string" && body.priority.trim()
      ? body.priority.trim().slice(0, 50)
      : null;
  const effort =
    typeof body?.effort === "string" && body.effort.trim() ? body.effort.trim().slice(0, 50) : null;

  const obsIds = Array.isArray(body?.observationIds)
    ? body!.observationIds!.filter((x): x is string => typeof x === "string" && x.length > 0)
    : [];

  if (!title) {
    return NextResponse.json({ error: "title is required" }, { status: 400 });
  }

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true }
  });
  if (!project) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const created = await prisma.recommendation.create({
    data: {
      projectId,
      title: title.slice(0, 500),
      description,
      status,
      priority,
      effort,
      ...(obsIds.length > 0 ? { sourceObservationIds: obsIds } : {})
    },
    select: {
      id: true,
      title: true,
      description: true,
      status: true,
      priority: true,
      effort: true
    }
  });

  if (obsIds.length > 0) {
    await linkObservationsToRecommendation(projectId, created.id, obsIds);
  }

  return NextResponse.json({ recommendation: created }, { status: 201 });
}
