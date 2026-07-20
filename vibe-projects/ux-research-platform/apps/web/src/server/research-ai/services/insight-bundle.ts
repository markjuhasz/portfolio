import type { PrismaClient } from "@prisma/client";
import type { GroundingSource } from "@domain/research-ai/source-payload";
import { searchChunks } from "@web/server/research-ai/services/chunks";
import { searchObservations } from "@web/server/research-ai/services/observations";
import { searchRecommendations } from "@web/server/research-ai/services/recommendations";

export async function getInsightBundle(
  prisma: PrismaClient,
  args: {
    projectId: string;
    query: string;
    limit?: number;
  }
): Promise<{
  entity: {
    chunks: Record<string, unknown>[];
    observations: Record<string, unknown>[];
    recommendations: Record<string, unknown>[];
  };
  linkedSources: GroundingSource[];
  warnings: string[];
}> {
  const lim = Math.min(20, Math.max(4, args.limit ?? 12));
  const half = Math.ceil(lim / 3);

  const [ck, ob, rec] = await Promise.all([
    searchChunks(prisma, {
      projectId: args.projectId,
      query: args.query,
      limit: half * 2
    }),
    searchObservations(prisma, {
      projectId: args.projectId,
      query: args.query,
      limit: half
    }),
    searchRecommendations(prisma, {
      projectId: args.projectId,
      query: args.query,
      limit: half
    })
  ]);

  const warnings = [...ck.warnings, ...ob.warnings, ...rec.warnings];
  const merged = new Map<string, GroundingSource>();
  for (const s of [...ck.linkedSources, ...ob.linkedSources, ...rec.linkedSources]) {
    const k = `${s.sourceType}:${s.sourceId}`;
    if (!merged.has(k)) merged.set(k, s);
  }

  return {
    entity: {
      chunks: ck.entity,
      observations: ob.entity,
      recommendations: rec.entity
    },
    linkedSources: [...merged.values()],
    warnings
  };
}
