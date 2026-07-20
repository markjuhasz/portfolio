import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";

type RouteParams = {
  params: Promise<{ projectId: string; chunkId: string }>;
};

function scoreChunkForCode(chunkText: string, codeLabel: string): number {
  const text = chunkText.toLowerCase();
  const tokens = codeLabel
    .toLowerCase()
    .split(/[^a-z0-9]+/i)
    .filter(Boolean);
  if (tokens.length === 0) return 0;
  let hit = 0;
  for (const t of tokens) {
    if (text.includes(t)) hit += 1;
  }
  return hit / tokens.length;
}

export async function GET(_request: Request, { params }: RouteParams) {
  const { projectId, chunkId } = await params;
  const rows = await prisma.codeSuggestion.findMany({
    where: { projectId, chunkId },
    include: { code: { select: { id: true, label: true, description: true } } },
    orderBy: [{ status: "asc" }, { confidence: "desc" }, { createdAt: "desc" }],
    take: 40
  });
  return NextResponse.json({ suggestions: rows });
}

export async function POST(_request: Request, { params }: RouteParams) {
  const { projectId, chunkId } = await params;
  const chunk = await prisma.analysisChunk.findFirst({
    where: { projectId, id: chunkId },
    select: { id: true, text: true }
  });
  if (!chunk) {
    return NextResponse.json({ error: "Chunk not found" }, { status: 404 });
  }

  const [codes, assigned] = await Promise.all([
    prisma.code.findMany({
      where: { projectId },
      select: { id: true, label: true, description: true },
      orderBy: [{ sortOrder: "asc" }, { label: "asc" }]
    }),
    prisma.chunkCodeAssignment.findMany({
      where: { chunkId },
      select: { codeId: true }
    })
  ]);
  const assignedSet = new Set(assigned.map(a => a.codeId));

  const ranked = codes
    .map(c => ({ code: c, confidence: scoreChunkForCode(chunk.text, c.label) }))
    .filter(x => x.confidence > 0 && !assignedSet.has(x.code.id))
    .sort((a, b) => b.confidence - a.confidence)
    .slice(0, 8);

  await prisma.codeSuggestion.deleteMany({
    where: { projectId, chunkId, status: "pending", source: "ai-heuristic" }
  });

  if (ranked.length === 0) {
    return NextResponse.json({ suggestions: [] });
  }

  const created = await prisma.$transaction(
    ranked.map(r =>
      prisma.codeSuggestion.create({
        data: {
          projectId,
          chunkId,
          codeId: r.code.id,
          confidence: Number(r.confidence.toFixed(3)),
          rationale: `Matched terminology from code label "${r.code.label}" in chunk text.`,
          model: "heuristic",
          modelVersion: "v1",
          status: "pending",
          source: "ai-heuristic"
        },
        include: { code: { select: { id: true, label: true, description: true } } }
      })
    )
  );

  return NextResponse.json({ suggestions: created }, { status: 201 });
}
