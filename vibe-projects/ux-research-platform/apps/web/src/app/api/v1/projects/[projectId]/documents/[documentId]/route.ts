import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";

type RouteParams = {
  params: Promise<{ projectId: string; documentId: string }>;
};

export async function PATCH(request: Request, { params }: RouteParams) {
  const { projectId, documentId } = await params;
  const doc = await prisma.projectDocument.findUnique({
    where: { id: documentId },
    select: { id: true, projectId: true }
  });
  if (!doc || doc.projectId !== projectId) {
    return NextResponse.json({ error: "Document not found" }, { status: 404 });
  }

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const patch: {
    title?: string;
    contentMarkdown?: string | null;
    creatorLabel?: string | null;
  } = {};

  if (typeof body.title === "string") {
    const t = body.title.trim();
    if (t.length > 0) patch.title = t.slice(0, 500);
  }
  if (typeof body.contentMarkdown === "string") {
    patch.contentMarkdown = body.contentMarkdown;
  }
  if (body.creatorLabel === null) {
    patch.creatorLabel = null;
  } else if (typeof body.creatorLabel === "string") {
    const c = body.creatorLabel.trim();
    patch.creatorLabel = c.length > 0 ? c.slice(0, 200) : null;
  }

  if (Object.keys(patch).length === 0) {
    return NextResponse.json({ error: "No valid fields to update" }, { status: 400 });
  }

  const updated = await prisma.projectDocument.update({
    where: { id: documentId },
    data: patch,
    select: {
      id: true,
      title: true,
      kind: true,
      origin: true,
      creatorLabel: true,
      contentMarkdown: true,
      updatedAt: true
    }
  });

  return NextResponse.json(updated);
}
