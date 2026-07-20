import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";
import { rowsFromSurveyStored } from "@ux-platform/csv-tabular";

type RouteParams = {
  params: Promise<{ projectId: string }>;
};

const MAX_EXPORT_ROWS = 10_000;

type TabularRef = { instanceId: string; rowIndex: number };

function escapeCsvCell(v: string): string {
  if (/[",\n\r]/.test(v)) return `"${v.replace(/"/g, '""')}"`;
  return v;
}

function dedupeRefs(refs: TabularRef[]): TabularRef[] {
  const seen = new Set<string>();
  const out: TabularRef[] = [];
  for (const r of refs) {
    if (!r.instanceId || typeof r.rowIndex !== "number") continue;
    const k = `${r.instanceId}:${r.rowIndex}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(r);
  }
  return out;
}

export async function POST(request: Request, { params }: RouteParams) {
  const { projectId } = await params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Expected object body" }, { status: 400 });
  }
  const b = body as Record<string, unknown>;
  const jobId = typeof b.jobId === "string" ? b.jobId.trim() : "";
  const nodeId = typeof b.nodeId === "string" ? b.nodeId.trim() : "";
  if (!jobId) {
    return NextResponse.json({ error: "jobId is required" }, { status: 400 });
  }

  const job = await prisma.synthesisJob.findFirst({
    where: { id: jobId, projectId },
    select: { id: true, outputData: true, status: true }
  });
  if (!job) {
    return NextResponse.json({ error: "Job not found" }, { status: 404 });
  }
  if (job.status !== "completed") {
    return NextResponse.json(
      { error: "Job is not completed; export is only available after a successful run." },
      { status: 400 }
    );
  }

  const od = job.outputData;
  if (!od || typeof od !== "object" || od === null) {
    return NextResponse.json(
      { error: "Job has no output data" },
      { status: 400 }
    );
  }
  const tabularMap = (od as Record<string, unknown>).workflowTabularEvidenceByNode;
  if (!tabularMap || typeof tabularMap !== "object" || tabularMap === null) {
    return NextResponse.json(
      {
        error:
          "No tabular evidence on this job. Run a workflow that includes survey/tabular input."
      },
      { status: 400 }
    );
  }

  let refs: TabularRef[] = [];
  if (nodeId) {
    const raw = (tabularMap as Record<string, unknown>)[nodeId];
    if (!Array.isArray(raw)) {
      return NextResponse.json(
        { error: `No tabular refs for node ${nodeId}` },
        { status: 400 }
      );
    }
    for (const x of raw) {
      if (!x || typeof x !== "object") continue;
      const o = x as Record<string, unknown>;
      if (typeof o.instanceId === "string" && typeof o.rowIndex === "number") {
        refs.push({ instanceId: o.instanceId, rowIndex: o.rowIndex });
      }
    }
  } else {
    for (const v of Object.values(tabularMap)) {
      if (!Array.isArray(v)) continue;
      for (const x of v) {
        if (!x || typeof x !== "object") continue;
        const o = x as Record<string, unknown>;
        if (typeof o.instanceId === "string" && typeof o.rowIndex === "number") {
          refs.push({ instanceId: o.instanceId, rowIndex: o.rowIndex });
        }
      }
    }
  }

  const deduped = dedupeRefs(refs);
  const truncatedFlag = deduped.length > MAX_EXPORT_ROWS;
  refs = deduped.slice(0, MAX_EXPORT_ROWS);
  if (refs.length === 0) {
    return NextResponse.json({ error: "No rows to export" }, { status: 400 });
  }

  const instanceIds = [...new Set(refs.map(r => r.instanceId))];
  const instances = await prisma.surveyInstance.findMany({
    where: { projectId, id: { in: instanceIds } },
    select: { id: true, name: true, responses: true, csvData: true }
  });
  const byId = new Map(instances.map(i => [i.id, i]));

  const headerSet = new Set<string>();
  headerSet.add("survey_instance_id");
  headerSet.add("survey_name");
  headerSet.add("row_index");
  const dataRows: Record<string, string>[] = [];

  for (const ref of refs) {
    const inst = byId.get(ref.instanceId);
    const rows = inst ? rowsFromSurveyStored(inst) : [];
    const row = rows[ref.rowIndex];
    if (!row) continue;
    for (const k of Object.keys(row)) headerSet.add(k);
    dataRows.push({
      survey_instance_id: ref.instanceId,
      survey_name: inst?.name ?? "",
      row_index: String(ref.rowIndex),
      ...row
    });
  }

  if (dataRows.length === 0) {
    return NextResponse.json(
      { error: "Could not resolve row data (instances missing or row index out of range)." },
      { status: 400 }
    );
  }

  const metaKeys = ["survey_instance_id", "survey_name", "row_index"];
  const restKeys = [...headerSet].filter(k => !metaKeys.includes(k)).sort();
  const headers = [...metaKeys, ...restKeys];

  const lines = [
    headers.map(escapeCsvCell).join(","),
    ...dataRows.map(dr =>
      headers.map(h => escapeCsvCell(dr[h] ?? "")).join(",")
    )
  ];
  const csv = `\uFEFF${lines.join("\r\n")}`;

  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="tabular-export-${jobId.slice(0, 8)}.csv"`,
      "X-Export-Row-Count": String(dataRows.length),
      "X-Export-Truncated": truncatedFlag ? "true" : "false"
    }
  });
}
