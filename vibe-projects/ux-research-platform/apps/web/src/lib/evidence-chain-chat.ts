import type { PrismaClient } from "@prisma/client";

export type EvidenceChainStep = {
  kind: "evidence" | "observation" | "recommendation" | "code";
  id: string;
  title: string;
  quoteId?: string;
};

export type EvidenceSourceLinks = {
  chunkPath?: string;
  interviewPath?: string;
  recommendationPath?: string;
};

function asStringArray(json: unknown): string[] {
  if (!Array.isArray(json)) return [];
  return json.filter((x): x is string => typeof x === "string" && x.length > 0);
}

export type EvidenceSourceMeta = {
  stableQuoteId?: string | null;
  pipelineType?: string | null;
  sourceRecordId?: string | null;
  method?: string | null;
  participantId?: string | null;
  capturedAt?: string | null;
  speakerSummary?: string | null;
};

/** Parse OpenViking URI paths from evidence-graph staging layout. */
export function parseEvidenceGraphUri(uri: string):
  | { kind: "chunk"; id: string }
  | { kind: "observation"; id: string }
  | { kind: "recommendation"; id: string }
  | null {
  const u = uri.replace(/\\/g, "/");
  const ev = u.match(/\/evidence\/([^/]+)\.md$/i);
  if (ev?.[1]) return { kind: "chunk", id: ev[1] };
  const ob = u.match(/\/observations\/([^/]+)\.md$/i);
  if (ob?.[1]) return { kind: "observation", id: ob[1] };
  const re = u.match(/\/recommendations\/([^/]+)\.md$/i);
  if (re?.[1]) return { kind: "recommendation", id: re[1] };
  return null;
}

export async function buildEvidenceChainForChunk(
  prisma: PrismaClient,
  projectId: string,
  chunkId: string,
  spaceId: string
): Promise<{
  chain: EvidenceChainStep[];
  fullText: string;
  links: EvidenceSourceLinks;
  sourceMeta?: EvidenceSourceMeta;
}> {
  const chunk = await prisma.analysisChunk.findFirst({
    where: { id: chunkId, projectId },
    select: {
      id: true,
      text: true,
      interviewId: true,
      stableQuoteId: true,
      pipelineType: true,
      sourceRecordId: true,
      method: true,
      participantId: true,
      capturedAt: true,
      speakerSummary: true
    }
  });
  if (!chunk) {
    return {
      chain: [{ kind: "evidence", id: chunkId, title: "Evidence" }],
      fullText: "",
      links: {}
    };
  }

  const obsLinks = await prisma.observationAnalysisChunk.findMany({
    where: { chunkId },
    include: {
      observation: {
        select: { id: true, name: true, summary: true }
      }
    }
  });

  const obsIds = obsLinks.map(l => l.observationId);
  const recommendations =
    obsIds.length > 0
      ? await prisma.recommendation.findMany({
          where: { projectId },
          select: { id: true, title: true, sourceObservationIds: true }
        })
      : [];

  const chain: EvidenceChainStep[] = [
    {
      kind: "evidence",
      id: chunk.id,
      title: chunk.stableQuoteId
        ? `Quote ${chunk.stableQuoteId}`
        : `Chunk ${chunk.id.slice(0, 8)}…`,
      quoteId: chunk.stableQuoteId ?? undefined
    }
  ];

  const codeAssignments = await prisma.chunkCodeAssignment.findMany({
    where: { chunkId },
    include: {
      code: { select: { id: true, label: true } }
    },
    orderBy: { code: { label: "asc" } }
  });
  for (const a of codeAssignments) {
    chain.push({
      kind: "code",
      id: a.code.id,
      title: a.code.label
    });
  }

  for (const o of obsLinks) {
    chain.push({
      kind: "observation",
      id: o.observation.id,
      title: o.observation.name || "Observation"
    });
  }

  const seenRec = new Set<string>();
  for (const r of recommendations) {
    const src = Array.isArray(r.sourceObservationIds)
      ? r.sourceObservationIds.filter((x): x is string => typeof x === "string")
      : [];
    if (seenRec.has(r.id)) continue;
    if (src.some(id => obsIds.includes(id))) {
      seenRec.add(r.id);
      chain.push({
        kind: "recommendation",
        id: r.id,
        title: r.title
      });
    }
  }

  const links: EvidenceSourceLinks = {
    chunkPath: `/spaces/${spaceId}/projects/${projectId}/processing/coding/chunks/${chunkId}`
  };
  if (chunk.interviewId) {
    links.interviewPath = `/spaces/${spaceId}/projects/${projectId}/collecting/evidence/sessions`;
  }

  return {
    chain,
    fullText: chunk.text,
    links,
    sourceMeta: {
      stableQuoteId: chunk.stableQuoteId ?? null,
      pipelineType: chunk.pipelineType ?? null,
      sourceRecordId: chunk.sourceRecordId ?? null,
      method: chunk.method ?? null,
      participantId: chunk.participantId ?? null,
      capturedAt: chunk.capturedAt?.toISOString() ?? null,
      speakerSummary: chunk.speakerSummary ?? null
    }
  };
}

