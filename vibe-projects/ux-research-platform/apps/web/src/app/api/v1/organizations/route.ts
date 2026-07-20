import { NextResponse } from "next/server";

import { prisma } from "@web/lib/prisma";

/** List organizations with projects for workspace switcher (light payload). */
export async function GET() {
  const orgs = await prisma.organization.findMany({
    where: { archivedAt: null },
    orderBy: { name: "asc" },
    take: 50,
    select: {
      id: true,
      name: true,
      slug: true,
      projects: {
        where: { archivedAt: null },
        orderBy: { name: "asc" },
        take: 100,
        select: { id: true, name: true, slug: true }
      }
    }
  });

  return NextResponse.json(orgs);
}
