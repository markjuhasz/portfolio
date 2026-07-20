import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";

type RouteParams = {
  params: Promise<{ projectId: string }>;
};

/**
 * Lazy-load body for `ResearchEmbedding` RAG rows (`evidence://highlight|transcript_*`),
 * matching artifact-source / evidence-chain shape for project chat.
 */
export async function GET(request: Request, { params }: RouteParams) {
  const { projectId } = await params;
  const { searchParams } = new URL(request.url);
  const sourceType = searchParams.get("sourceType")?.trim() ?? "";
  const sourceId = searchParams.get("sourceId")?.trim() ?? "";

  if (!sourceType || !sourceId) {
    return NextResponse.json(
      { error: "Provide sourceType and sourceId query parameters" },
      { status: 400 }
    );
  }

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true, organization: { select: { slug: true } } }
  });
  if (!project) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const spaceId = project.organization.slug;

  const row = await prisma.researchEmbedding.findFirst({
    where: {
      projectId,
      sourceType,
      sourceId
    },
    select: {
      content: true,
      interviewId: true
    }
  });

  if (!row) {
    return NextResponse.json({
      chain: [],
      fullText: "",
      links: {},
      readerHeader: null as string | null
    });
  }

  const links: {
    chunkPath?: string;
    interviewPath?: string;
  } = {};

  links.interviewPath = `/spaces/${spaceId}/projects/${projectId}/collecting/evidence/sessions`;

  if (row.interviewId) {
    links.chunkPath = `/spaces/${spaceId}/projects/${projectId}/collecting/evidence/sessions`;
  }

  const readerHeader =
    sourceType === "highlight"
      ? "Highlight quote"
      : sourceType === "transcript_segment"
        ? "Transcript excerpt"
        : sourceType === "transcript_window"
          ? "Transcript window"
          : "Evidence";

  return NextResponse.json({
    chain: [],
    fullText: row.content?.trim() ?? "",
    links,
    readerHeader
  });
}
