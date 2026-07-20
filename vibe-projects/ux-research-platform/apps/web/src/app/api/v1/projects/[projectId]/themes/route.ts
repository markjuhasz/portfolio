import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";

type RouteParams = {
  params: Promise<{ projectId: string }>;
};

export async function POST(request: Request, { params }: RouteParams) {
  const { projectId } = await params;

  const contentType = request.headers.get("content-type") ?? "";
  let name = "";
  let status = "active";
  let spaceId = "";

  if (contentType.includes("application/json")) {
    const body = (await request.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    name = typeof body?.name === "string" ? body.name.trim() : "";
    if (typeof body?.status === "string" && body.status.trim()) {
      status = body.status.trim().slice(0, 64);
    }
  } else {
    const form = await request.formData().catch(() => null);
    if (form) {
      name = String(form.get("name") ?? "").trim();
      const s = String(form.get("status") ?? "").trim();
      if (s) status = s.slice(0, 64);
      spaceId = String(form.get("spaceId") ?? "").trim();
    }
  }

  if (!name) {
    return NextResponse.json({ error: "Theme name is required" }, { status: 400 });
  }

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true }
  });
  if (!project) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const created = await prisma.theme.create({
    data: {
      projectId,
      name,
      status
    },
    select: { id: true, name: true, status: true }
  });

  if (!contentType.includes("application/json") && spaceId) {
    const url = new URL(request.url);
    return NextResponse.redirect(
      `${url.origin}/spaces/${spaceId}/projects/${projectId}/themes`,
      303
    );
  }

  return NextResponse.json(created, { status: 201 });
}

export async function GET(_request: Request, { params }: RouteParams) {
  const { projectId } = await params;

  const themes = await prisma.theme.findMany({
    where: { projectId },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      name: true,
      status: true,
      observationCount: true,
      confidence: true
    }
  });

  return NextResponse.json(
    themes.map(t => ({
      id: t.id,
      name: t.name,
      status: t.status,
      observationCount: t.observationCount,
      confidence: t.confidence
    }))
  );
}
