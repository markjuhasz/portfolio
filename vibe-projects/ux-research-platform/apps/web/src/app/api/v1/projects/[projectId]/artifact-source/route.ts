import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";
import {
  extractTranscriptAndCodeLabelsFromArtifactBlob,
  formatMergedArtifactChunks,
  mergeOverlappingEmbedWindows
} from "@db/workflow-artifact-format";
import {
  formatSynthesisJobArtifactForChat,
  loadSynthesisJobDigestEntities
} from "@db/synthesis-job-artifact-digest";

type RouteParams = {
  params: Promise<{ projectId: string }>;
};

/**
 * Full lazy-loaded body for Postgres-backed artifact RAG sources (`artifact://…`),
 * matching the evidence-chain / openviking-resource shape for the chat sources drawer.
 */
export async function GET(request: Request, { params }: RouteParams) {
  const { projectId } = await params;
  const { searchParams } = new URL(request.url);
  const ragChunkId = searchParams.get("ragChunkId")?.trim() ?? "";
  const sourceKind = searchParams.get("sourceKind")?.trim() ?? "";
  const sourceId = searchParams.get("sourceId")?.trim() ?? "";

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true, organization: { select: { slug: true } } }
  });
  if (!project) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const spaceId = project.organization.slug;

  if (ragChunkId) {
    const chunkRow = await prisma.artifactRetrievalChunk.findFirst({
      where: { id: ragChunkId, projectId },
      select: {
        content: true,
        title: true,
        chunkIndex: true,
        sourceKind: true,
        sourceId: true
      }
    });
    if (!chunkRow) {
      return NextResponse.json({ error: "Artifact chunk not found" }, { status: 404 });
    }
    if (
      (sourceKind && chunkRow.sourceKind !== sourceKind) ||
      (sourceId && chunkRow.sourceId !== sourceId)
    ) {
      return NextResponse.json(
        { error: "sourceKind/sourceId do not match chunk" },
        { status: 400 }
      );
    }

    const fullText = chunkRow.content.trim();
    const readerHeader =
      chunkRow.title?.trim() ?? `Chunk ${chunkRow.chunkIndex + 1}`;

    const links: { chunkPath?: string; interviewPath?: string } = {};

    if (chunkRow.sourceKind === "workflow_node" && fullText.length > 0) {
      const seg = chunkRow.sourceId.match(/^([^:]+):([^:]+):c:(\d+)$/);
      if (seg) {
        const jobId = seg[1]!;
        const nodeId = seg[2]!;
        const analysisChunk = await prisma.analysisChunk.findFirst({
          where: {
            projectId,
            sourceSynthesisJobId: jobId,
            workflowNodeId: nodeId,
            text: fullText
          },
          select: { id: true, interviewId: true }
        });
        if (analysisChunk) {
          links.chunkPath = `/spaces/${spaceId}/projects/${projectId}/processing/coding/chunks/${analysisChunk.id}`;
          if (analysisChunk.interviewId) {
            links.interviewPath = `/spaces/${spaceId}/projects/${projectId}/collecting/evidence/sessions`;
          }
        }
      }
    }

    const extracted =
      chunkRow.sourceKind === "workflow_node"
        ? extractTranscriptAndCodeLabelsFromArtifactBlob(fullText)
        : { codeLabels: [] as string[] };

    return NextResponse.json({
      chain: [] as { kind: string; id: string; title: string }[],
      fullText,
      links,
      readerHeader,
      ...(chunkRow.sourceKind === "workflow_node"
        ? { artifactCodeLabels: extracted.codeLabels }
        : { artifactCodeLabels: [] as string[] })
    });
  }

  if (!sourceKind || !sourceId) {
    return NextResponse.json(
      { error: "Provide sourceKind and sourceId query parameters" },
      { status: 400 }
    );
  }

  if (sourceKind === "synthesis_job") {
    const entities = await loadSynthesisJobDigestEntities(prisma, projectId, sourceId);
    if (!entities) {
      return NextResponse.json({ error: "Synthesis job not found" }, { status: 404 });
    }
    const { fullText, links } = formatSynthesisJobArtifactForChat({
      spaceId,
      projectId,
      entities
    });
    return NextResponse.json({
      chain: [] as { kind: string; id: string; title: string }[],
      fullText,
      links,
      readerHeader: `Synthesis job · ${entities.job.task.slice(0, 120)}`,
      artifactCodeLabels: [] as string[]
    });
  }

  const rows = await prisma.$queryRawUnsafe<
    { content: string; title: string | null; chunkIndex: number }[]
  >(
    `
    SELECT content, title, "chunkIndex"
    FROM "ArtifactRetrievalChunk"
    WHERE "projectId" = $1 AND "sourceKind" = $2 AND "sourceId" = $3
    ORDER BY "chunkIndex" ASC
    `,
    projectId,
    sourceKind,
    sourceId
  );

  if (!rows.length) {
    return NextResponse.json({
      chain: [],
      fullText: "",
      links: {},
      readerHeader: null as string | null,
      artifactCodeLabels: [] as string[]
    });
  }

  const sorted = [...rows].sort((a, b) => a.chunkIndex - b.chunkIndex);
  const mergedRaw =
    sorted.length === 1
      ? sorted[0]!.content
      : mergeOverlappingEmbedWindows(sorted.map(r => r.content));

  const extracted = extractTranscriptAndCodeLabelsFromArtifactBlob(mergedRaw);
  const fullText =
    extracted.transcript.trim() ||
    formatMergedArtifactChunks(sorted.map(r => r.content)).trim();

  const readerHeader =
    sourceKind !== "workflow_node"
      ? rows.find(r => r.title?.trim())?.title?.trim() ?? null
      : null;

  const links: {
    chunkPath?: string;
    interviewPath?: string;
  } = {};

  if (sourceKind === "workflow_node" && fullText.length > 0) {
    const seg = sourceId.match(/^([^:]+):([^:]+):c:(\d+)$/);
    if (seg) {
      const jobId = seg[1]!;
      const nodeId = seg[2]!;
      const chunkRow = await prisma.analysisChunk.findFirst({
        where: {
          projectId,
          sourceSynthesisJobId: jobId,
          workflowNodeId: nodeId,
          text: fullText
        },
        select: { id: true, interviewId: true }
      });
      if (chunkRow) {
        links.chunkPath = `/spaces/${spaceId}/projects/${projectId}/processing/coding/chunks/${chunkRow.id}`;
        if (chunkRow.interviewId) {
          links.interviewPath = `/spaces/${spaceId}/projects/${projectId}/collecting/evidence/sessions`;
        }
      }
    }
  }

  return NextResponse.json({
    chain: [],
    fullText,
    links,
    ...(readerHeader ? { readerHeader } : {}),
    ...(sourceKind === "workflow_node"
      ? { artifactCodeLabels: extracted.codeLabels }
      : {})
  });
}
