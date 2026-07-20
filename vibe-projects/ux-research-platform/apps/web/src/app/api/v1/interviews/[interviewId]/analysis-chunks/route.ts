import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { buildStableQuoteId } from "@db/stable-quote-id";
import { prisma } from "@web/lib/prisma";

type RouteParams = {
  params: Promise<{ interviewId: string }>;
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
 * Create an AnalysisChunk from transcript selection (manual coding entry point).
 * Body: { text, startCharIndex?, endCharIndex?, transcriptSegmentId? }
 */
export async function POST(request: Request, { params }: RouteParams) {
  const { interviewId } = await params;
  const body = (await request.json().catch(() => null)) as {
    text?: unknown;
    startCharIndex?: unknown;
    endCharIndex?: unknown;
    transcriptSegmentId?: unknown;
  } | null;

  const text = typeof body?.text === "string" ? body.text.trim() : "";
  if (!text) {
    return NextResponse.json({ error: "text is required" }, { status: 400 });
  }

  const interview = await prisma.interview.findUnique({
    where: { id: interviewId },
    select: { id: true, projectId: true }
  });
  if (!interview) {
    return NextResponse.json({ error: "Interview not found" }, { status: 404 });
  }

  const startCharIndex = parseOptionalInt(body?.startCharIndex);
  const endCharIndex = parseOptionalInt(body?.endCharIndex);
  const transcriptSegmentIdRaw =
    typeof body?.transcriptSegmentId === "string" ? body.transcriptSegmentId.trim() : "";
  const transcriptSegmentId = transcriptSegmentIdRaw || null;

  let transcriptSegmentIdValidated: string | null = null;
  let speakerSummary: string | null = null;

  if (transcriptSegmentId) {
    const seg = await prisma.transcriptSegment.findFirst({
      where: {
        id: transcriptSegmentId,
        transcript: { interviewId }
      },
      select: { id: true, speakerLabel: true }
    });
    if (!seg) {
      return NextResponse.json(
        { error: "transcriptSegmentId not found for this interview" },
        { status: 400 }
      );
    }
    transcriptSegmentIdValidated = seg.id;
    speakerSummary = seg.speakerLabel?.trim() || null;
  }

  const maxSeq = await prisma.analysisChunk.aggregate({
    where: { interviewId },
    _max: { sequenceIndex: true }
  });
  const sequenceIndex = (maxSeq._max.sequenceIndex ?? -1) + 1;

  const workflowNodeId = `manual-${randomUUID()}`;
  const stableQuoteId = buildStableQuoteId({
    projectId: interview.projectId,
    interviewId,
    workflowNodeId,
    sequenceIndex,
    text
  });

  try {
    const chunk = await prisma.analysisChunk.create({
      data: {
        projectId: interview.projectId,
        interviewId,
        text,
        startCharIndex: startCharIndex ?? undefined,
        endCharIndex: endCharIndex ?? undefined,
        transcriptSegmentId: transcriptSegmentIdValidated,
        speakerSummary,
        sequenceIndex,
        stableQuoteId,
        pipelineType: "manual-ui",
        method: "manual",
        sourceRecordId: interviewId,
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
