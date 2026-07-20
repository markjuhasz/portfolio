import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";

type RouteParams = {
  params: Promise<{ projectId: string; codebookId: string }>;
};

type UpsertCode = {
  id?: string;
  /** Client-only key for new codes so sample chunks can link before first save */
  tempKey?: string;
  label: string;
  description?: string | null;
  sortOrder?: number;
};

type UpsertExampleLink = {
  codeId?: string | null;
  codeTempKey?: string | null;
  confidence?: number | null;
};

type UpsertExample = {
  id?: string;
  text: string;
  notes?: string | null;
  sortOrder?: number;
  codeLinks?: UpsertExampleLink[];
  /** Legacy single-code payload */
  codeId?: string | null;
  codeTempKey?: string | null;
};

function clampConfidence01(n: unknown): number | null {
  if (typeof n !== "number" || !Number.isFinite(n)) return null;
  return Math.max(0, Math.min(1, n));
}

function resolveExampleCodeLinks(
  ex: UpsertExample,
  tempKeyToCodeId: Map<string, string>,
  validCodeIds: Set<string>
): { codeId: string; confidence: number | null }[] {
  const raw: UpsertExampleLink[] =
    Array.isArray(ex.codeLinks) && ex.codeLinks.length > 0
      ? ex.codeLinks
      : [{ codeId: ex.codeId, codeTempKey: ex.codeTempKey, confidence: null }];
  const seen = new Set<string>();
  const out: { codeId: string; confidence: number | null }[] = [];
  for (const link of raw) {
    let codeId: string | null = null;
    if (typeof link.codeId === "string" && validCodeIds.has(link.codeId)) {
      codeId = link.codeId;
    } else if (typeof link.codeTempKey === "string" && link.codeTempKey.trim()) {
      const r = tempKeyToCodeId.get(link.codeTempKey.trim());
      if (r && validCodeIds.has(r)) codeId = r;
    }
    if (!codeId || seen.has(codeId)) continue;
    seen.add(codeId);
    out.push({ codeId, confidence: clampConfidence01(link.confidence) });
  }
  return out;
}

async function loadCodebook(projectId: string, codebookId: string) {
  return prisma.codebook.findFirst({
    where: { id: codebookId, projectId },
    include: {
      codes: { orderBy: [{ sortOrder: "asc" }, { label: "asc" }] },
      sampleChunks: {
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        include: {
          codeLinks: {
            include: { code: { select: { id: true, label: true } } }
          }
        }
      }
    }
  });
}

export async function GET(_request: Request, { params }: RouteParams) {
  const { projectId, codebookId } = await params;
  const row = await loadCodebook(projectId, codebookId);
  if (!row) {
    return NextResponse.json({ error: "Codebook not found" }, { status: 404 });
  }
  return NextResponse.json(row);
}

export async function PATCH(request: Request, { params }: RouteParams) {
  const { projectId, codebookId } = await params;
  const body = (await request.json().catch(() => null)) as
    | {
        name?: string;
        description?: string | null;
        codes?: UpsertCode[];
        sampleChunks?: UpsertExample[];
      }
    | null;
  const existing = await prisma.codebook.findFirst({
    where: { id: codebookId, projectId },
    select: { id: true, name: true }
  });
  if (!existing) {
    return NextResponse.json({ error: "Codebook not found" }, { status: 404 });
  }

  const nextName =
    typeof body?.name === "string" && body.name.trim()
      ? body.name.trim()
      : existing.name;
  const nextDescription =
    typeof body?.description === "string" ? body.description : null;

  const codes = Array.isArray(body?.codes) ? body!.codes! : [];
  const sampleChunks = Array.isArray(body?.sampleChunks) ? body!.sampleChunks! : [];

  await prisma.$transaction(async tx => {
    await tx.codebook.update({
      where: { id: codebookId },
      data: { name: nextName, description: nextDescription }
    });

    const prevCodes = await tx.code.findMany({
      where: { projectId, codebookId },
      select: { id: true }
    });
    const keepCodeIds = new Set<string>();
    const tempKeyToCodeId = new Map<string, string>();
    for (let i = 0; i < codes.length; i++) {
      const c = codes[i]!;
      const label = typeof c.label === "string" ? c.label.trim() : "";
      if (!label) continue;
      const data = {
        label,
        description: typeof c.description === "string" ? c.description : null,
        sortOrder: typeof c.sortOrder === "number" ? c.sortOrder : i
      };
      const tk =
        typeof c.tempKey === "string" && c.tempKey.trim() ? c.tempKey.trim() : null;
      if (typeof c.id === "string" && c.id.trim()) {
        const row = await tx.code.update({
          where: { id: c.id },
          data
        });
        keepCodeIds.add(row.id);
        if (tk) tempKeyToCodeId.set(tk, row.id);
      } else {
        const row = await tx.code.create({
          data: { ...data, projectId, codebookId }
        });
        keepCodeIds.add(row.id);
        if (tk) tempKeyToCodeId.set(tk, row.id);
      }
    }
    const removeCodes = prevCodes
      .map(x => x.id)
      .filter(id => !keepCodeIds.has(id));
    if (removeCodes.length > 0) {
      await tx.code.deleteMany({ where: { id: { in: removeCodes } } });
    }

    const validCodeIds = new Set(
      (
        await tx.code.findMany({
          where: { projectId, codebookId },
          select: { id: true }
        })
      ).map(x => x.id)
    );

    const prevExamples = await tx.codebookExampleChunk.findMany({
      where: { projectId, codebookId },
      select: { id: true }
    });
    const keepExampleIds = new Set<string>();
    for (let i = 0; i < sampleChunks.length; i++) {
      const ex = sampleChunks[i]!;
      const text = typeof ex.text === "string" ? ex.text.trim() : "";
      if (!text) continue;
      const data = {
        text,
        notes: typeof ex.notes === "string" ? ex.notes : null,
        sortOrder: typeof ex.sortOrder === "number" ? ex.sortOrder : i
      };
      let row: { id: string };
      if (typeof ex.id === "string" && ex.id.trim()) {
        row = await tx.codebookExampleChunk.update({
          where: { id: ex.id },
          data
        });
        keepExampleIds.add(row.id);
      } else {
        row = await tx.codebookExampleChunk.create({
          data: { ...data, projectId, codebookId }
        });
        keepExampleIds.add(row.id);
      }
      await tx.codebookExampleChunkCode.deleteMany({
        where: { exampleChunkId: row.id }
      });
      const resolvedLinks = resolveExampleCodeLinks(
        ex,
        tempKeyToCodeId,
        validCodeIds
      );
      for (const l of resolvedLinks) {
        await tx.codebookExampleChunkCode.create({
          data: {
            exampleChunkId: row.id,
            codeId: l.codeId,
            confidence: l.confidence
          }
        });
      }
    }
    const removeExamples = prevExamples
      .map(x => x.id)
      .filter(id => !keepExampleIds.has(id));
    if (removeExamples.length > 0) {
      await tx.codebookExampleChunk.deleteMany({ where: { id: { in: removeExamples } } });
    }
  });

  const row = await loadCodebook(projectId, codebookId);
  return NextResponse.json(row);
}

export async function DELETE(_request: Request, { params }: RouteParams) {
  const { projectId, codebookId } = await params;
  const existing = await prisma.codebook.findFirst({
    where: { id: codebookId, projectId },
    select: { id: true }
  });
  if (!existing) {
    return NextResponse.json({ error: "Codebook not found" }, { status: 404 });
  }
  await prisma.codebook.delete({ where: { id: codebookId } });
  return NextResponse.json({ ok: true });
}

