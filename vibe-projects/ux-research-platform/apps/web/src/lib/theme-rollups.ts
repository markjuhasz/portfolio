import type { PrismaClient } from "@prisma/client";

/**
 * Recompute denormalized Theme.observationCount and Theme.confidence (avg of linked Observation.confidence, non-null only).
 */
export async function recomputeThemeRollups(
  prisma: PrismaClient,
  themeIds: string[]
): Promise<void> {
  const unique = [...new Set(themeIds)].filter(Boolean);
  for (const themeId of unique) {
    const links = await prisma.observationTheme.findMany({
      where: { themeId },
      include: {
        observation: { select: { confidence: true } }
      }
    });
    const count = links.length;
    const confs = links
      .map(l => l.observation.confidence)
      .filter((c): c is number => c != null && !Number.isNaN(c));
    const confidence =
      confs.length > 0
        ? confs.reduce((a, b) => a + b, 0) / confs.length
        : null;
    await prisma.theme.update({
      where: { id: themeId },
      data: {
        observationCount: count,
        confidence
      }
    });
  }
}
