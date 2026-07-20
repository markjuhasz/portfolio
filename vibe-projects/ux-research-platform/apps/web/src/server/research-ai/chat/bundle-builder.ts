import type { PrismaClient } from "@prisma/client";
import type { GroundingSource } from "@domain/research-ai/source-payload";
import type { RetrievalStrategy } from "@web/server/research-ai/chat/classifier";
import {
  listRecentChunksForProjectGrounding,
  searchChunks
} from "@web/server/research-ai/services/chunks";
import { searchObservations } from "@web/server/research-ai/services/observations";
import { searchRecommendations } from "@web/server/research-ai/services/recommendations";
import { getInsightBundle } from "@web/server/research-ai/services/insight-bundle";

export type ResearchAiBundle = {
  strategy: RetrievalStrategy;
  linkedSources: GroundingSource[];
  warnings: string[];
  /** Stable lookup for segment attachment */
  byRefId: Map<string, GroundingSource>;
};

function registerRefs(sources: GroundingSource[]): Map<string, GroundingSource> {
  const m = new Map<string, GroundingSource>();
  for (const g of sources) {
    const primary =
      g.sourceType === "chunk"
        ? g.metadata.chunkId ?? g.sourceId
        : g.sourceId;
    const k = `${g.sourceType}:${primary}`;
    if (!m.has(k)) m.set(k, g);
    if (g.sourceType === "chunk" && g.metadata.chunkId) {
      m.set(`chunk:${g.metadata.chunkId}`, g);
    }
    m.set(`${g.sourceType}:${g.sourceId}`, g);
  }
  return m;
}

export async function buildResearchAiBundle(
  prisma: PrismaClient,
  args: { projectId: string; query: string; strategy: RetrievalStrategy }
): Promise<ResearchAiBundle> {
  const warnings: string[] = [];
  const linked: GroundingSource[] = [];

  const pushAll = (xs: GroundingSource[]) => {
    linked.push(...xs);
  };

  switch (args.strategy) {
    case "evidence_first": {
      const ck = await searchChunks(prisma, {
        projectId: args.projectId,
        query: args.query,
        limit: 22
      });
      pushAll(ck.linkedSources);
      warnings.push(...ck.warnings);
      break;
    }
    case "observation_first": {
      const ob = await searchObservations(prisma, {
        projectId: args.projectId,
        query: args.query,
        limit: 14
      });
      pushAll(ob.linkedSources);
      warnings.push(...ob.warnings);
      const ck = await searchChunks(prisma, {
        projectId: args.projectId,
        query: args.query,
        limit: 10
      });
      pushAll(ck.linkedSources);
      warnings.push(...ck.warnings);
      break;
    }
    case "recommendation_first": {
      const rec = await searchRecommendations(prisma, {
        projectId: args.projectId,
        query: args.query,
        limit: 10
      });
      pushAll(rec.linkedSources);
      warnings.push(...rec.warnings);
      const bun = await getInsightBundle(prisma, {
        projectId: args.projectId,
        query: args.query,
        limit: 16
      });
      pushAll(bun.linkedSources);
      warnings.push(...bun.warnings);
      break;
    }
    default: {
      const bun = await getInsightBundle(prisma, {
        projectId: args.projectId,
        query: args.query,
        limit: 18
      });
      pushAll(bun.linkedSources);
      warnings.push(...bun.warnings);
    }
  }

  const dedup = new Map<string, GroundingSource>();
  for (const g of linked) {
    const k = `${g.sourceType}:${g.sourceId}`;
    if (!dedup.has(k)) dedup.set(k, g);
  }
  let merged = [...dedup.values()];

  if (merged.length === 0) {
    const recent = await listRecentChunksForProjectGrounding(prisma, {
      projectId: args.projectId,
      limit: 16
    });
    warnings.push(...recent.warnings);
    for (const g of recent.linkedSources) {
      const k = `${g.sourceType}:${g.sourceId}`;
      if (!dedup.has(k)) dedup.set(k, g);
    }
    merged = [...dedup.values()];
    if (recent.linkedSources.length > 0) {
      warnings.push("bundle_widened_recent_chunks");
    }
  }

  const byRefId = registerRefs(merged);

  return {
    strategy: args.strategy,
    linkedSources: merged,
    warnings,
    byRefId
  };
}

/** Prompt lines listing stable source ref ids the model may cite per segment. */
export function formatRegistryLines(byRefId: Map<string, GroundingSource>): string {
  const lines: string[] = [];
  for (const [ref, g] of byRefId) {
    const hint =
      g.verbatimText?.trim().slice(0, 160) ||
      g.previewText?.trim().slice(0, 160) ||
      "";
    lines.push(`${ref} :: ${g.sourceType} :: ${g.label}${hint ? ` — "${hint}${hint.length >= 160 ? "…" : ""}"` : ""}`);
  }
  return lines.join("\n");
}
