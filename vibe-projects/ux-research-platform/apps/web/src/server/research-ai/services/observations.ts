import type { PrismaClient } from "@prisma/client";
import type { GroundingSource } from "@domain/research-ai/source-payload";
import { getSpaceIdForProject } from "@web/server/research-ai/provenance";
import {
  formatChunkGroundingSource,
  formatObservationGroundingSource,
  loadChunkWithMeta
} from "@web/server/research-ai/source-formatters";
import { loadChunkCodes } from "@web/server/research-ai/provenance";

export async function getObservation(
  prisma: PrismaClient,
  projectId: string,
  observationId: string
): Promise<{
  entity: Record<string, unknown> | null;
  linkedSources: GroundingSource[];
  warnings: string[];
}> {
  const spaceId = await getSpaceIdForProject(prisma, projectId);
  if (!spaceId)
    return { entity: null, linkedSources: [], warnings: ["project_not_found"] };

  const o = await prisma.observation.findFirst({
    where: { id: observationId, projectId },
    select: {
      id: true,
      name: true,
      summary: true,
      confidence: true
    }
  });
  if (!o)
    return { entity: null, linkedSources: [], warnings: ["observation_not_found"] };

  const links = await prisma.observationAnalysisChunk.findMany({
    where: { observationId },
    select: { chunkId: true }
  });
  const chunkIds = links.map(l => l.chunkId);

  const gsObs = formatObservationGroundingSource({
    projectId,
    spaceId,
    observation: o,
    linkedChunkIds: chunkIds
  });

  const chunkSources: GroundingSource[] = [];
  for (const cid of chunkIds.slice(0, 12)) {
    const ch = await loadChunkWithMeta(prisma, projectId, cid);
    if (!ch) continue;
    const codes = await loadChunkCodes(prisma, cid);
    const obs = await prisma.observationAnalysisChunk.findMany({
      where: { chunkId: cid },
      select: { observationId: true }
    });
    chunkSources.push(
      formatChunkGroundingSource({
        projectId,
        spaceId,
        chunk: ch,
        codeIds: codes.map(c => c.id),
        linkedObservationIds: obs.map(x => x.observationId)
      })
    );
  }

  return {
    entity: { ...o, linkedChunkIds: chunkIds },
    linkedSources: [gsObs, ...chunkSources],
    warnings: []
  };
}

export async function getObservationEvidence(
  prisma: PrismaClient,
  projectId: string,
  observationId: string
): ReturnType<typeof getObservation> {
  return getObservation(prisma, projectId, observationId);
}

export async function searchObservations(
  prisma: PrismaClient,
  args: {
    projectId: string;
    query: string;
    limit?: number;
  }
): Promise<{
  entity: Record<string, unknown>[];
  linkedSources: GroundingSource[];
  warnings: string[];
}> {
  const spaceId = await getSpaceIdForProject(prisma, args.projectId);
  if (!spaceId) return { entity: [], linkedSources: [], warnings: ["project_not_found"] };

  const q = args.query.trim();
  const limit = Math.min(40, Math.max(1, args.limit ?? 12));
  if (!q) return { entity: [], linkedSources: [], warnings: ["empty_query"] };

  const rows = await prisma.observation.findMany({
    where: {
      projectId: args.projectId,
      OR: [
        { name: { contains: q, mode: "insensitive" } },
        { summary: { contains: q, mode: "insensitive" } }
      ]
    },
    take: limit,
    orderBy: { updatedAt: "desc" },
    select: { id: true, name: true, summary: true, confidence: true }
  });

  const linkedSources: GroundingSource[] = [];
  const entity: Record<string, unknown>[] = [];

  for (const o of rows) {
    const links = await prisma.observationAnalysisChunk.findMany({
      where: { observationId: o.id },
      select: { chunkId: true }
    });
    const chunkIds = links.map(l => l.chunkId);
    entity.push({ ...o, linkedChunkIds: chunkIds });
    linkedSources.push(
      formatObservationGroundingSource({
        projectId: args.projectId,
        spaceId,
        observation: o,
        linkedChunkIds: chunkIds
      })
    );
  }

  return { entity, linkedSources, warnings: [] };
}
