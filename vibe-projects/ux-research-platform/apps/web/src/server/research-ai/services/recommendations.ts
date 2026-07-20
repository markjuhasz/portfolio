import type { PrismaClient } from "@prisma/client";
import type { GroundingSource } from "@domain/research-ai/source-payload";
import { getSpaceIdForProject } from "@web/server/research-ai/provenance";
import {
  formatChunkGroundingSource,
  formatObservationGroundingSource,
  formatRecommendationGroundingSource,
  loadChunkWithMeta
} from "@web/server/research-ai/source-formatters";
import { loadChunkCodes } from "@web/server/research-ai/provenance";

function asStringArray(json: unknown): string[] {
  if (!Array.isArray(json)) return [];
  return json.filter((x): x is string => typeof x === "string" && x.length > 0);
}

export async function getRecommendation(
  prisma: PrismaClient,
  projectId: string,
  recommendationId: string
): Promise<{
  entity: Record<string, unknown> | null;
  linkedSources: GroundingSource[];
  warnings: string[];
}> {
  const spaceId = await getSpaceIdForProject(prisma, projectId);
  if (!spaceId)
    return { entity: null, linkedSources: [], warnings: ["project_not_found"] };

  const rec = await prisma.recommendation.findFirst({
    where: { id: recommendationId, projectId }
  });
  if (!rec)
    return { entity: null, linkedSources: [], warnings: ["recommendation_not_found"] };

  const obsIds = asStringArray(rec.sourceObservationIds);
  const gs = formatRecommendationGroundingSource({
    projectId,
    spaceId,
    recommendation: rec,
    linkedObservationIds: obsIds
  });

  return {
    entity: {
      id: rec.id,
      title: rec.title,
      description: rec.description,
      status: rec.status,
      sourceObservationIds: obsIds
    },
    linkedSources: [gs],
    warnings: []
  };
}

export async function getRecommendationChain(
  prisma: PrismaClient,
  projectId: string,
  recommendationId: string
): Promise<{
  entity: {
    recommendation: Record<string, unknown>;
    observations: Record<string, unknown>[];
    chunks: Record<string, unknown>[];
  } | null;
  linkedSources: GroundingSource[];
  warnings: string[];
}> {
  const spaceId = await getSpaceIdForProject(prisma, projectId);
  if (!spaceId)
    return { entity: null, linkedSources: [], warnings: ["project_not_found"] };

  const rec = await prisma.recommendation.findFirst({
    where: { id: recommendationId, projectId }
  });
  if (!rec)
    return { entity: null, linkedSources: [], warnings: ["recommendation_not_found"] };

  const obsLinks = await prisma.evidenceLink.findMany({
    where: {
      projectId,
      toEntityType: { in: ["recommendation", "roadmap-item"] },
      toEntityId: recommendationId,
      fromEntityType: "observation"
    },
    select: { fromEntityId: true }
  });

  const fromJson = asStringArray(rec.sourceObservationIds);
  const fromLinks = obsLinks.map(l => l.fromEntityId);
  const srcIds = [...new Set([...fromJson, ...fromLinks])];

  const observations = await prisma.observation.findMany({
    where: { projectId, id: { in: srcIds } },
    include: {
      analysisChunks: {
        include: {
          chunk: true
        }
      }
    }
  });

  const byId = new Map(observations.map(o => [o.id, o]));
  const ordered = srcIds.map(id => byId.get(id)).filter(Boolean) as typeof observations;

  const chunkMap = new Map<string, (typeof observations)[0]["analysisChunks"][0]["chunk"]>();
  for (const o of ordered) {
    for (const ac of o.analysisChunks) {
      if (ac.chunk && !chunkMap.has(ac.chunk.id)) {
        chunkMap.set(ac.chunk.id, ac.chunk);
      }
    }
  }

  const linkedSources: GroundingSource[] = [];

  linkedSources.push(
    formatRecommendationGroundingSource({
      projectId,
      spaceId,
      recommendation: rec,
      linkedObservationIds: srcIds
    })
  );

  for (const o of ordered) {
    const cids = o.analysisChunks.map(ac => ac.chunkId);
    linkedSources.push(
      formatObservationGroundingSource({
        projectId,
        spaceId,
        observation: o,
        linkedChunkIds: cids
      })
    );
  }

  for (const [_cid, ch] of chunkMap) {
    const full = await loadChunkWithMeta(prisma, projectId, ch.id);
    if (!full) continue;
    const codes = await loadChunkCodes(prisma, ch.id);
    const obsN = await prisma.observationAnalysisChunk.findMany({
      where: { chunkId: ch.id },
      select: { observationId: true }
    });
    linkedSources.push(
      formatChunkGroundingSource({
        projectId,
        spaceId,
        chunk: full,
        codeIds: codes.map(c => c.id),
        linkedObservationIds: obsN.map(x => x.observationId)
      })
    );
  }

  return {
    entity: {
      recommendation: {
        id: rec.id,
        title: rec.title,
        description: rec.description,
        sourceObservationIds: srcIds
      },
      observations: ordered.map(o => ({
        id: o.id,
        name: o.name,
        summary: o.summary,
        analysisChunkIds: o.analysisChunks.map(x => x.chunkId)
      })),
      chunks: [...chunkMap.values()].map(c => ({
        id: c.id,
        text: c.text,
        stableQuoteId: c.stableQuoteId
      }))
    },
    linkedSources: dedupeSources(linkedSources),
    warnings: []
  };
}

function dedupeSources(sources: GroundingSource[]): GroundingSource[] {
  const m = new Map<string, GroundingSource>();
  for (const s of sources) {
    const k = `${s.sourceType}:${s.sourceId}`;
    if (!m.has(k)) m.set(k, s);
  }
  return [...m.values()];
}

export async function searchRecommendations(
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
  const limit = Math.min(40, Math.max(1, args.limit ?? 12));
  if (!q) return { entity: [], linkedSources: [], warnings: ["empty_query"] };

  const rows = await prisma.recommendation.findMany({
    where: {
      projectId: args.projectId,
      OR: [
        { title: { contains: q, mode: "insensitive" } },
        { description: { contains: q, mode: "insensitive" } }
      ]
    },
    take: limit,
    orderBy: { updatedAt: "desc" }
  });

  const entity: Record<string, unknown>[] = [];
  const linkedSources: GroundingSource[] = [];

  for (const r of rows) {
    const obsIds = asStringArray(r.sourceObservationIds);
    entity.push({
      id: r.id,
      title: r.title,
      description: r.description,
      sourceObservationIds: obsIds
    });
    linkedSources.push(
      formatRecommendationGroundingSource({
        projectId: args.projectId,
        spaceId,
        recommendation: r,
        linkedObservationIds: obsIds
      })
    );
  }

  return { entity, linkedSources, warnings: [] };
}
