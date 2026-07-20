import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";

type RouteParams = {
  params: Promise<{ interviewId: string }>;
};

/**
 * Lightweight poll for interview summary job completion (compare `updatedAt` to SSR baseline).
 */
export async function GET(_request: Request, { params }: RouteParams) {
  const { interviewId } = await params;
  if (!interviewId) {
    return NextResponse.json({ error: "interviewId required" }, { status: 400 });
  }

  const row = await prisma.interview.findUnique({
    where: { id: interviewId },
    select: { summaryText: true, updatedAt: true }
  });

  if (!row) {
    return NextResponse.json({ error: "Interview not found" }, { status: 404 });
  }

  return NextResponse.json({
    summaryText: row.summaryText,
    updatedAt: row.updatedAt.toISOString()
  });
}
