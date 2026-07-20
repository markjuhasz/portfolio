import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";

type RouteParams = {
  params: Promise<{ projectId: string }>;
};

/** Cooperative cancel for queued / running workflow synthesis jobs (WHA-20). */
export async function POST(request: Request, { params }: RouteParams) {
  const { projectId } = await params;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const jobId =
    body &&
    typeof body === "object" &&
    typeof (body as Record<string, unknown>).jobId === "string"
      ? String((body as Record<string, unknown>).jobId).trim()
      : "";
  if (!jobId) {
    return NextResponse.json({ error: "jobId required" }, { status: 400 });
  }

  const job = await prisma.synthesisJob.findUnique({
    where: { id: jobId },
    select: { id: true, projectId: true, status: true, task: true }
  });
  if (!job || job.projectId !== projectId) {
    return NextResponse.json({ error: "Synthesis job not found" }, { status: 404 });
  }

  if (job.task !== "workflow-v1") {
    return NextResponse.json(
      { error: "Only workflow jobs can be canceled from the workbench" },
      { status: 400 }
    );
  }

  if (job.status !== "queued" && job.status !== "running") {
    return NextResponse.json(
      { ok: true, alreadyFinished: true, status: job.status }
    );
  }

  await prisma.synthesisJob.update({
    where: { id: jobId },
    data: { cancelRequestedAt: new Date() }
  });

  return NextResponse.json({ ok: true });
}
