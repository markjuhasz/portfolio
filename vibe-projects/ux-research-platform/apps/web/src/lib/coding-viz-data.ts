import { prisma } from "@web/lib/prisma";

export type CodingVizCode = {
  id: string;
  label: string;
  description: string | null;
  sortOrder: number | null;
};

export type CodingVizChunk = {
  id: string;
  text: string;
  speakerSummary: string | null;
  sequenceIndex: number | null;
  createdAt: Date;
  assignments: { codeId: string; confidence: number | null }[];
  interview: { id: string; title: string | null } | null;
};

export type CodingVizMatrixRow = {
  chunk: CodingVizChunk;
  cells: Map<string, number>;
};

export type CodingVizData = {
  project: { id: string; name: string };
  codes: CodingVizCode[];
  chunks: CodingVizChunk[];
  interviews: { id: string; title: string | null }[];
  matrix: CodingVizMatrixRow[];
  maxVal: number;
  codeById: Map<string, CodingVizCode>;
};

export async function loadCodingVizData(projectId: string): Promise<CodingVizData | null> {
  const [project, codesRaw, chunksRaw, interviews] = await Promise.all([
    prisma.project.findUnique({
      where: { id: projectId },
      select: { id: true, name: true }
    }),
    prisma.code.findMany({
      where: { projectId, codebookId: { not: null } },
      orderBy: [{ sortOrder: "asc" }, { label: "asc" }]
    }),
    prisma.analysisChunk.findMany({
      where: { projectId },
      orderBy: [{ sequenceIndex: "asc" }, { createdAt: "asc" }],
      take: 200,
      include: {
        assignments: true,
        interview: { select: { id: true, title: true } }
      }
    }),
    prisma.interview.findMany({
      where: { projectId },
      select: { id: true, title: true },
      orderBy: [{ updatedAt: "desc" }]
    })
  ]);

  if (!project) {
    return null;
  }

  const codes: CodingVizCode[] = codesRaw.map(c => ({
    id: c.id,
    label: c.label,
    description: c.description,
    sortOrder: c.sortOrder
  }));

  const chunks: CodingVizChunk[] = chunksRaw.map(ch => ({
    id: ch.id,
    text: ch.text,
    speakerSummary: ch.speakerSummary,
    sequenceIndex: ch.sequenceIndex,
    createdAt: ch.createdAt,
    assignments: ch.assignments.map(a => ({
      codeId: a.codeId,
      confidence: a.confidence
    })),
    interview: ch.interview
  }));

  const codeById = new Map(codes.map(c => [c.id, c]));
  const codebookCodeIdSet = new Set(codes.map(c => c.id));

  const matrix: CodingVizMatrixRow[] = chunks.map(ch => {
    const row = new Map<string, number>();
    for (const a of ch.assignments) {
      if (!codebookCodeIdSet.has(a.codeId)) continue;
      const prev = row.get(a.codeId) ?? 0;
      row.set(a.codeId, prev + (a.confidence ?? 1));
    }
    return { chunk: ch, cells: row };
  });

  const maxVal = Math.max(0.001, ...matrix.flatMap(m => [...m.cells.values()]));

  return {
    project,
    codes,
    chunks,
    interviews,
    matrix,
    maxVal,
    codeById
  };
}
