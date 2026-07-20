import { NextResponse } from "next/server";

import { prisma } from "@web/lib/prisma";

type RouteParams = {
  params: Promise<{ projectId: string }>;
};

export async function GET(_request: Request, { params }: RouteParams) {
  const { projectId } = await params;

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true }
  });
  if (!project) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const types = await prisma.feedbackSourceType.findMany({
    where: { projectId },
    orderBy: [{ sortOrder: "asc" }, { label: "asc" }],
    select: {
      id: true,
      label: true,
      sortOrder: true,
      archivedAt: true,
      createdAt: true,
      updatedAt: true
    }
  });

  return NextResponse.json({ types });
}

export async function POST(request: Request, { params }: RouteParams) {
  const { projectId } = await params;
  const body = (await request.json().catch(() => null)) as { label?: unknown } | null;
  const label = typeof body?.label === "string" ? body.label.trim().slice(0, 200) : "";
  if (!label) {
    return NextResponse.json({ error: "label is required" }, { status: 400 });
  }

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true }
  });
  if (!project) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const maxOrder = await prisma.feedbackSourceType.aggregate({
    where: { projectId },
    _max: { sortOrder: true }
  });
  const sortOrder = (maxOrder._max.sortOrder ?? -1) + 1;

  const created = await prisma.feedbackSourceType.create({
    data: {
      projectId,
      label,
      sortOrder
    },
    select: {
      id: true,
      label: true,
      sortOrder: true,
      archivedAt: true,
      createdAt: true,
      updatedAt: true
    }
  });

  return NextResponse.json({ type: created }, { status: 201 });
}
