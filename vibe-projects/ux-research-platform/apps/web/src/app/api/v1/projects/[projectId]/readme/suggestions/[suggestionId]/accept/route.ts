import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";

type RouteParams = {
  params: Promise<{ projectId: string; suggestionId: string }>;
};

export async function POST(
  _request: Request,
  { params }: RouteParams
) {
  const { projectId, suggestionId } = await params;

  const suggestion = await prisma.projectReadmeSuggestion.findFirst({
    where: {
      id: suggestionId,
      readme: { projectId }
    }
  });

  if (!suggestion || suggestion.status !== "pending") {
    return NextResponse.json(
      { error: "Suggestion not found or already applied" },
      { status: 404 }
    );
  }

  const project = await prisma.project.findUnique({
    where: { id: projectId }
  });
  if (!project) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const existingRevisionsCount = await prisma.projectReadmeRevision.count({
    where: { projectReadmeId: suggestion.projectReadmeId }
  });

  const revision = await prisma.$transaction(async tx => {
    const rev = await tx.projectReadmeRevision.create({
      data: {
        projectReadmeId: suggestion.projectReadmeId,
        versionNumber: existingRevisionsCount + 1,
        title: suggestion.suggestedTitle ?? project.name,
        contentMarkdown: suggestion.suggestedContentMarkdown,
        changeSummary: suggestion.changeSummary,
        source: suggestion.source
      }
    });
    await tx.projectReadmeSuggestion.update({
      where: { id: suggestionId },
      data: { status: "accepted" }
    });
    await tx.projectReadme.update({
      where: { id: suggestion.projectReadmeId },
      data: { currentRevisionId: rev.id }
    });
    return rev;
  });

  return NextResponse.json({ revision, suggestionId });
}
