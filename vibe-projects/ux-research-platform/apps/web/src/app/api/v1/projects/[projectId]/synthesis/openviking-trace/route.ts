import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";

type RouteParams = {
  params: Promise<{ projectId: string }>;
};

export async function GET(request: Request, { params }: RouteParams) {
  const { projectId } = await params;
  const url = new URL(request.url);
  const jobId = url.searchParams.get("jobId");

  if (!jobId) {
    return NextResponse.json({ error: "Missing jobId" }, { status: 400 });
  }

  const job = await prisma.synthesisJob.findUnique({
    where: { id: jobId },
    select: { id: true, projectId: true, outputData: true }
  });

  if (!job || job.projectId !== projectId) {
    return NextResponse.json({ error: "Synthesis job not found" }, { status: 404 });
  }

  const data = job.outputData;
  const trace =
    data &&
    typeof data === "object" &&
    data !== null &&
    "openVikingTrace" in data
      ? (data as { openVikingTrace: unknown }).openVikingTrace
      : null;

  if (trace == null) {
    return NextResponse.json(
      { error: "No OpenViking trace for this job" },
      { status: 404 }
    );
  }

  return NextResponse.json({ jobId: job.id, openVikingTrace: trace });
}
