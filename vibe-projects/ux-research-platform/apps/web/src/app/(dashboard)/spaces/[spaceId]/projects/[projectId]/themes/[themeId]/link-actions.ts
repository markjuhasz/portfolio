"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@web/lib/prisma";

async function createEvidenceLinksSafe(
  projectId: string,
  links: {
    fromEntityType: string;
    fromEntityId: string;
    toEntityType: string;
    toEntityId: string;
    relationshipType: string;
    sourceMethod: string;
    evidenceStrength?: string;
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

export async function linkRecommendationsToTheme(formData: FormData) {
  const projectId = String(formData.get("projectId") ?? "");
  const spaceId = String(formData.get("spaceId") ?? "");
  const themeId = String(formData.get("themeId") ?? "");

  if (!projectId || !spaceId || !themeId) return;

  const recIds = formData.getAll("recommendationId").map(v => String(v));
  if (recIds.length === 0) return;

  await Promise.all(
    recIds.map(id =>
      prisma.recommendation.findFirstOrThrow({
        where: { id, projectId }
      })
    )
  );

  await createEvidenceLinksSafe(
    projectId,
    recIds.map(id => ({
      fromEntityType: "theme",
      fromEntityId: themeId,
      toEntityType: "recommendation",
      toEntityId: id,
      relationshipType: "informs",
      sourceMethod: "manual",
      evidenceStrength: "approved"
    }))
  );

  revalidatePath(
    `/spaces/${spaceId}/projects/${projectId}/themes/${themeId}`
  );
}
