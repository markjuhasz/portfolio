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
    return NextResponse.json(
      { error: "Missing jobId" },
      { status: 400 }
    );
  }

  const job = await prisma.synthesisJob.findUnique({
    where: { id: jobId }
  });

  if (!job || job.projectId !== projectId) {
    return NextResponse.json(
      { error: "Synthesis job not found" },
      { status: 404 }
    );
  }

  return NextResponse.json({
    id: job.id,
    status: job.status,
    statusDetail: job.statusDetail,
    outputType: job.outputType,
    outputData: job.outputData,
    rawOutput:
      typeof job.rawOutput === "string" && job.rawOutput.length > 8000
        ? `${job.rawOutput.slice(0, 8000)}…`
        : job.rawOutput,
    completedAt: job.completedAt?.toISOString() ?? null
  });
}

