import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";

type RouteParams = {
  params: Promise<{ projectId: string; chunkId: string }>;
};

export async function PATCH(request: Request, { params }: RouteParams) {
  const { projectId, chunkId } = await params;

  const chunk = await prisma.analysisChunk.findFirst({
    where: { id: chunkId, projectId },
    select: { id: true }
  });
  if (!chunk) {
    return NextResponse.json({ error: "Chunk not found" }, { status: 404 });
  }

  const body = (await request.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  const text = typeof body?.text === "string" ? body.text : null;
  const pipelineType = typeof body?.pipelineType === "string" ? body.pipelineType : undefined;
  const method = typeof body?.method === "string" ? body.method : undefined;
  const participantId = typeof body?.participantId === "string" ? body.participantId : undefined;
  const sourceRecordId =
    typeof body?.sourceRecordId === "string" ? body.sourceRecordId : undefined;
  const capturedAtRaw = typeof body?.capturedAt === "string" ? body.capturedAt : undefined;
  const capturedAt = capturedAtRaw ? new Date(capturedAtRaw) : undefined;
  if (text == null && pipelineType === undefined && method === undefined) {
    return NextResponse.json({ error: "Missing text" }, { status: 400 });
  }

  const updated = await prisma.analysisChunk.update({
    where: { id: chunkId },
    data: {
      ...(text != null ? { text } : {}),
      ...(pipelineType !== undefined ? { pipelineType } : {}),
      ...(method !== undefined ? { method } : {}),
      ...(participantId !== undefined ? { participantId: participantId || null } : {}),
      ...(sourceRecordId !== undefined ? { sourceRecordId } : {}),
      ...(capturedAt !== undefined && !Number.isNaN(capturedAt.getTime()) ? { capturedAt } : {})
    },
    select: {
      id: true,
      text: true,
      stableQuoteId: true,
      pipelineType: true,
      sourceRecordId: true,
      method: true,
      sequenceIndex: true,
      interviewId: true
    }
  });

  return NextResponse.json(updated);
}

export async function DELETE(_request: Request, { params }: RouteParams) {
  const { projectId, chunkId } = await params;

  const chunk = await prisma.analysisChunk.findFirst({
    where: { id: chunkId, projectId },
    select: { id: true }
  });
  if (!chunk) {
    return NextResponse.json({ error: "Chunk not found" }, { status: 404 });
  }

  await prisma.analysisChunk.delete({
    where: { id: chunkId }
  });

  return NextResponse.json({ ok: true });
}
