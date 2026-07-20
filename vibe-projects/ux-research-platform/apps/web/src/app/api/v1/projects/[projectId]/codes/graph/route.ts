import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";

type RouteParams = {
  params: Promise<{ projectId: string }>;
};

export async function GET(_request: Request, { params }: RouteParams) {
  const { projectId } = await params;
  const [groups, memberships, edges] = await Promise.all([
    prisma.codeGroup.findMany({
      where: { projectId },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }]
    }),
    prisma.codeGroupMembership.findMany({
      where: { projectId },
      include: { code: { select: { id: true, label: true } } }
    }),
    prisma.codeGroupEdge.findMany({ where: { projectId } })
  ]);
  return NextResponse.json({ groups, memberships, edges });
}

export async function PUT(request: Request, { params }: RouteParams) {
  const { projectId } = await params;
  const body = (await request.json().catch(() => null)) as
    | {
        groups?: Array<{
          id?: string;
          /** Stable client id for new groups; map memberships via groupClientKey */
          clientKey?: string;
          name: string;
          description?: string | null;
          color?: string | null;
          sortOrder?: number;
        }>;
        memberships?: Array<{
          codeId: string;
          groupId?: string;
          groupClientKey?: string;
        }>;
        edges?: Array<{
          parentGroupId?: string;
          childGroupId?: string;
          parentClientKey?: string;
          childClientKey?: string;
        }>;
      }
    | null;

  if (!body) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }

  const groups = Array.isArray(body.groups) ? body.groups : [];
  const memberships = Array.isArray(body.memberships) ? body.memberships : [];
  const edges = Array.isArray(body.edges) ? body.edges : [];

  await prisma.$transaction(async tx => {
    const clientKeyToGroupId = new Map<string, string>();
    const keepGroupIds = new Set<string>();
    for (let i = 0; i < groups.length; i++) {
      const g = groups[i]!;
      const name = typeof g.name === "string" ? g.name.trim() : "";
      if (!name) continue;
      const ck =
        typeof g.clientKey === "string" && g.clientKey.trim()
          ? g.clientKey.trim()
          : "";
      const row =
        typeof g.id === "string" && g.id.trim()
          ? await tx.codeGroup.update({
              where: { id: g.id },
              data: {
                name,
                description:
                  typeof g.description === "string" ? g.description : null,
                color: typeof g.color === "string" ? g.color : null,
                sortOrder: typeof g.sortOrder === "number" ? g.sortOrder : i
              }
            })
          : await tx.codeGroup.create({
              data: {
                projectId,
                name,
                description:
                  typeof g.description === "string" ? g.description : null,
                color: typeof g.color === "string" ? g.color : null,
                sortOrder: typeof g.sortOrder === "number" ? g.sortOrder : i
              }
            });
      keepGroupIds.add(row.id);
      if (ck) clientKeyToGroupId.set(ck, row.id);
    }

    const existing = await tx.codeGroup.findMany({
      where: { projectId },
      select: { id: true }
    });
    const removeIds = existing
      .map(x => x.id)
      .filter(id => !keepGroupIds.has(id));
    if (removeIds.length > 0) {
      await tx.codeGroup.deleteMany({ where: { id: { in: removeIds } } });
    }

    await tx.codeGroupMembership.deleteMany({ where: { projectId } });
    for (const m of memberships) {
      if (!m.codeId) continue;
      const gid =
        typeof m.groupId === "string" && m.groupId.trim()
          ? m.groupId.trim()
          : typeof m.groupClientKey === "string" && m.groupClientKey.trim()
            ? clientKeyToGroupId.get(m.groupClientKey.trim())
            : undefined;
      if (!gid) continue;
      await tx.codeGroupMembership.create({
        data: { projectId, codeId: m.codeId, groupId: gid }
      });
    }

    await tx.codeGroupEdge.deleteMany({ where: { projectId } });
    for (const e of edges) {
      const parentId =
        typeof e.parentGroupId === "string" && e.parentGroupId.trim()
          ? e.parentGroupId.trim()
          : typeof e.parentClientKey === "string" && e.parentClientKey.trim()
            ? clientKeyToGroupId.get(e.parentClientKey.trim())
            : undefined;
      const childId =
        typeof e.childGroupId === "string" && e.childGroupId.trim()
          ? e.childGroupId.trim()
          : typeof e.childClientKey === "string" && e.childClientKey.trim()
            ? clientKeyToGroupId.get(e.childClientKey.trim())
            : undefined;
      if (!parentId || !childId || parentId === childId) continue;
      await tx.codeGroupEdge.create({
        data: {
          projectId,
          parentGroupId: parentId,
          childGroupId: childId
        }
      });
    }
  });

  return GET(request, { params });
}
