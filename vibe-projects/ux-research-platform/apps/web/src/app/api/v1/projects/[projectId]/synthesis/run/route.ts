import { NextResponse } from "next/server";
import { Queue } from "bullmq";
import { isSafeLocalModeEnabled } from "@ai/safe-local-mode";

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
  if (isSafeLocalModeEnabled()) {
    const { projectId } = await params;
    const contentType = request.headers.get("content-type") ?? "";
    const isForm =
      contentType.includes("application/x-www-form-urlencoded") ||
      contentType.includes("multipart/form-data");
    const form = isForm ? await request.formData().catch(() => null) : null;
    const spaceId = (form?.get("spaceId") as string | null) ?? "";
    const url = new URL(request.url);
    const base = `${url.origin}/spaces/${spaceId}/projects/${projectId}/synthesis`;
    return NextResponse.redirect(`${base}?error=safe-local-mode`, 303);
  }
  const { projectId } = await params;

  const contentType = request.headers.get("content-type") ?? "";
  const isForm =
    contentType.includes("application/x-www-form-urlencoded") ||
    contentType.includes("multipart/form-data");
  const form = isForm ? await request.formData().catch(() => null) : null;

  if (!form) {
    return NextResponse.json(
      { error: "Invalid form data" },
      { status: 400 }
    );
  }

  const spaceId = (form.get("spaceId") as string | null) ?? "";
  const model = (form.get("model") as string | null) ?? "";
  const roleProfileId = (form.get("roleProfileId") as string | null) ?? "";
  const task = (form.get("task") as string | null) ?? "";
  const instructions = (form.get("instructions") as string | null) ?? "";

  const interviewIds = form.getAll("interviewIds").map(v => String(v));
  const themeIds = form.getAll("themeIds").map(v => String(v));
  const observationIds = form.getAll("observationIds").map(v => String(v));
  const surveyInstanceIds = form
    .getAll("surveyInstanceIds")
    .map(v => String(v));

  if (!model || !task) {
    return NextResponse.json(
      { error: "Model and task are required" },
      { status: 400 }
    );
  }

  const inputs: any[] = [];
  if (interviewIds.length > 0) {
    inputs.push({ entityType: "interview", entityIds: interviewIds });
  }
  if (themeIds.length > 0) {
    inputs.push({ entityType: "theme", entityIds: themeIds });
  }
  if (observationIds.length > 0) {
    inputs.push({ entityType: "observation", entityIds: observationIds });
  }
  if (surveyInstanceIds.length > 0) {
    inputs.push({ entityType: "surveyInstance", entityIds: surveyInstanceIds });
  }
  if (instructions.trim()) {
    inputs.push({ entityType: "instructions", text: instructions.trim() });
  }

  const taskOutputTypeMap: Record<string, string> = {
    "extract-observations": "observations",
    "extract-themes": "observations",
    "summarize-findings": "doc",
    "create-roadmap-recommendations": "recommendations",
    "create-recommendations": "recommendations",
    "create-roadmap-items": "roadmap",
    "ux-research-report": "ux-research-report"
  };

  const outputType = taskOutputTypeMap[task] ?? "doc";

  const connection = getConnection();
  let synthesisJobId: string | null = null;

  try {
    const { prisma } = await import("@web/lib/prisma");

    const job = await prisma.synthesisJob.create({
      data: {
        projectId,
        roleProfileId: roleProfileId || null,
        inputs,
        model,
        role: "",
        task,
        outputType,
        status: "queued"
      }
    });

    synthesisJobId = job.id;

    const queue = new Queue("synthesis", { connection });
    await queue.add("run", { synthesisJobId: job.id });
    await queue.close();
  } catch (err) {
    console.error(
      "[synthesis/run] Queue or DB operation failed:",
      err instanceof Error ? err.message : String(err)
    );

    const url = new URL(request.url);
    const base = `${url.origin}/spaces/${spaceId}/projects/${projectId}/synthesis`;
    return NextResponse.redirect(`${base}?error=synthesis-unavailable`, 303);
  }

  const url = new URL(request.url);
  const base = `${url.origin}/spaces/${spaceId}/projects/${projectId}/synthesis`;
  const redirectUrl =
    synthesisJobId != null ? `${base}?jobId=${synthesisJobId}` : base;

  return NextResponse.redirect(redirectUrl, 303);
}

