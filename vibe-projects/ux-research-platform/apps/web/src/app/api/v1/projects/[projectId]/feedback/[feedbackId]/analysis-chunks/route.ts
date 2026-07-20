import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { buildStableQuoteId } from "@db/stable-quote-id";
import { prisma } from "@web/lib/prisma";

type RouteParams = {
  params: Promise<{ projectId: string; feedbackId: string }>;
};

function parseOptionalInt(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number" && Number.isFinite(v)) return Math.floor(v);
  if (typeof v === "string") {
    const n = parseInt(v, 10);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/**
 * Create an AnalysisChunk from feedback text selection (manual coding entry point).
 * Body: { text, startCharIndex?, endCharIndex? }
 */
export async function POST(request: Request, { params }: RouteParams) {
  const { projectId, feedbackId } = await params;
  const body = (await request.json().catch(() => null)) as {
    text?: unknown;
    startCharIndex?: unknown;
    endCharIndex?: unknown;
  } | null;

  const text = typeof body?.text === "string" ? body.text.trim() : "";
  if (!text) {
    return NextResponse.json({ error: "text is required" }, { status: 400 });
  }

  const fb = await prisma.feedbackItem.findFirst({
    where: { id: feedbackId, projectId },
    select: { id: true, projectId: true }
  });
  if (!fb || !fb.projectId) {
    return NextResponse.json({ error: "Feedback not found" }, { status: 404 });
  }

  const startCharIndex = parseOptionalInt(body?.startCharIndex);
  const endCharIndex = parseOptionalInt(body?.endCharIndex);

  const maxSeq = await prisma.analysisChunk.aggregate({
    where: { feedbackItemId: feedbackId },
    _max: { sequenceIndex: true }
  });
  const sequenceIndex = (maxSeq._max.sequenceIndex ?? -1) + 1;

  const workflowNodeId = `manual-${randomUUID()}`;
  const stableQuoteId = buildStableQuoteId({
    projectId: fb.projectId as string,
    feedbackItemId: feedbackId,
    workflowNodeId,
    sequenceIndex,
    text
  });

  try {
    const chunk = await prisma.analysisChunk.create({
      data: {
        projectId: fb.projectId,
        feedbackItemId: feedbackId,
        text,
        startCharIndex: startCharIndex ?? undefined,
        endCharIndex: endCharIndex ?? undefined,
        sequenceIndex,
        stableQuoteId,
        pipelineType: "manual-ui",
        method: "manual",
        sourceRecordId: feedbackId,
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
