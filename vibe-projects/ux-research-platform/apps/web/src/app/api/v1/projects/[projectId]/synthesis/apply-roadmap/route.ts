import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";
import {
  getCandidateRecommendations,
  getCandidateRoadmapItems,
  uxReportItemDraftKey
} from "@web/lib/synthesis";

type RouteParams = {
  params: Promise<{ projectId: string }>;
};

export async function POST(request: Request, { params }: RouteParams) {
  const { projectId } = await params;

  const contentType = request.headers.get("content-type") ?? "";
  const isForm =
    contentType.includes("application/x-www-form-urlencoded") ||
    contentType.includes("multipart/form-data");
  const form = isForm ? await request.formData().catch(() => null) : null;

  if (!form) {
    return NextResponse.json({ error: "Invalid form data" }, { status: 400 });
  }

  const spaceId = (form.get("spaceId") as string | null) ?? "";
  const synthesisJobId = (form.get("synthesisJobId") as string | null) ?? "";

  if (!synthesisJobId) {
    return NextResponse.json({ error: "Missing synthesisJobId" }, { status: 400 });
  }

  const job = await prisma.synthesisJob.findUnique({
    where: { id: synthesisJobId }
  });

  if (!job || job.projectId !== projectId) {
    return NextResponse.json(
      { error: "Synthesis job not found for this project" },
      { status: 404 }
    );
  }

  const saveAsRecommendations =
    job.outputType === "recommendations" ||
    (job.outputType === "roadmap" && job.task === "create-roadmap-recommendations");

  const saveAsRoadmap =
    job.outputType === "roadmap" &&
    job.task !== "create-roadmap-recommendations" &&
    job.task !== "create-recommendations";

  if (!saveAsRecommendations && !saveAsRoadmap) {
    return NextResponse.json(
      { error: "Synthesis job does not contain roadmap or recommendation output" },
      { status: 400 }
    );
  }

  const items = saveAsRecommendations
    ? getCandidateRecommendations(
        job.outputType,
        job.outputData,
        job.rawOutput,
        job.task
      )
    : getCandidateRoadmapItems(job.outputType, job.outputData, job.rawOutput, job.task);

  if (items.length === 0) {
    return NextResponse.json(
      { error: "No items found in synthesis output" },
      { status: 400 }
    );
  }

  const selectedIds = new Set(form.getAll("roadmapDraftIds").map(v => String(v)));

  for (const [index, candidate] of items.entries()) {
    if (!candidate || typeof candidate !== "object") continue;
    const key = uxReportItemDraftKey(candidate.id, index, "roadmap");
    if (selectedIds.size > 0 && !selectedIds.has(key)) continue;

    const title =
      typeof candidate.title === "string"
        ? candidate.title.trim()
        : typeof candidate.id === "string"
          ? candidate.id.trim().replace(/[-_]/g, " ")
          : "";
    const description =
      typeof candidate.description === "string"
        ? candidate.description.trim()
        : "";
    const status =
      typeof candidate.status === "string" && candidate.status.trim()
        ? candidate.status.trim()
        : "backlog";

    if (!title && !description) continue;

    if (saveAsRecommendations) {
      await prisma.recommendation.create({
        data: {
          projectId,
          title: title || "Recommendation",
          description: description || null,
          status,
          sourceObservationIds: [],
          sourceSynthesisJobId: job.id
        }
      });
    } else {
      await prisma.roadmapItem.create({
        data: {
          projectId,
          title: title || "Roadmap item",
          description: description || null,
          status
        }
      });
    }
  }

  const url = new URL(request.url);
  const targetPath = saveAsRecommendations
    ? `${url.origin}/spaces/${spaceId}/projects/${projectId}/outcomes/recommendations`
    : `${url.origin}/spaces/${spaceId}/projects/${projectId}/roadmap`;
  return NextResponse.redirect(targetPath, 303);
}
