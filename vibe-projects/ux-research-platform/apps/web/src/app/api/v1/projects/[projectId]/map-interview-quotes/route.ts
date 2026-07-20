import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { buildStableQuoteId } from "@db/stable-quote-id";
import { prisma } from "@web/lib/prisma";

type RouteParams = {
  params: Promise<{ projectId: string }>;
};

const PIPELINE = "project-map-quote";

/**
 * Create a standalone AnalysisChunk for a verbatim interview quote captured from the project map
 * (not tied to an existing interview transcript row).
 */
export async function POST(request: Request, { params }: RouteParams) {
  const { projectId } = await params;
  const body = (await request.json().catch(() => null)) as {
    quoteText?: unknown;
    saidBy?: unknown;
    saidAt?: unknown;
  } | null;

  const quoteText = typeof body?.quoteText === "string" ? body.quoteText.trim() : "";
  const saidBy = typeof body?.saidBy === "string" ? body.saidBy.trim() : "";
  const saidAtRaw = typeof body?.saidAt === "string" ? body.saidAt.trim() : "";

  if (!quoteText) {
    return NextResponse.json({ error: "quoteText is required" }, { status: 400 });
  }
  if (!saidBy) {
    return NextResponse.json({ error: "saidBy is required" }, { status: 400 });
  }
  if (!saidAtRaw) {
    return NextResponse.json({ error: "saidAt is required" }, { status: 400 });
  }

  const saidAt = new Date(saidAtRaw);
  if (Number.isNaN(saidAt.getTime())) {
    return NextResponse.json({ error: "saidAt must be a valid date-time" }, { status: 400 });
  }

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true }
  });
  if (!project) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const maxSeq = await prisma.analysisChunk.aggregate({
    where: { projectId, pipelineType: PIPELINE },
    _max: { sequenceIndex: true }
  });
  const sequenceIndex = (maxSeq._max.sequenceIndex ?? -1) + 1;

  const workflowNodeId = `project-map-${randomUUID()}`;
  const stableQuoteId = buildStableQuoteId({
    projectId,
    projectInline: true,
    workflowNodeId,
    sequenceIndex,
    text: quoteText
  });

  try {
    const chunk = await prisma.analysisChunk.create({
      data: {
        projectId,
        interviewId: null,
        feedbackItemId: null,
        text: quoteText,
        speakerSummary: saidBy,
        capturedAt: saidAt,
        sequenceIndex,
        stableQuoteId,
        pipelineType: PIPELINE,
        method: "manual-map",
        sourceRecordId: projectId,
        workflowNodeId
      },
      select: {
        id: true,
        stableQuoteId: true,
        sequenceIndex: true
      }
    });

    return NextResponse.json(
      {
        chunk: {
          id: chunk.id,
          stableQuoteId: chunk.stableQuoteId,
          sequenceIndex: chunk.sequenceIndex
        }
      },
      { status: 201 }
    );
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (msg.includes("Unique constraint") || msg.includes("unique constraint")) {
      return NextResponse.json(
        { error: "Could not allocate stable chunk id; try again." },
        { status: 409 }
      );
    }
    throw e;
  }
}
