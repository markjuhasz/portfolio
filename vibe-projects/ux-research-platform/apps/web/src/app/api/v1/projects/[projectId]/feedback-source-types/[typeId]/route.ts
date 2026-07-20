import { NextResponse } from "next/server";

import { prisma } from "@web/lib/prisma";

type RouteParams = {
  params: Promise<{ projectId: string; typeId: string }>;
};

export async function PATCH(request: Request, { params }: RouteParams) {
  const { projectId, typeId } = await params;
  const body = (await request.json().catch(() => null)) as {
    label?: unknown;
    sortOrder?: unknown;
    archivedAt?: unknown;
  } | null;

  const existing = await prisma.feedbackSourceType.findFirst({
    where: { id: typeId, projectId },
    select: { id: true }
  });
  if (!existing) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const data: { label?: string; sortOrder?: number; archivedAt?: Date | null } = {};

  if (body && "label" in body) {
    if (typeof body.label !== "string") {
      return NextResponse.json({ error: "label must be a string" }, { status: 400 });
    }
    const label = body.label.trim().slice(0, 200);
    if (!label) {
      return NextResponse.json({ error: "label cannot be empty" }, { status: 400 });
    }
    data.label = label;
  }

  if (body && "sortOrder" in body) {
    if (typeof body.sortOrder !== "number" || !Number.isFinite(body.sortOrder)) {
      return NextResponse.json({ error: "sortOrder must be a number" }, { status: 400 });
    }
    data.sortOrder = Math.round(body.sortOrder);
  }

  if (body && "archivedAt" in body) {
    if (body.archivedAt === null) {
      data.archivedAt = null;
    } else if (typeof body.archivedAt === "string") {
      const d = new Date(body.archivedAt);
      if (Number.isNaN(d.getTime())) {
        return NextResponse.json({ error: "Invalid archivedAt" }, { status: 400 });
      }
      data.archivedAt = d;
    } else if (typeof body.archivedAt === "boolean" && body.archivedAt === true) {
      data.archivedAt = new Date();
    } else {
      return NextResponse.json({ error: "archivedAt must be null, ISO string, or true" }, { status: 400 });
    }
  }

  if (Object.keys(data).length === 0) {
    return NextResponse.json({ error: "No updates" }, { status: 400 });
  }

  const updated = await prisma.feedbackSourceType.update({
    where: { id: typeId },
    data,
    select: {
      id: true,
      label: true,
      sortOrder: true,
      archivedAt: true,
      updatedAt: true
    }
  });

  return NextResponse.json({ type: updated });
}
