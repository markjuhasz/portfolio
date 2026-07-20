import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";
import { parseSurveyCsv, surveyStatsFromResponses } from "@web/lib/surveys";

type RouteParams = {
  params: Promise<{ projectId: string }>;
};

const MAX_CSV_BYTES = 1024 * 1024 * 2;
const MAX_ROWS = 5000;

export async function GET(_request: Request, { params }: RouteParams) {
  const { projectId } = await params;
  const instances = await prisma.surveyInstance.findMany({
    where: { projectId },
    orderBy: { updatedAt: "desc" },
    include: { template: { select: { id: true, name: true } } }
  });
  return NextResponse.json({
    instances: instances.map(i => ({
      ...i,
      stats: surveyStatsFromResponses(i.responses)
    }))
  });
}

export async function POST(request: Request, { params }: RouteParams) {
  const { projectId } = await params;
  const contentType = request.headers.get("content-type") ?? "";

  let name = "";
  let templateId: string | null = null;
  let sourceFileName: string | null = null;
  let csvData: string | null = null;
  let responses: Record<string, string>[] = [];

  if (contentType.includes("multipart/form-data")) {
    const form = await request.formData();
    name = String(form.get("name") ?? "").trim();
    templateId = String(form.get("templateId") ?? "").trim() || null;
    const file = form.get("csvFile");
    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "csvFile is required" },
        { status: 400 }
      );
    }
    if (file.size > MAX_CSV_BYTES) {
      return NextResponse.json(
        { error: "CSV file is too large" },
        { status: 400 }
      );
    }
    sourceFileName = file.name;
    csvData = await file.text();
    const parsed = parseSurveyCsv(csvData);
    if (!parsed.ok) {
      return NextResponse.json({ error: parsed.error, code: parsed.code }, { status: 400 });
    }
    responses = parsed.rows.slice(0, MAX_ROWS);
    if (!name) name = file.name.replace(/\.csv$/i, "");
  } else {
    const body = (await request.json().catch(() => null)) as
      | {
          name?: unknown;
          templateId?: unknown;
          responses?: unknown;
          csvData?: unknown;
          sourceFileName?: unknown;
        }
      | null;
    name = body && typeof body.name === "string" ? body.name.trim() : "";
    templateId =
      body && typeof body.templateId === "string" && body.templateId.trim()
        ? body.templateId.trim()
        : null;
    sourceFileName =
      body && typeof body.sourceFileName === "string"
        ? body.sourceFileName
        : null;
    csvData = body && typeof body.csvData === "string" ? body.csvData : null;
    if (!Array.isArray(body?.responses)) {
      return NextResponse.json(
        { error: "responses must be an array" },
        { status: 400 }
      );
    }
    responses = body.responses
      .filter(
        (row): row is Record<string, string> =>
          !!row && typeof row === "object" && !Array.isArray(row)
      )
      .slice(0, MAX_ROWS)
      .map(row => {
        const out: Record<string, string> = {};
        for (const [k, v] of Object.entries(row)) {
          out[String(k)] = typeof v === "string" ? v : String(v ?? "");
        }
        return out;
      });
  }

  if (!name) {
    return NextResponse.json({ error: "Name is required" }, { status: 400 });
  }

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
  }

  const instance = await prisma.surveyInstance.create({
    data: {
      projectId,
      templateId,
      name,
      sourceFileName,
      csvData,
      responses
    },
    include: { template: { select: { id: true, name: true } } }
  });

  return NextResponse.json(
    { instance: { ...instance, stats: surveyStatsFromResponses(instance.responses) } },
    { status: 201 }
  );
}
