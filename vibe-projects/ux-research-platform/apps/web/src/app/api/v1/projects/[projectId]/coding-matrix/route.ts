import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";

type RouteParams = {
  params: Promise<{ projectId: string }>;
};

function csvEscape(s: string): string {
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

/**
 * Code × document (interview) matrix for reporting. Optional filter by interview.
 * format=json (default) | csv
 */
export async function GET(request: Request, { params }: RouteParams) {
  const { projectId } = await params;
  const { searchParams } = new URL(request.url);
  const format = searchParams.get("format") === "csv" ? "csv" : "json";
  const interviewFilter = searchParams.get("interviewId")?.trim() ?? "";

  const codes = await prisma.code.findMany({
    where: { projectId, codebookId: { not: null } },
    orderBy: [{ sortOrder: "asc" }, { label: "asc" }],
    select: { id: true, label: true }
  });
  const codeIds = new Set(codes.map(c => c.id));

  const chunks = await prisma.analysisChunk.findMany({
    where: {
      projectId,
      ...(interviewFilter ? { interviewId: interviewFilter } : {})
    },
    select: {
      id: true,
      interviewId: true,
      interview: { select: { id: true, title: true } },
      assignments: { select: { codeId: true, confidence: true } }
    }
  });

  type RowAgg = {
    key: string;
    label: string;
    interviewId: string | null;
    cells: Map<string, number>;
  };
  const rowMap = new Map<string, RowAgg>();

  for (const ch of chunks) {
    const key = ch.interviewId ?? `chunk:${ch.id}`;
    const label =
      ch.interview?.title?.trim() ||
      (ch.interviewId ? `Interview ${ch.interviewId.slice(0, 8)}…` : `Chunk ${ch.id.slice(0, 8)}…`);
    let row = rowMap.get(key);
    if (!row) {
      row = { key, label, interviewId: ch.interviewId, cells: new Map() };
      rowMap.set(key, row);
    }
    for (const a of ch.assignments) {
      if (!codeIds.has(a.codeId)) continue;
      const w = typeof a.confidence === "number" && Number.isFinite(a.confidence) ? a.confidence : 1;
      row.cells.set(a.codeId, (row.cells.get(a.codeId) ?? 0) + w);
    }
  }

  const rows = [...rowMap.values()].sort((a, b) =>
    a.label.localeCompare(b.label, undefined, { sensitivity: "base" })
  );

  if (format === "csv") {
    const header = ["Document", ...codes.map(c => c.label)];
    const lines = [
      header.map(csvEscape).join(","),
      ...rows.map(r => {
        const doc = csvEscape(r.label);
        const vals = codes.map(c => {
          const v = r.cells.get(c.id) ?? 0;
          return Number.isInteger(v) ? String(v) : v.toFixed(3);
        });
        return [doc, ...vals].join(",");
      })
    ];
    const body = lines.join("\r\n");
    return new NextResponse(body, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="coding-matrix-${projectId.slice(0, 8)}.csv"`
      }
    });
  }

  return NextResponse.json({
    codes: codes.map(c => ({ id: c.id, label: c.label })),
    rows: rows.map(r => ({
      key: r.key,
      label: r.label,
      interviewId: r.interviewId,
      cells: Object.fromEntries(
        codes.map(c => [c.id, Math.round((r.cells.get(c.id) ?? 0) * 1000) / 1000])
      )
    }))
  });
}
