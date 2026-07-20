import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";
import { mergeCodesInTransaction } from "@web/lib/code-operations";
import { recomputeCodeCooccurrenceStats } from "@web/lib/coding-analytics";

type RouteParams = {
  params: Promise<{ projectId: string }>;
};

export async function POST(request: Request, { params }: RouteParams) {
  const { projectId } = await params;
  const body = (await request.json().catch(() => null)) as
    | {
        targetCodeId?: string;
        sourceCodeIds?: string[];
        auditNote?: string;
      }
    | null;

  const targetCodeId = typeof body?.targetCodeId === "string" ? body.targetCodeId.trim() : "";
  const sourceCodeIds = Array.isArray(body?.sourceCodeIds)
    ? body!.sourceCodeIds!.filter((x): x is string => typeof x === "string" && !!x.trim())
    : [];

  if (!targetCodeId || sourceCodeIds.length === 0) {
    return NextResponse.json(
      { error: "targetCodeId and non-empty sourceCodeIds are required" },
      { status: 400 }
    );
  }

  try {
    await prisma.$transaction(async tx => {
      await mergeCodesInTransaction(tx, {
        projectId,
        targetCodeId,
        sourceCodeIds,
        auditNote: typeof body?.auditNote === "string" ? body.auditNote : undefined
      });
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Merge failed";
    return NextResponse.json({ error: msg }, { status: 400 });
  }

  await recomputeCodeCooccurrenceStats(prisma, projectId);

  return NextResponse.json({ ok: true });
}
