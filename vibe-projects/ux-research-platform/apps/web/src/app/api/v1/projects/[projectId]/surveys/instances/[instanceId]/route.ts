import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@web/lib/prisma";
import { surveyStatsFromResponses } from "@web/lib/surveys";

type RouteParams = {
  params: Promise<{ projectId: string; instanceId: string }>;
};

function normalizeResponses(input: unknown): Record<string, string>[] | null {
  if (!Array.isArray(input)) return null;
  return input
    .filter(
      (row): row is Record<string, unknown> =>
        !!row && typeof row === "object" && !Array.isArray(row)
    )
    .map(row => {
      const out: Record<string, string> = {};
      for (const [k, v] of Object.entries(row)) {
        out[k] = typeof v === "string" ? v : String(v ?? "");
      }
      return out;
    });
}

export async function GET(_request: Request, { params }: RouteParams) {
  const { projectId, instanceId } = await params;
  const instance = await prisma.surveyInstance.findFirst({
    where: { id: instanceId, projectId },
    include: { template: { select: { id: true, name: true, questions: true } } }
  });
  if (!instance) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  return NextResponse.json({
    instance: { ...instance, stats: surveyStatsFromResponses(instance.responses) }
  });
}

export async function PATCH(request: Request, { params }: RouteParams) {
  const { projectId, instanceId } = await params;
  const body = (await request.json().catch(() => null)) as
    | {
        name?: unknown;
        responses?: unknown;
        templateId?: unknown;
        columnMapping?: unknown;
        closesAt?: unknown;
      }
    | null;

  const existing = await prisma.surveyInstance.findFirst({
    where: { id: instanceId, projectId },
    select: { id: true }
  });
  if (!existing) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const patch: Prisma.SurveyInstanceUpdateInput = {};

  if (typeof body?.name === "string") {
    const trimmed = body.name.trim();
    if (!trimmed) {
      return NextResponse.json(
        { error: "Name cannot be empty" },
        { status: 400 }
      );
    }
    patch.name = trimmed;
  }

  if (body && "responses" in body) {
    const normalized = normalizeResponses(body.responses);
    if (!normalized) {
      return NextResponse.json(
        { error: "responses must be an array of objects" },
        { status: 400 }
      );
    }
    patch.responses = normalized;
  }

  if (body && "templateId" in body) {
    const templateId =
      typeof body.templateId === "string" && body.templateId.trim()
        ? body.templateId.trim()
        : null;
    if (templateId) {
      const template = await prisma.surveyTemplate.findFirst({
        where: { id: templateId, OR: [{ projectId }, { projectId: null }] },
        select: { id: true }
      });
      if (!template) {
        return NextResponse.json(
          { error: "Template not found" },
          { status: 404 }
        );
      }
      patch.template = { connect: { id: templateId } };
    } else {
      patch.template = { disconnect: true };
    }
  }

  if (body && "columnMapping" in body) {
    if (body.columnMapping === null) {
      patch.columnMapping = Prisma.DbNull;
    } else if (
      body.columnMapping !== undefined &&
      typeof body.columnMapping === "object" &&
      !Array.isArray(body.columnMapping)
    ) {
      patch.columnMapping = body.columnMapping as Prisma.InputJsonValue;
    } else if (body.columnMapping !== undefined) {
      return NextResponse.json(
        { error: "columnMapping must be an object or null" },
        { status: 400 }
      );
    }
  }

  if (body && "closesAt" in body) {
    if (body.closesAt === null) {
      patch.closesAt = null;
    } else if (typeof body.closesAt === "string") {
      const t = body.closesAt.trim();
      if (!t) {
        patch.closesAt = null;
      } else {
        const d = new Date(t);
        if (Number.isNaN(d.getTime())) {
          return NextResponse.json({ error: "Invalid closesAt" }, { status: 400 });
        }
        patch.closesAt = d;
      }
    } else if (body.closesAt !== undefined) {
      return NextResponse.json({ error: "closesAt must be string or null" }, { status: 400 });
    }
  }

  const instance = await prisma.surveyInstance.update({
    where: { id: instanceId },
    data: patch,
    include: { template: { select: { id: true, name: true, questions: true } } }
  });
  return NextResponse.json({
    instance: { ...instance, stats: surveyStatsFromResponses(instance.responses) }
  });
}

export async function DELETE(_request: Request, { params }: RouteParams) {
  const { projectId, instanceId } = await params;
  const existing = await prisma.surveyInstance.findFirst({
    where: { id: instanceId, projectId },
    select: { id: true }
  });
  if (!existing) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  await prisma.surveyInstance.delete({ where: { id: instanceId } });
  return NextResponse.json({ ok: true });
}
