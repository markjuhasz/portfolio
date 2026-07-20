import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";

type RouteParams = {
  params: Promise<{ projectId: string }>;
};

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n));
}

export async function POST(request: Request, { params }: RouteParams) {
  const { projectId } = await params;
  const body = (await request.json().catch(() => null)) as {
    name?: unknown;
    summary?: unknown;
    confidence?: unknown;
  } | null;

  const name = typeof body?.name === "string" ? body.name.trim() : "";
  const summary =
    typeof body?.summary === "string" && body.summary.trim() ? body.summary.trim() : null;
  const confRaw = body?.confidence;
  const confidence =
    typeof confRaw === "number" && Number.isFinite(confRaw)
      ? clamp01(confRaw)
      : typeof confRaw === "string" && confRaw.trim() !== ""
        ? clamp01(parseFloat(confRaw))
        : null;

  if (!name) {
    return NextResponse.json({ error: "name is required" }, { status: 400 });
  }

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true }
  });
  if (!project) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const created = await prisma.observation.create({
    data: {
      projectId,
      name: name.slice(0, 500),
      summary: summary ? summary.slice(0, 8000) : null,
      confidence
    },
    select: { id: true, name: true, summary: true, confidence: true }
  });

  return NextResponse.json({ observation: created }, { status: 201 });
}
