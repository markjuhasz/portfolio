import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";

type RouteParams = {
  params: Promise<{ projectId: string }>;
};

export async function GET(_request: Request, { params }: RouteParams) {
  const { projectId } = await params;
  const documents = await prisma.projectDocument.findMany({
    where: { projectId },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      title: true,
      kind: true,
      status: true,
      createdAt: true,
      updatedAt: true,
      sourceSynthesisJobId: true,
      origin: true,
      creatorLabel: true,
      createdByUserId: true
    }
  });
  return NextResponse.json(documents);
}

export async function POST(request: Request, { params }: RouteParams) {
  const { projectId } = await params;
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true }
  });
  if (!project) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const titleRaw = body.title;
  const title =
    typeof titleRaw === "string" && titleRaw.trim().length > 0
      ? titleRaw.trim().slice(0, 500)
      : "Untitled executive memo";
  const contentMarkdown =
    typeof body.contentMarkdown === "string" ? body.contentMarkdown : "";
  const creatorLabel =
    typeof body.creatorLabel === "string" && body.creatorLabel.trim().length > 0
      ? body.creatorLabel.trim().slice(0, 200)
      : null;

  const doc = await prisma.projectDocument.create({
    data: {
      projectId,
      title,
      kind: "executive-manual",
      status: "completed",
      origin: "manual",
      creatorLabel,
      contentMarkdown:
        contentMarkdown.trim().length > 0
          ? contentMarkdown
          : "# Executive memo\n\n_Add findings and decisions below._\n"
    },
    select: {
      id: true,
      title: true,
      kind: true,
      origin: true,
      creatorLabel: true,
      contentMarkdown: true,
      createdAt: true,
      updatedAt: true
    }
  });

  return NextResponse.json(doc);
}
