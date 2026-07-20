import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";

type RouteParams = {
  params: Promise<{ projectId: string }>;
};

export async function GET(_request: Request, { params }: RouteParams) {
  const { projectId } = await params;
  const templates = await prisma.surveyTemplate.findMany({
    where: { OR: [{ projectId }, { projectId: null }] },
    orderBy: [{ projectId: "desc" }, { updatedAt: "desc" }]
  });
  return NextResponse.json({ templates });
}

export async function POST(request: Request, { params }: RouteParams) {
  const { projectId } = await params;
  const body = (await request.json().catch(() => null)) as
    | { name?: unknown; questions?: unknown }
    | null;
  const name =
    body && typeof body.name === "string" ? body.name.trim() : "";
  const questions = body?.questions;

  if (!name) {
    return NextResponse.json(
      { error: "Template name is required" },
      { status: 400 }
    );
  }
  if (!Array.isArray(questions)) {
    return NextResponse.json(
      { error: "questions must be an array" },
      { status: 400 }
    );
  }

  const template = await prisma.surveyTemplate.create({
    data: { projectId, name, questions }
  });
  return NextResponse.json({ template }, { status: 201 });
}
