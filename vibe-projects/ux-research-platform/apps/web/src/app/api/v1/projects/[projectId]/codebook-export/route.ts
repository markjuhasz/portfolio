import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";

type RouteParams = {
  params: Promise<{ projectId: string }>;
};

function csvEscape(s: string): string {
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

/** ATLAS-style codebook table: codes, definitions, groundedness, groups. */
export async function GET(request: Request, { params }: RouteParams) {
  const { projectId } = await params;
  const { searchParams } = new URL(request.url);
  const codebookId = searchParams.get("codebookId")?.trim() ?? "";

  const [codebooks, usageRows, memberships] = await Promise.all([
    prisma.codebook.findMany({
      where: { projectId, ...(codebookId ? { id: codebookId } : {}) },
      orderBy: [{ name: "asc" }],
      include: {
        codes: {
          orderBy: [{ sortOrder: "asc" }, { label: "asc" }],
          select: {
            id: true,
            label: true,
            description: true,
            deprecatedAt: true,
            supersededByCodeId: true
          }
        }
      }
    }),
    prisma.chunkCodeAssignment.groupBy({
      by: ["codeId"],
      where: { chunk: { projectId } },
      _count: { _all: true }
    }),
    prisma.codeGroupMembership.findMany({
      where: { projectId },
      include: {
        group: { select: { name: true } },
        code: { select: { id: true } }
      }
    })
  ]);

  const usage = new Map(usageRows.map(r => [r.codeId, r._count._all]));
  const groupsByCode = new Map<string, string[]>();
  for (const m of memberships) {
    const arr = groupsByCode.get(m.codeId) ?? [];
    arr.push(m.group.name);
    groupsByCode.set(m.codeId, arr);
  }

  const needIds = new Set<string>();
  for (const cb of codebooks) {
    for (const c of cb.codes) {
      if (c.supersededByCodeId) needIds.add(c.supersededByCodeId);
    }
  }
  const targets =
    needIds.size > 0
      ? await prisma.code.findMany({
          where: { id: { in: [...needIds] } },
          select: { id: true, label: true }
        })
      : [];
  const supersedeLabels = new Map(targets.map(t => [t.id, t.label]));

  const header = [
    "codebook",
    "code_label",
    "definition",
    "groundedness",
    "code_groups",
    "deprecated",
    "supersedes_to_label"
  ];
  const lines: string[] = [header.map(csvEscape).join(",")];

  for (const cb of codebooks) {
    for (const c of cb.codes) {
      const g = (groupsByCode.get(c.id) ?? []).sort().join("; ");
      lines.push(
        [
          csvEscape(cb.name),
          csvEscape(c.label),
          csvEscape(c.description ?? ""),
          String(usage.get(c.id) ?? 0),
          csvEscape(g),
          c.deprecatedAt ? "yes" : "no",
          csvEscape(
            c.supersededByCodeId ? supersedeLabels.get(c.supersededByCodeId) ?? "" : ""
          )
        ].join(",")
      );
    }
  }

  const body = lines.join("\r\n");
  return new NextResponse(body, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="codebook-export-${projectId.slice(0, 8)}.csv"`
    }
  });
}
