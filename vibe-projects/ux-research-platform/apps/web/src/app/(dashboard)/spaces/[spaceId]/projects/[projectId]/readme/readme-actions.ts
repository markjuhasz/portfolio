"use server";

import { prisma } from "@web/lib/prisma";
import { revalidatePath } from "next/cache";

export async function acceptReadmeSuggestion(formData: FormData) {
  const projectId = formData.get("projectId") as string;
  const suggestionId = formData.get("suggestionId") as string;
  const spaceId = formData.get("spaceId") as string;
  if (!projectId || !suggestionId || !spaceId) return;

  const suggestion = await prisma.projectReadmeSuggestion.findFirst({
    where: { id: suggestionId, readme: { projectId } }
  });
  if (!suggestion || suggestion.status !== "pending") return;

  const project = await prisma.project.findUnique({
    where: { id: projectId }
  });
  if (!project) return;

  const existingRevisionsCount = await prisma.projectReadmeRevision.count({
    where: { projectReadmeId: suggestion.projectReadmeId }
  });

  await prisma.$transaction(async tx => {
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
  });

  revalidatePath(`/spaces/${spaceId}/projects/${projectId}/readme`);
}

export async function rejectReadmeSuggestion(formData: FormData) {
  const projectId = formData.get("projectId") as string;
  const suggestionId = formData.get("suggestionId") as string;
  const spaceId = formData.get("spaceId") as string;
  if (!projectId || !suggestionId || !spaceId) return;

  const suggestion = await prisma.projectReadmeSuggestion.findFirst({
    where: { id: suggestionId, readme: { projectId } }
  });
  if (!suggestion || suggestion.status !== "pending") return;

  await prisma.projectReadmeSuggestion.update({
    where: { id: suggestionId },
    data: { status: "rejected" }
  });

  revalidatePath(`/spaces/${spaceId}/projects/${projectId}/readme`);
}

export async function createSampleReadmeSuggestion(formData: FormData) {
  const projectId = formData.get("projectId") as string;
  const spaceId = formData.get("spaceId") as string;
  if (!projectId || !spaceId) return;

  const readme = await prisma.projectReadme.upsert({
    where: { projectId },
    update: {},
    create: { projectId }
  });

  await prisma.projectReadmeSuggestion.create({
    data: {
      projectReadmeId: readme.id,
      suggestedTitle: null,
      suggestedContentMarkdown:
        "# Suggested section\n\nThis is a **sample suggestion**. Accept it to add this as a new revision.",
      changeSummary: "Add sample section (demo)",
      status: "pending",
      source: "manual",
      fromEntityType: null,
      fromEntityId: null
    }
  });

  revalidatePath(`/spaces/${spaceId}/projects/${projectId}/readme`);
}
