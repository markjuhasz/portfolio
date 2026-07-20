import type { PrismaClient } from "@prisma/client";
import { embedTextsForRag, isRagEmbeddingConfigured } from "@ux-platform/ai";
import {
  deleteArtifactChunksBySynthesisJobId,
  replaceArtifactSourceChunks
} from "@ux-platform/db/src/artifact-retrieval";
import {
  buildSynthesisJobIndexingDigestText,
  loadSynthesisJobDigestEntities
} from "@ux-platform/db/src/synthesis-job-artifact-digest";
import { normalizeEmbeddingForStorage } from "./embeddings.js";

const RAG_EMBED_CHUNK_CHARS = 1500;
const RAG_EMBED_CHUNK_STEP = 1200;

/** Cached: avoids noisy errors when worker DATABASE_URL never ran `prisma migrate deploy`. */
let artifactTableExistsCache: boolean | null = null;

async function artifactRetrievalTableReady(prisma: PrismaClient): Promise<boolean> {
  if (artifactTableExistsCache !== null) return artifactTableExistsCache;
  try {
    const rows = await prisma.$queryRawUnsafe<{ exists: boolean }[]>(
      `SELECT EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 'ArtifactRetrievalChunk'
      ) AS exists`
    );
    artifactTableExistsCache = Boolean(rows[0]?.exists);
    if (!artifactTableExistsCache) {
      console.warn(
        '[artifact-retrieval] Table "ArtifactRetrievalChunk" is missing. Apply migrations with the same DATABASE_URL as this worker: cd packages/db && npx prisma migrate deploy'
      );
    }
    return artifactTableExistsCache;
  } catch (e) {
    console.warn("[artifact-retrieval] Could not verify ArtifactRetrievalChunk table:", e);
    artifactTableExistsCache = false;
    return false;
  }
}

function* iterEmbedWindows(text: string): Generator<string> {
  const full = text.trim();
  if (!full) return;
  if (full.length <= RAG_EMBED_CHUNK_CHARS) {
    yield full;
    return;
  }
  for (let start = 0; start < full.length; start += RAG_EMBED_CHUNK_STEP) {
    const slice = full.slice(start, start + RAG_EMBED_CHUNK_CHARS).trim();
    if (!slice) break;
    yield slice;
    if (start + RAG_EMBED_CHUNK_CHARS >= full.length) break;
  }
}

async function chunkEmbedAndReplace(args: {
  prisma: PrismaClient;
  projectId: string;
  sourceKind: string;
  sourceId: string;
  synthesisJobId: string;
  workflowNodeId?: string | null;
  title: string | null;
  fullText: string;
}): Promise<void> {
  const slices = [...iterEmbedWindows(args.fullText)];
  if (slices.length === 0) return;

  const vectors = await embedTextsForRag(slices);
  if (!vectors.length || vectors.length !== slices.length) return;

  await replaceArtifactSourceChunks(args.prisma, {
    projectId: args.projectId,
    sourceKind: args.sourceKind,
    sourceId: args.sourceId,
    synthesisJobId: args.synthesisJobId,
    workflowNodeId: args.workflowNodeId ?? null,
    chunks: slices.map((content, i) => ({
      title: args.title,
      content,
      embedding: normalizeEmbeddingForStorage(vectors[i] ?? [])
    }))
  });
}

export type WorkflowNodeOutputSummary = {
  type: string;
  raw?: string;
  parsed?: unknown;
  persisted?: { kind: string; count?: number; ids?: string[] };
};

/**
 * Indexes persisted workflow deliverables into `ArtifactRetrievalChunk`.
 * Workflow-scoped RAG uses one **synthesis_job** digest (themes, ids, sample excerpts) instead of
 * re-embedding duplicate per-node JSON / chunk transcript blobs.
 * No-op when embedding env is not configured.
 */
