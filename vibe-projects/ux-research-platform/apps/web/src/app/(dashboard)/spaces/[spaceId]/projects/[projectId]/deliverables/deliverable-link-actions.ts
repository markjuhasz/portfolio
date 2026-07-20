"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@web/lib/prisma";

export type DeliverableEvidenceTargetType =
  | "persona"
  | "journey-step"
  | "usability-task"
  | "research-plan";

async function ensureDeliverable(
  projectId: string,
  toEntityType: string,
  toEntityId: string
) {
  switch (toEntityType) {
    case "persona":
      return prisma.persona.findFirstOrThrow({
        where: { id: toEntityId, projectId }
      });
    case "journey-step":
      return prisma.journeyStep.findFirstOrThrow({
        where: { id: toEntityId, projectId }
      });
    case "usability-task":
      return prisma.usabilityTask.findFirstOrThrow({
        where: { id: toEntityId, projectId }
      });
    case "research-plan":
      return prisma.researchPlan.findFirstOrThrow({
        where: { id: toEntityId, projectId }
      });
    default:
      throw new Error(`Unknown deliverable type: ${toEntityType}`);
  }
}

async function createEvidenceLinksSafe(
  projectId: string,
  links: {
    fromEntityType: string;
    fromEntityId: string;
    toEntityType: string;
    toEntityId: string;
    relationshipType: string;
    sourceMethod: string;
  }[]
) {
  for (const link of links) {
    const exists = await prisma.evidenceLink.findFirst({
      where: {
        projectId,
        fromEntityType: link.fromEntityType,
        fromEntityId: link.fromEntityId,
        toEntityType: link.toEntityType,
        toEntityId: link.toEntityId
      }
    });
    if (!exists) {
      await prisma.evidenceLink.create({
        data: {
          projectId,
          ...link
        }
      });
    }
  }
}

export async function linkHighlightsToDeliverable(formData: FormData) {
  const projectId = String(formData.get("projectId") ?? "");
  const spaceId = String(formData.get("spaceId") ?? "");
  const toEntityType = String(formData.get("toEntityType") ?? "");
  const toEntityId = String(formData.get("toEntityId") ?? "");
  const pathToRevalidate = String(formData.get("revalidatePath") ?? "");

  if (!projectId || !spaceId || !toEntityType || !toEntityId) return;

  await ensureDeliverable(projectId, toEntityType, toEntityId);

  const highlightIds = formData.getAll("highlightId").map(v => String(v));
  if (highlightIds.length === 0) return;

  await Promise.all(
    highlightIds.map(id =>
      prisma.highlight.findFirstOrThrow({ where: { id, projectId } })
    )
  );

  await createEvidenceLinksSafe(
    projectId,
    highlightIds.map(id => ({
      fromEntityType: "highlight",
      fromEntityId: id,
      toEntityType,
      toEntityId,
      relationshipType: "supports",
      sourceMethod: "manual"
    }))
  );

  if (pathToRevalidate) {
    revalidatePath(pathToRevalidate);
  }
}
