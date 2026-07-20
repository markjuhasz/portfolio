import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";
import { cleanEvidenceSurfaceText } from "@web/lib/evidence-text";

type RouteParams = {
  params: Promise<{ projectId: string; codebookId: string }>;
};

/**
 * Append a codebook sample chunk copied from an analysis chunk's text and
 * assignments that use codes from this codebook. Dedupes on cleaned text
 * (same as UI evidence cleaning).
 */
export async function POST(request: Request, { params }: RouteParams) {
  const { projectId, codebookId } = await params;
  const body = (await request.json().catch(() => null)) as {
    analysisChunkId?: unknown;
    notes?: unknown;
  } | null;

  const analysisChunkId =
    typeof body?.analysisChunkId === "string" ? body.analysisChunkId.trim() : "";
  if (!analysisChunkId) {
    return NextResponse.json({ error: "analysisChunkId required" }, { status: 400 });
  }

  const notes =
    typeof body?.notes === "string" && body.notes.trim() ? body.notes.trim() : null;

  const [codebook, chunk] = await Promise.all([
    prisma.codebook.findFirst({
      where: { id: codebookId, projectId },
      select: { id: true }
    }),
    prisma.analysisChunk.findFirst({
      where: { id: analysisChunkId, projectId },
      select: {
        id: true,
        text: true,
        assignments: {
          include: {
            code: { select: { id: true, codebookId: true } }
          }
        }
      }
    })
  ]);

  if (!codebook) {
    return NextResponse.json({ error: "Codebook not found" }, { status: 404 });
  }
  if (!chunk) {
    return NextResponse.json({ error: "Analysis chunk not found" }, { status: 404 });
  }

  const cleanedText = cleanEvidenceSurfaceText(chunk.text);
  if (!cleanedText) {
    return NextResponse.json({ error: "Chunk has no text to copy" }, { status: 400 });
  }

  const links: { codeId: string; confidence: number | null }[] = [];
  const seen = new Set<string>();
  for (const a of chunk.assignments) {
    if (a.code.codebookId !== codebookId) continue;
    if (seen.has(a.codeId)) continue;
    seen.add(a.codeId);
    links.push({
      codeId: a.codeId,
      confidence:
        typeof a.confidence === "number" && Number.isFinite(a.confidence)
          ? Math.max(0, Math.min(1, a.confidence))
          : null
    });
  }

  if (links.length === 0) {
    return NextResponse.json(
      {
        error:
          "No code assignments on this chunk use codes from the selected codebook. Assign codes from that codebook first, or pick another codebook."
      },
      { status: 400 }
    );
  }

  const existing = await prisma.codebookExampleChunk.findMany({
    where: { projectId, codebookId },
    select: { id: true, text: true }
  });
  for (const ex of existing) {
    if (cleanEvidenceSurfaceText(ex.text) === cleanedText) {
      return NextResponse.json(
        {
          skipped: true,
          reason: "duplicate_sample",
          message: "A sample with the same cleaned text already exists in this codebook."
        },
        { status: 409 }
      );
    }
  }

  const agg = await prisma.codebookExampleChunk.aggregate({
    where: { projectId, codebookId },
    _max: { sortOrder: true }
  });
  const nextOrder = (agg._max.sortOrder ?? -1) + 1;

  const created = await prisma.$transaction(async tx => {
    const row = await tx.codebookExampleChunk.create({
      data: {
        projectId,
        codebookId,
        text: cleanedText,
        notes,
        sortOrder: nextOrder
      },
      select: { id: true, text: true, notes: true, sortOrder: true }
    });
    for (const l of links) {
      await tx.codebookExampleChunkCode.create({
        data: {
          exampleChunkId: row.id,
          codeId: l.codeId,
          confidence: l.confidence
        }
      });
    }
    return row;
  });

  return NextResponse.json({
    exampleChunk: created
  });
}
