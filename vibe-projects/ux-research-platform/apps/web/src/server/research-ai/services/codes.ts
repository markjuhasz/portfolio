import type { PrismaClient } from "@prisma/client";
import type { GroundingSource } from "@domain/research-ai/source-payload";
import { getSpaceIdForProject } from "@web/server/research-ai/provenance";
import { formatCodeGroundingSource } from "@web/server/research-ai/source-formatters";
import { getObservation } from "@web/server/research-ai/services/observations";
import { getRecommendationChain } from "@web/server/research-ai/services/recommendations";
import { getChunkById } from "@web/server/research-ai/services/chunks";

export async function searchCodes(
  prisma: PrismaClient,
  args: { projectId: string; query: string; limit?: number }
): Promise<{
  entity: Record<string, unknown>[];
  linkedSources: GroundingSource[];
  warnings: string[];
}> {
  const spaceId = await getSpaceIdForProject(prisma, args.projectId);
  if (!spaceId) return { entity: [], linkedSources: [], warnings: ["project_not_found"] };

  const q = args.query.trim();
  const limit = Math.min(60, Math.max(1, args.limit ?? 20));
  if (!q) return { entity: [], linkedSources: [], warnings: ["empty_query"] };

  const rows = await prisma.code.findMany({
    where: {
      projectId: args.projectId,
      OR: [
        { label: { contains: q, mode: "insensitive" } },
        { description: { contains: q, mode: "insensitive" } }
      ]
    },
    take: limit,
    orderBy: { updatedAt: "desc" }
  });

  const linkedSources = rows.map(r =>
    formatCodeGroundingSource({
      projectId: args.projectId,
      spaceId,
      code: r
    })
  );

  return {
    entity: rows.map(r => ({
      id: r.id,
      label: r.label,
      description: r.description,
      codebookId: r.codebookId
    })),
    linkedSources,
    warnings: []
  };
}

export async function getCodebookForProject(
  prisma: PrismaClient,
  projectId: string,
  codebookId?: string
): Promise<{
  entity: Record<string, unknown> | null;
  linkedSources: GroundingSource[];
  warnings: string[];
}> {
  const spaceId = await getSpaceIdForProject(prisma, projectId);
  if (!spaceId)
    return { entity: null, linkedSources: [], warnings: ["project_not_found"] };

  const book = codebookId
    ? await prisma.codebook.findFirst({
        where: { id: codebookId, projectId },
        include: {
          codes: { orderBy: { sortOrder: "asc" } }
        }
      })
    : await prisma.codebook.findFirst({
        where: { projectId },
        include: {
          codes: { orderBy: { sortOrder: "asc" } }
        },
        orderBy: { createdAt: "asc" }
      });

  if (!book)
    return { entity: null, linkedSources: [], warnings: ["codebook_not_found"] };

  const linkedSources: GroundingSource[] = book.codes.map(c =>
    formatCodeGroundingSource({
      projectId,
      spaceId,
      code: c
    })
  );

  return {
    entity: {
      id: book.id,
      name: book.name,
      description: book.description,
      codes: book.codes.map(c => ({
        id: c.id,
        label: c.label,
        description: c.description,
        sortOrder: c.sortOrder
      }))
    },
    linkedSources,
    warnings: []
  };
}

export async function exportEvidenceBundle(
  prisma: PrismaClient,
  args: {
    projectId: string;
    entityIds: { kind: "chunk" | "observation" | "recommendation"; id: string }[];
  }
): Promise<{
  entity: { bundle: { kind: string; id: string; payload: Record<string, unknown> }[] };
  linkedSources: GroundingSource[];
  warnings: string[];
}> {
  const bundle: { kind: string; id: string; payload: Record<string, unknown> }[] = [];
  const linkedSources: GroundingSource[] = [];
  const warnings: string[] = [];

  for (const e of args.entityIds) {
    if (e.kind === "chunk") {
      const r = await getChunkById(prisma, args.projectId, e.id);
      bundle.push({ kind: "chunk", id: e.id, payload: r.entity ?? {} });
      linkedSources.push(...r.linkedSources);
      warnings.push(...r.warnings);
    } else if (e.kind === "observation") {
      const r = await getObservation(prisma, args.projectId, e.id);
      bundle.push({ kind: "observation", id: e.id, payload: r.entity ?? {} });
      linkedSources.push(...r.linkedSources);
      warnings.push(...r.warnings);
    } else {
      const r = await getRecommendationChain(prisma, args.projectId, e.id);
      bundle.push({
        kind: "recommendation_chain",
        id: e.id,
        payload: (r.entity ?? {}) as Record<string, unknown>
      });
      linkedSources.push(...r.linkedSources);
      warnings.push(...r.warnings);
    }
  }

  const dedup = new Map<string, GroundingSource>();
  for (const s of linkedSources) {
    const k = `${s.sourceType}:${s.sourceId}`;
    if (!dedup.has(k)) dedup.set(k, s);
  }

  return {
    entity: { bundle },
    linkedSources: [...dedup.values()],
    warnings: [...new Set(warnings)]
  };
}
