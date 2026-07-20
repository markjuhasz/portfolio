import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";

type RouteParams = {
  params: Promise<{ projectId: string }>;
};

export async function POST(request: Request, { params }: RouteParams) {
  const { projectId } = await params;
  const body = (await request.json().catch(() => null)) as {
    title?: unknown;
    bodyText?: unknown;
  } | null;

  const title = typeof body?.title === "string" ? body.title.trim().slice(0, 500) : null;
  const bodyText = typeof body?.bodyText === "string" ? body.bodyText.trim() : "";
  if (!bodyText) {
    return NextResponse.json({ error: "bodyText is required" }, { status: 400 });
  }

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true }
  });
  if (!project) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const row = await prisma.manualEvidence.create({
    data: {
      projectId,
      title: title || null,
      bodyText
    },
    select: { id: true, title: true, bodyText: true, createdAt: true, updatedAt: true }
  });

  return NextResponse.json({ manualEvidence: row }, { status: 201 });
}
