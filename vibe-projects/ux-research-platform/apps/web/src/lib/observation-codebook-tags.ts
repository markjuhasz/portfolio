import type { PrismaModelDelegate } from "@db/chunk-evidence";
import { findChunkIdsForHighlights } from "@db/chunk-evidence";

export { findChunkIdsForHighlights } from "@db/chunk-evidence";
export type { PrismaModelDelegate } from "@db/chunk-evidence";

export async function findOrCreateThemeByName(
  prisma: PrismaModelDelegate,
  projectId: string,
  name: string
) {
  const trimmed = name.trim();
  if (!trimmed) return null;
  const existing = await prisma.theme.findFirst({
    where: { projectId, name: { equals: trimmed, mode: "insensitive" } }
  });
  if (existing) return existing;
  return prisma.theme.create({
    data: { projectId, name: trimmed, status: "active" }
  });
}

/** Link observation to Theme rows from Code rows on evidence chunks (codebook codes only). */
export async function linkThemesFromEvidenceChunkCodes(params: {
  prisma: PrismaModelDelegate;
  projectId: string;
  observationId: string;
  chunkIds: string[];
  linkedThemeIds: Set<string>;
  sortOrder: { n: number };
  themesToRollup: Set<string>;
}): Promise<void> {
  const { prisma, projectId, observationId, chunkIds, linkedThemeIds, sortOrder, themesToRollup } =
    params;
  if (chunkIds.length === 0) return;
  const rows = await prisma.analysisChunk.findMany({
    where: { projectId, id: { in: chunkIds } },
    include: {
      assignments: {
        include: {
          code: { select: { label: true, codebookId: true } }
        }
      }
    }
  });
  const seenLabel = new Set<string>();
  for (const ch of rows) {
    for (const a of ch.assignments) {
      if (!a.code.codebookId) continue;
      const label = a.code.label?.trim();
      if (!label) continue;
      const low = label.toLowerCase();
      if (seenLabel.has(low)) continue;
      seenLabel.add(low);
      const themeRow = await findOrCreateThemeByName(prisma, projectId, label);
      if (!themeRow || linkedThemeIds.has(themeRow.id)) continue;
      linkedThemeIds.add(themeRow.id);
      await prisma.observationTheme.create({
        data: {
          observationId,
          themeId: themeRow.id,
          sortOrder: sortOrder.n++
        }
      });
      themesToRollup.add(themeRow.id);
    }
  }
}

/**
 * Adds ObservationTheme rows from codebook codes on all analysis chunks (and chunks resolved from
 * highlights) linked to this observation. Idempotent for existing theme links.
 */
export async function addCodebookTagsFromEvidenceLinks(
  prisma: PrismaModelDelegate,
  params: { projectId: string; observationId: string }
): Promise<string[]> {
  const { projectId, observationId } = params;
  const links = await prisma.evidenceLink.findMany({
    where: {
      projectId,
      toEntityType: "observation",
      toEntityId: observationId
    },
    select: { fromEntityType: true, fromEntityId: true }
  });
  const chunkIds: string[] = [];
  const highlightIds: string[] = [];
  for (const l of links) {
    if (l.fromEntityType === "analysis-chunk") chunkIds.push(l.fromEntityId);
    else if (l.fromEntityType === "highlight") highlightIds.push(l.fromEntityId);
  }
  const resolved = await findChunkIdsForHighlights(prisma, projectId, highlightIds);
  const allChunkIds = [...new Set([...chunkIds, ...resolved])];
  if (allChunkIds.length === 0) return [];

  const existing = await prisma.observationTheme.findMany({
    where: { observationId },
    select: { themeId: true, sortOrder: true }
  });
  const linkedThemeIds = new Set(existing.map(e => e.themeId));
  const maxSort = existing.reduce((m, e) => Math.max(m, e.sortOrder), -1);
  const sortOrder = { n: maxSort + 1 };
  const themesToRollup = new Set<string>();
  await linkThemesFromEvidenceChunkCodes({
    prisma,
    projectId,
    observationId,
    chunkIds: allChunkIds,
    linkedThemeIds,
    sortOrder,
    themesToRollup
  });
  return [...themesToRollup];
}
