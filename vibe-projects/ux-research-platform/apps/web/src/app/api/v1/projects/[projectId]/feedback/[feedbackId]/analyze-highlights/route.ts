import { NextResponse } from "next/server";
import { Queue } from "bullmq";
import { prisma } from "@web/lib/prisma";

type RouteParams = {
  params: Promise<{ projectId: string; feedbackId: string }>;
};

function getConnection() {
  return {
    host: process.env.REDIS_HOST ?? "127.0.0.1",
    port: Number(process.env.REDIS_PORT ?? "6379"),
    password: process.env.REDIS_PASSWORD
  };
}

export async function POST(request: Request, { params }: RouteParams) {
  const { projectId, feedbackId } = await params;

  const contentType = request.headers.get("content-type") ?? "";
  const isForm =
    contentType.includes("application/x-www-form-urlencoded") ||
    contentType.includes("multipart/form-data");
  const form = isForm ? await request.formData().catch(() => null) : null;
  const spaceId = form?.get("spaceId") as string | null;
  const themeIds =
    form?.getAll("themeIds").map(v => String(v)).filter(Boolean) ?? [];

  const row = await prisma.feedbackItem.findFirst({
    where: { id: feedbackId, projectId },
    select: { id: true }
  });
  if (!row) {
    return NextResponse.json({ error: "Feedback not found" }, { status: 404 });
  }

  const connection = getConnection();
  try {
    const queue = new Queue("interview-analysis", { connection });
    await queue.add("analyze", {
      feedbackItemId: feedbackId,
      mode: "highlights",
      themeIds
    });
    await queue.close();
  } catch (err) {
    console.error(
      "[feedback analyze-highlights] Queue connection failed:",
      err instanceof Error ? err.message : String(err)
    );
    if (spaceId) {
      const url = new URL(request.url);
      const base = `${url.origin}/spaces/${spaceId}/projects/${projectId}/evidence/feedback/${feedbackId}`;
      return NextResponse.redirect(`${base}?highlights=unavailable`, 303);
    }
    return NextResponse.json(
      { error: "Queue unavailable", detail: "Redis not running or unreachable" },
      { status: 503 }
    );
  }

  if (spaceId) {
    const url = new URL(request.url);
    const base = `${url.origin}/spaces/${spaceId}/projects/${projectId}/evidence/feedback/${feedbackId}`;
    return NextResponse.redirect(`${base}?highlights=queued`, 303);
  }

  return NextResponse.json({ status: "queued" }, { status: 202 });
}