export async function buildEvidenceChainForObservation(
  prisma: PrismaClient,
  projectId: string,
  observationId: string,
  spaceId: string
): Promise<{
  chain: EvidenceChainStep[];
  fullText: string;
  links: EvidenceSourceLinks;
  sourceMeta?: EvidenceSourceMeta;
}> {
  const o = await prisma.observation.findFirst({
    where: { id: observationId, projectId },
    include: {
      analysisChunks: {
        include: {
          chunk: { select: { id: true, text: true, stableQuoteId: true, pipelineType: true } }
        }
      }
    }
  });
  if (!o) {
    return {
      chain: [{ kind: "observation", id: observationId, title: "Observation" }],
      fullText: "",
      links: {}
    };
  }

  const chain: EvidenceChainStep[] = [];
  const firstChunk = o.analysisChunks[0]?.chunk;
  if (firstChunk) {
    chain.push({
      kind: "evidence",
      id: firstChunk.id,
      title: firstChunk.stableQuoteId
        ? `Quote ${firstChunk.stableQuoteId}`
        : `Chunk ${firstChunk.id.slice(0, 8)}…`,
      quoteId: firstChunk.stableQuoteId ?? undefined
    });
  }
  chain.push({
    kind: "observation",
    id: o.id,
    title: o.name
  });

  const recommendations = await prisma.recommendation.findMany({
    where: { projectId },
    select: { id: true, title: true, sourceObservationIds: true }
  });
  for (const r of recommendations) {
    const src = Array.isArray(r.sourceObservationIds)
      ? r.sourceObservationIds.filter((x): x is string => typeof x === "string")
      : [];
    if (src.includes(o.id)) {
      chain.push({ kind: "recommendation", id: r.id, title: r.title });
    }
  }

  const links: EvidenceSourceLinks = firstChunk
    ? { chunkPath: `/spaces/${spaceId}/projects/${projectId}/processing/coding/chunks/${firstChunk.id}` }
    : {};

  return {
    chain,
    fullText: [o.name, o.summary ?? ""].filter(Boolean).join("\n\n"),
    links,
    sourceMeta: firstChunk
      ? {
          stableQuoteId: firstChunk.stableQuoteId ?? null,
          pipelineType: firstChunk.pipelineType ?? null
        }
      : undefined
  };
}

export async function buildEvidenceChainForRecommendation(
  prisma: PrismaClient,
  projectId: string,
  recommendationId: string,
  spaceId: string
): Promise<{
  chain: EvidenceChainStep[];
  fullText: string;
  links: EvidenceSourceLinks;
  sourceMeta?: EvidenceSourceMeta;
}> {
  const rec = await prisma.recommendation.findFirst({
    where: { id: recommendationId, projectId },
    select: {
      id: true,
      title: true,
      description: true,
      sourceObservationIds: true
    }
  });
  if (!rec) {
    return {
      chain: [{ kind: "recommendation", id: recommendationId, title: "Recommendation" }],
      fullText: "",
      links: {}
    };
  }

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

  const observations =
    srcIds.length > 0
      ? await prisma.observation.findMany({
          where: { projectId, id: { in: srcIds } },
          include: {
            analysisChunks: {
              include: {
                chunk: {
                  select: {
                    id: true,
                    text: true,
                    stableQuoteId: true,
                    pipelineType: true,
                    interviewId: true
                  }
                }
              }
            }
          }
        })
      : [];

  const byId = new Map(observations.map(o => [o.id, o]));
  const ordered = srcIds.map(id => byId.get(id)).filter((o): o is (typeof observations)[0] => !!o);

  const chain: EvidenceChainStep[] = [];
  let primaryChunk: {
    id: string;
    stableQuoteId: string | null;
    pipelineType: string | null;
    interviewId: string | null;
  } | null = null;

  for (const o of ordered) {
    const ch = o.analysisChunks[0]?.chunk;
    if (ch && !primaryChunk) primaryChunk = ch;
  }

  if (primaryChunk) {
    chain.push({
      kind: "evidence",
      id: primaryChunk.id,
      title: primaryChunk.stableQuoteId
        ? `Quote ${primaryChunk.stableQuoteId}`
        : `Chunk ${primaryChunk.id.slice(0, 8)}…`,
      quoteId: primaryChunk.stableQuoteId ?? undefined
    });
  }

  for (const o of ordered) {
    chain.push({
      kind: "observation",
      id: o.id,
      title: o.name || "Observation"
    });
  }

  chain.push({
    kind: "recommendation",
    id: rec.id,
    title: rec.title
  });

  const links: EvidenceSourceLinks = {
    recommendationPath: `/spaces/${spaceId}/projects/${projectId}/outcomes/recommendations/${recommendationId}`
  };
  if (primaryChunk) {
    links.chunkPath = `/spaces/${spaceId}/projects/${projectId}/analysis/chunks/${primaryChunk.id}`;
  }
  if (primaryChunk?.interviewId) {
    links.interviewPath = `/spaces/${spaceId}/projects/${projectId}/collecting/evidence/sessions`;
  }

  return {
    chain,
    fullText: [rec.title, rec.description ?? ""].filter(Boolean).join("\n\n"),
    links,
    sourceMeta: primaryChunk
      ? {
          stableQuoteId: primaryChunk.stableQuoteId ?? null,
          pipelineType: primaryChunk.pipelineType ?? null
        }
      : undefined
  };
}
