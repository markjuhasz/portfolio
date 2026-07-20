import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";
import { recomputeCodeCooccurrenceStats } from "@web/lib/coding-analytics";

type RouteParams = {
  params: Promise<{ projectId: string; chunkId: string }>;
};

/** List code assignments on this chunk. */
export async function GET(_request: Request, { params }: RouteParams) {
  const { projectId, chunkId } = await params;

  const chunk = await prisma.analysisChunk.findFirst({
    where: { id: chunkId, projectId },
    select: { id: true }
  });
  if (!chunk) {
    return NextResponse.json({ error: "Chunk not found" }, { status: 404 });
  }

  const rows = await prisma.chunkCodeAssignment.findMany({
    where: { chunkId },
    orderBy: { code: { label: "asc" } },
    select: {
      codeId: true,
      confidence: true,
      source: true,
      code: { select: { label: true } }
    }
  });

  return NextResponse.json({
    assignments: rows.map((r) => ({
      codeId: r.codeId,
      label: r.code.label,
      confidence: r.confidence,
      source: r.source
    }))
  });
}

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n));
}

function parseConfidenceInput(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number" && Number.isFinite(v)) return clamp01(v);
  if (typeof v === "string") {
    const t = v.trim();
    if (t === "") return null;
    const x = parseFloat(t);
    if (Number.isFinite(x)) return clamp01(x);
  }
  return null;
}

/**
 * Create or update a code assignment on this chunk (manual coding).
 * Body: { codeId: string, confidence?: number | null } — confidence in [0,1] or omitted/null.
 */
export async function POST(request: Request, { params }: RouteParams) {
  const { projectId, chunkId } = await params;
  const body = (await request.json().catch(() => null)) as {
    codeId?: unknown;
    confidence?: unknown;
  } | null;
  const codeId = typeof body?.codeId === "string" ? body.codeId.trim() : "";
  if (!codeId) {
    return NextResponse.json({ error: "codeId required" }, { status: 400 });
  }

  const chunk = await prisma.analysisChunk.findFirst({
    where: { id: chunkId, projectId },
    select: { id: true }
  });
  if (!chunk) {
    return NextResponse.json({ error: "Chunk not found" }, { status: 404 });
  }

  const code = await prisma.code.findFirst({
    where: { id: codeId, projectId },
    select: { id: true, label: true }
  });
  if (!code) {
    return NextResponse.json({ error: "Code not found in this project" }, { status: 404 });
  }

  const confidence = parseConfidenceInput(body?.confidence);

  const row = await prisma.chunkCodeAssignment.upsert({
    where: { chunkId_codeId: { chunkId, codeId } },
    create: {
      chunkId,
      codeId,
      confidence,
      source: "manual"
    },
    update: {
      confidence,
      source: "manual"
    },
    include: { code: { select: { id: true, label: true } } }
  });

  await recomputeCodeCooccurrenceStats(prisma, projectId);

  return NextResponse.json({
    assignment: {
      codeId: row.codeId,
      label: row.code.label,
      confidence: row.confidence,
      source: row.source
    }
  });
}

/** Remove assignment for this chunk + code. Query: ?codeId= */
export async function DELETE(request: Request, { params }: RouteParams) {
  const { projectId, chunkId } = await params;
  const codeId = new URL(request.url).searchParams.get("codeId")?.trim();
  if (!codeId) {
    return NextResponse.json({ error: "codeId query parameter required" }, { status: 400 });
  }

  const chunk = await prisma.analysisChunk.findFirst({
    where: { id: chunkId, projectId },
    select: { id: true }
  });
  if (!chunk) {
    return NextResponse.json({ error: "Chunk not found" }, { status: 404 });
  }

  const deleted = await prisma.chunkCodeAssignment.deleteMany({
    where: { chunkId, codeId }
  });
  if (deleted.count === 0) {
    return NextResponse.json({ error: "Assignment not found" }, { status: 404 });
  }

  await recomputeCodeCooccurrenceStats(prisma, projectId);
  return NextResponse.json({ ok: true });
}
