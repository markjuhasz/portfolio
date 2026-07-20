import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";

type RouteParams = {
  params: Promise<{ projectId: string; feedbackId: string }>;
};

export async function GET(_request: Request, { params }: RouteParams) {
  const { projectId, feedbackId } = await params;

  const parent = await prisma.feedbackItem.findFirst({
    where: { id: feedbackId, projectId },
    select: { id: true }
  });
  if (!parent) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const highlights = await prisma.highlight.findMany({
    where: { feedbackItemId: feedbackId },
    orderBy: { createdAt: "desc" }
  });

  return NextResponse.json(highlights);
}
