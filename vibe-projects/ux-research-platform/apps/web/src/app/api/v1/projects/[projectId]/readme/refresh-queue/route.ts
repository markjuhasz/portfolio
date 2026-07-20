import { NextResponse } from "next/server";
import { Queue } from "bullmq";
import { prisma } from "@web/lib/prisma";

type RouteParams = {
  params: Promise<{ projectId: string }>;
};

function getConnection() {
  return {
    host: process.env.REDIS_HOST ?? "127.0.0.1",
    port: Number(process.env.REDIS_PORT ?? "6379"),
    password: process.env.REDIS_PASSWORD
  };
}

export async function POST(request: Request, { params }: RouteParams) {
  const { projectId } = await params;

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true }
  });

  if (!project) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const contentType = request.headers.get("content-type") ?? "";
  let spaceId = "";
  let mode: "refresh" | "bootstrap" = "refresh";

  if (
    contentType.includes("application/x-www-form-urlencoded") ||
    contentType.includes("multipart/form-data")
  ) {
    const form = await request.formData().catch(() => null);
    if (form) {
      spaceId = (form.get("spaceId") as string | null) ?? "";
      const m = (form.get("mode") as string | null)?.trim();
      if (m === "bootstrap") mode = "bootstrap";
    }
  } else {
    const body = await request.json().catch(() => ({}));
    if (body && typeof body === "object") {
      const b = body as { spaceId?: string; mode?: string };
      if ("spaceId" in b) spaceId = String(b.spaceId ?? "");
      if (b.mode === "bootstrap") mode = "bootstrap";
    }
  }

  try {
    const queue = new Queue("readme-refresh", { connection: getConnection() });
    await queue.add(
      "run",
      { projectId, mode },
      {
        jobId: `readme-refresh-${projectId}-${Date.now()}`,
        removeOnComplete: 100,
        removeOnFail: 50
      }
    );
    await queue.close();
  } catch (err) {
    console.error(
      "[readme/refresh-queue] failed:",
      err instanceof Error ? err.message : String(err)
    );
    if (spaceId) {
      const url = new URL(request.url);
      const q =
        mode === "bootstrap" ? "readmeBootstrap=error" : "readmeRefresh=error";
      return NextResponse.redirect(
        `${url.origin}/spaces/${spaceId}/projects/${projectId}/readme?${q}`,
        303
      );
    }
    return NextResponse.json(
      { error: "Could not queue README refresh (Redis unavailable?)" },
      { status: 503 }
    );
  }

  if (spaceId) {
    const url = new URL(request.url);
    const q =
      mode === "bootstrap" ? "readmeBootstrap=queued" : "readmeRefresh=queued";
    return NextResponse.redirect(
      `${url.origin}/spaces/${spaceId}/projects/${projectId}/readme?${q}`,
      303
    );
  }

  return NextResponse.json(
    { ok: true, queued: true, mode },
    { status: 202 }
  );
}
