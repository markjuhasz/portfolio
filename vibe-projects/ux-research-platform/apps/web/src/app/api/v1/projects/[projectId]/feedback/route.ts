import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";

import { parseFeedbackCaptureContext } from "@web/lib/feedback-capture-context";
import { prisma } from "@web/lib/prisma";

type RouteParams = {
  params: Promise<{ projectId: string }>;
};

const MANUAL_DS_TYPE = "manual_feedback";
const MANUAL_DS_NAME = "Manual feedback";

async function getOrCreateManualDataSource(organizationId: string) {
  const existing = await prisma.dataSource.findFirst({
    where: { organizationId, type: MANUAL_DS_TYPE, name: MANUAL_DS_NAME },
    select: { id: true }
  });
  if (existing) return existing.id;
  const created = await prisma.dataSource.create({
    data: {
      organizationId,
      name: MANUAL_DS_NAME,
      type: MANUAL_DS_TYPE
    },
    select: { id: true }
  });
  return created.id;
}

export async function POST(request: Request, { params }: RouteParams) {
  const { projectId } = await params;
  const body = (await request.json().catch(() => null)) as {
    title?: unknown;
    bodyText?: unknown;
    feedbackSourceTypeId?: unknown;
    sessionAt?: unknown;
    captureContext?: unknown;
  } | null;

  let title = typeof body?.title === "string" ? body.title.trim().slice(0, 500) : "";
  let bodyText = typeof body?.bodyText === "string" ? body.bodyText.trim() : "";
  // Legacy: body-only creates (automation) — derive a session title from the first non-empty line.
  if (!title && bodyText) {
    const line =
      bodyText
        .split(/\r?\n/)
        .map(l => l.trim())
        .find(l => l.length > 0) ?? "";
    title = line.slice(0, 500) || bodyText.slice(0, 500);
  }
  if (!title) {
    return NextResponse.json({ error: "title is required" }, { status: 400 });
  }

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true, organizationId: true }
  });
  if (!project) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  let feedbackSourceTypeId: string | null | undefined;
  if (body && "feedbackSourceTypeId" in body) {
    if (body.feedbackSourceTypeId === null || body.feedbackSourceTypeId === "") {
      feedbackSourceTypeId = null;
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
      feedbackSourceTypeId = t.id;
    } else {
      return NextResponse.json({ error: "feedbackSourceTypeId invalid" }, { status: 400 });
    }
  }

  let sessionAt: Date | null | undefined;
  if (body && "sessionAt" in body) {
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
  }

  let captureJson: Prisma.InputJsonValue | undefined;
  if (body && "captureContext" in body) {
    if (body.captureContext === null) {
      captureJson = {} as Prisma.InputJsonValue;
    } else if (typeof body.captureContext !== "object" || Array.isArray(body.captureContext)) {
      return NextResponse.json({ error: "captureContext must be an object or null" }, { status: 400 });
    } else {
      captureJson = parseFeedbackCaptureContext(body.captureContext) as Prisma.InputJsonValue;
    }
  }

  const dataSourceId = await getOrCreateManualDataSource(project.organizationId);

  const item = await prisma.feedbackItem.create({
    data: {
      organizationId: project.organizationId,
      projectId: project.id,
      dataSourceId,
      title,
      bodyText,
      redactedBodyText: bodyText,
      ...(feedbackSourceTypeId !== undefined ? { feedbackSourceTypeId } : {}),
      ...(sessionAt !== undefined ? { sessionAt } : {}),
      ...(captureJson !== undefined ? { captureContext: captureJson } : {})
    },
    select: { id: true, title: true, createdAt: true }
  });

  return NextResponse.json({ feedback: item }, { status: 201 });
}
