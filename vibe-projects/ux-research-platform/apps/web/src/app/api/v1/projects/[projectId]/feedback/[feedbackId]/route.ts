import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";

import { parseFeedbackCaptureContext } from "@web/lib/feedback-capture-context";
import { prisma } from "@web/lib/prisma";

type RouteParams = {
  params: Promise<{ projectId: string; feedbackId: string }>;
};

export async function PATCH(request: Request, { params }: RouteParams) {
  const { projectId, feedbackId } = await params;
  const body = (await request.json().catch(() => null)) as {
    sessionAt?: unknown;
    feedbackSourceTypeId?: unknown;
    captureContext?: unknown;
  } | null;

  const existing = await prisma.feedbackItem.findFirst({
    where: { id: feedbackId, projectId },
    select: { id: true }
  });
  if (!existing) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  if (
    !body ||
    (!("sessionAt" in body) && !("feedbackSourceTypeId" in body) && !("captureContext" in body))
  ) {
    return NextResponse.json(
      { error: "sessionAt, feedbackSourceTypeId, and/or captureContext required" },
      { status: 400 }
    );
  }

  const data: {
    sessionAt?: Date | null;
    feedbackSourceTypeId?: string | null;
    captureContext?: Prisma.InputJsonValue;
  } = {};

  if (body && "sessionAt" in body) {
    let sessionAt: Date | null;
    if (body.sessionAt === null) {
      sessionAt = null;
    } else if (typeof body.sessionAt === "string") {
      const t = body.sessionAt.trim();
      if (!t) {
        sessionAt = null;
      } else {
        const d = new Date(t);
        if (Number.isNaN(d.getTime())) {
          return NextResponse.json({ error: "Invalid sessionAt" }, { status: 400 });
        }
        sessionAt = d;
      }
    } else {
      return NextResponse.json({ error: "sessionAt must be string or null" }, { status: 400 });
    }
    data.sessionAt = sessionAt;
  }

  if (body && "feedbackSourceTypeId" in body) {
    if (body.feedbackSourceTypeId === null || body.feedbackSourceTypeId === "") {
      data.feedbackSourceTypeId = null;
    } else if (typeof body.feedbackSourceTypeId === "string") {
      const tid = body.feedbackSourceTypeId.trim();
      const t = await prisma.feedbackSourceType.findFirst({
        where: {
          id: tid,
          projectId,
          archivedAt: null
        },
        select: { id: true }
      });
      if (!t) {
        return NextResponse.json({ error: "Invalid feedbackSourceTypeId" }, { status: 400 });
      }
      data.feedbackSourceTypeId = t.id;
    } else {
      return NextResponse.json({ error: "feedbackSourceTypeId invalid" }, { status: 400 });
    }
  }

  if (body && "captureContext" in body) {
    if (body.captureContext === null) {
      data.captureContext = {} as Prisma.InputJsonValue;
    } else if (typeof body.captureContext !== "object" || Array.isArray(body.captureContext)) {
      return NextResponse.json({ error: "captureContext must be an object or null" }, { status: 400 });
    } else {
      data.captureContext = parseFeedbackCaptureContext(body.captureContext) as Prisma.InputJsonValue;
    }
  }

  const updated = await prisma.feedbackItem.update({
    where: { id: feedbackId },
    data,
    select: {
      id: true,
      sessionAt: true,
      feedbackSourceTypeId: true,
      captureContext: true,
      updatedAt: true
    }
  });

  return NextResponse.json({ feedback: updated });
}
