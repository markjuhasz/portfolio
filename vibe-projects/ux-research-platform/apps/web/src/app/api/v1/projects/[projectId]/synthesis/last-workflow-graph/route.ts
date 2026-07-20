import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import {
  parsePersistedWorkbenchGraph,
  type PersistedWorkbenchGraph
} from "@ux-platform/synthesis-workflow";
import { prisma } from "@web/lib/prisma";
import { migratePersistedWorkbenchGraph } from "@web/lib/legacy-workflow-convert";

type RouteParams = {
  params: Promise<{ projectId: string }>;
};

/** Latest completed Pro workflow graph for init restore (WHA-20). */
export async function GET(_request: Request, { params }: RouteParams) {
  const { projectId } = await params;

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true }
  });
  if (!project) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const job = await prisma.synthesisJob.findFirst({
    where: {
      projectId,
      task: "workflow-v1",
      status: "completed",
      workflow: { not: Prisma.JsonNull }
    },
    orderBy: { completedAt: "desc" },
    select: {
      id: true,
      completedAt: true,
      workflow: true
    }
  });

  if (!job?.workflow || typeof job.workflow !== "object") {
    return NextResponse.json({ graph: null, jobId: null, completedAt: null });
  }

  const migrated = migratePersistedWorkbenchGraph(
    job.workflow as unknown as PersistedWorkbenchGraph
  );
  const parsed = parsePersistedWorkbenchGraph(migrated);
  if (!parsed) {
    return NextResponse.json({ graph: null, jobId: null, completedAt: null });
  }

  return NextResponse.json({
    graph: parsed,
    jobId: job.id,
    completedAt: job.completedAt?.toISOString() ?? null
  });
}