export async function indexSynthesisWorkflowArtifacts(
  prisma: PrismaClient,
  args: {
    projectId: string;
    jobId: string;
    workflowNodeOutputs: Record<string, WorkflowNodeOutputSummary>;
  }
): Promise<void> {
  if (!isRagEmbeddingConfigured()) return;
  if (!(await artifactRetrievalTableReady(prisma))) return;

  await deleteArtifactChunksBySynthesisJobId(prisma, args.jobId);

  const jobId = args.jobId;
  const { projectId } = args;

  const digestEntities = await loadSynthesisJobDigestEntities(prisma, projectId, jobId);
  if (digestEntities) {
    const digestText = buildSynthesisJobIndexingDigestText(digestEntities);
    if (digestText.trim()) {
      await chunkEmbedAndReplace({
        prisma,
        projectId,
        sourceKind: "synthesis_job",
        sourceId: jobId,
        synthesisJobId: jobId,
        workflowNodeId: null,
        title: `Synthesis job · ${digestEntities.job.task.slice(0, 80)}`,
        fullText: digestText
      });
    }
  }

  const docs = await prisma.projectDocument.findMany({
    where: { sourceSynthesisJobId: jobId },
    select: {
      id: true,
      title: true,
      kind: true,
      contentMarkdown: true
    }
  });
  for (const d of docs) {
    const body = (d.contentMarkdown ?? "").trim();
    if (!body) continue;
    await chunkEmbedAndReplace({
      prisma,
      projectId,
      sourceKind: "project_document",
      sourceId: d.id,
      synthesisJobId: jobId,
      title: `${d.title} (${d.kind})`,
      fullText: body
    });
  }

  const journeys = await prisma.journeyStep.findMany({
    where: { sourceSynthesisJobId: jobId },
    orderBy: { sortOrder: "asc" }
  });
  for (const j of journeys) {
    const blob = [
      `Stage: ${j.stage}`,
      j.userGoal ? `User goal: ${j.userGoal}` : "",
      j.touchpoints ? `Touchpoints: ${j.touchpoints}` : "",
      j.painPoints ? `Pain points: ${j.painPoints}` : "",
      j.opportunities ? `Opportunities: ${j.opportunities}` : ""
    ]
      .filter(Boolean)
      .join("\n");
    await chunkEmbedAndReplace({
      prisma,
      projectId,
      sourceKind: "journey_step",
      sourceId: j.id,
      synthesisJobId: jobId,
      title: j.stage,
      fullText: blob
    });
  }

  const recs = await prisma.recommendation.findMany({
    where: { sourceSynthesisJobId: jobId },
    select: {
      id: true,
      title: true,
      description: true,
      priority: true,
      effort: true,
      status: true
    }
  });
  for (const r of recs) {
    const blob = [
      `Title: ${r.title}`,
      r.description ? `Description: ${r.description}` : "",
      `Status: ${r.status}`,
      r.priority ? `Priority: ${r.priority}` : "",
      r.effort ? `Effort: ${r.effort}` : ""
    ]
      .filter(Boolean)
      .join("\n");
    await chunkEmbedAndReplace({
      prisma,
      projectId,
      sourceKind: "recommendation",
      sourceId: r.id,
      synthesisJobId: jobId,
      title: r.title,
      fullText: blob
    });
  }

  const trees = await prisma.iaTree.findMany({
    where: { sourceSynthesisJobId: jobId },
    include: { nodes: true }
  });
  for (const tree of trees) {
    for (const n of tree.nodes) {
      const meta =
        n.meta && typeof n.meta === "object"
          ? JSON.stringify(n.meta).slice(0, 4000)
          : "";
      const blob = [`Tree: ${tree.title}`, `Label: ${n.label}`, meta]
        .filter(Boolean)
        .join("\n");
      await chunkEmbedAndReplace({
        prisma,
        projectId,
        sourceKind: "ia_tree_node",
        sourceId: n.id,
        synthesisJobId: jobId,
        title: `${tree.title} › ${n.label}`,
        fullText: blob
      });
    }
  }

  const roadmapIds: string[] = [];
  for (const o of Object.values(args.workflowNodeOutputs)) {
    if (o.persisted?.kind === "roadmap" && Array.isArray(o.persisted.ids)) {
      roadmapIds.push(...o.persisted.ids);
    }
  }
  if (roadmapIds.length > 0) {
    const items = await prisma.roadmapItem.findMany({
      where: { id: { in: roadmapIds }, projectId },
      select: {
        id: true,
        title: true,
        description: true,
        status: true,
        priority: true,
        effort: true
      }
    });
    for (const rm of items) {
      const blob = [
        `Title: ${rm.title}`,
        rm.description ? `Description: ${rm.description}` : "",
        `Status: ${rm.status}`,
        rm.priority ? `Priority: ${rm.priority}` : "",
        rm.effort ? `Effort: ${rm.effort}` : ""
      ]
        .filter(Boolean)
        .join("\n");
      await chunkEmbedAndReplace({
        prisma,
        projectId,
        sourceKind: "roadmap_item",
        sourceId: rm.id,
        synthesisJobId: jobId,
        title: rm.title,
        fullText: blob
      });
    }
  }
}
