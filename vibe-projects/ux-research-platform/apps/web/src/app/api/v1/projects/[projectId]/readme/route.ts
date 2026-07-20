import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";

type RouteParams = {
  params: Promise<{ projectId: string }>;
};

export async function GET(_request: Request, { params }: RouteParams) {
  const { projectId } = await params;
  const readme = await prisma.projectReadme.findUnique({
    where: { projectId },
    include: {
      currentRevision: true,
      revisions: {
        orderBy: { createdAt: "desc" },
        take: 5
      }
    }
  });

  if (!readme) {
    return NextResponse.json(
      { error: "README not found for project" },
      { status: 404 }
    );
  }

  return NextResponse.json(readme);
}

