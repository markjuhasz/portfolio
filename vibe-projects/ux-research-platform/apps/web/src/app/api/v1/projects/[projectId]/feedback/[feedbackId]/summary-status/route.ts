import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";

type RouteParams = {
  params: Promise<{ projectId: string; feedbackId: string }>;
};

export async function GET(_request: Request, { params }: RouteParams) {
  const { projectId, feedbackId } = await params;

  const row = await prisma.feedbackItem.findFirst({
    where: { id: feedbackId, projectId },
    select: { summaryText: true, updatedAt: true }
  });
  if (!row) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  return NextResponse.json({
    summaryText: row.summaryText,
    updatedAt: row.updatedAt.toISOString()
  });
}
