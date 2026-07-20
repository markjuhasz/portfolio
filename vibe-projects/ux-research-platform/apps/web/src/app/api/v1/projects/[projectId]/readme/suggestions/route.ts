import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";

type RouteParams = {
  params: Promise<{ projectId: string }>;
};

export async function GET(
  _request: Request,
  { params }: RouteParams
) {
  const { projectId } = await params;

  const readme = await prisma.projectReadme.findUnique({
    where: { projectId },
    include: {
      suggestions: {
        orderBy: { createdAt: "desc" },
        take: 20
      }
    }
  });

  if (!readme) {
    return NextResponse.json(
      { error: "README not found for project" },
      { status: 404 }
    );
  }

  return NextResponse.json(readme.suggestions);
}

export async function POST(
  request: Request,
  { params }: RouteParams
) {
  const { projectId } = await params;

  const body = await request.json().catch(() => ({}));
  const {
    suggestedTitle,
    suggestedContentMarkdown,
    changeSummary,
    source = "manual",
    fromEntityType,
    fromEntityId
  }: {
    suggestedTitle?: string | null;
    suggestedContentMarkdown?: string;
    changeSummary?: string | null;
    source?: string;
    fromEntityType?: string | null;
    fromEntityId?: string | null;
  } = body;

  const project = await prisma.project.findUnique({
    where: { id: projectId }
  });

  if (!project) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const readme = await prisma.projectReadme.upsert({
    where: { projectId },
    update: {},
    create: { projectId }
  });

  const content =
    suggestedContentMarkdown && String(suggestedContentMarkdown).trim().length > 0
      ? String(suggestedContentMarkdown)
      : "# Suggestion\n\nNo content provided.";

  const suggestion = await prisma.projectReadmeSuggestion.create({
    data: {
      projectReadmeId: readme.id,
      suggestedTitle: suggestedTitle ?? null,
      suggestedContentMarkdown: content,
      changeSummary: changeSummary ?? null,
      status: "pending",
      source: source ?? "manual",
      fromEntityType: fromEntityType ?? null,
      fromEntityId: fromEntityId ?? null
    }
  });

  return NextResponse.json(suggestion, { status: 201 });
}
