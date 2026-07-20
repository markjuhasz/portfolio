import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";

type RouteParams = {
  params: Promise<{ interviewId: string }>;
};

export async function GET(_request: Request, { params }: RouteParams) {
  const { interviewId } = await params;
  if (!interviewId) {
    return NextResponse.json({ error: "interviewId required" }, { status: 400 });
  }

  const transcript = await prisma.transcript.findFirst({
    where: { interviewId },
    orderBy: { createdAt: "desc" },
    select: {
      _count: { select: { segments: true } }
    }
  });

  return NextResponse.json({
    segmentCount: transcript?._count.segments ?? 0
  });
}
