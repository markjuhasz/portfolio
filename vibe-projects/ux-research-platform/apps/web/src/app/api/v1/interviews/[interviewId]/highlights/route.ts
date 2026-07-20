import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";

type RouteParams = {
  params: Promise<{ interviewId: string }>;
};

export async function GET(_request: Request, { params }: RouteParams) {
  const { interviewId } = await params;
  const highlights = await prisma.highlight.findMany({
    where: { interviewId },
    orderBy: { createdAt: "desc" }
  });

  return NextResponse.json(highlights);
}

export async function POST(request: Request, { params }: RouteParams) {
  const { interviewId } = await params;
  const body = await request.json().catch(() => ({}));

  const {
    quoteText,
    normalizedText
  }: {
    quoteText: string;
    normalizedText?: string;
  } = body;

  if (!quoteText) {
    return NextResponse.json({ error: "quoteText is required" }, { status: 400 });
  }

  const interview = await prisma.interview.findUnique({
    where: { id: interviewId },
    select: { id: true, projectId: true }
  });

  if (!interview) {
    return NextResponse.json({ error: "Interview not found" }, { status: 404 });
  }

  const highlight = await prisma.highlight.create({
    data: {
      projectId: interview.projectId,
      interviewId: interview.id,
      quoteText,
      normalizedText: normalizedText ?? quoteText
    }
  });

  return NextResponse.json(highlight, { status: 201 });
}

