import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";

type RouteParams = {
  params: Promise<{ projectId: string }>;
};

/**
 * Deletes all analysis chunks for the given interviews (sessions), scoped to the project.
 * Cascades remove code assignments and observation links via Prisma relations.
 */
export async function POST(request: Request, { params }: RouteParams) {
  const { projectId } = await params;
  const body = (await request.json().catch(() => null)) as {
    interviewIds?: unknown;
  } | null;
  const raw = body?.interviewIds;
  const interviewIds = Array.isArray(raw)
    ? raw.filter((x): x is string => typeof x === "string" && x.trim().length > 0)
    : [];

  if (interviewIds.length === 0) {
    return NextResponse.json({ error: "interviewIds required" }, { status: 400 });
  }

  const valid = await prisma.interview.findMany({
    where: { projectId, id: { in: interviewIds } },
    select: { id: true }
  });
  const validSet = new Set(valid.map((v) => v.id));
  const allowed = interviewIds.filter((id) => validSet.has(id));
  if (allowed.length === 0) {
    return NextResponse.json({ error: "No matching interviews in project" }, { status: 400 });
  }

  const result = await prisma.analysisChunk.deleteMany({
    where: { projectId, interviewId: { in: allowed } }
  });

  return NextResponse.json({
    ok: true,
    deleted: result.count,
    interviewIds: allowed
  });
}
