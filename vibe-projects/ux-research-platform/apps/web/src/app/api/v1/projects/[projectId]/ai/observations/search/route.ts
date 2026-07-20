import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@web/lib/prisma";
import { searchObservations, getObservation } from "@web/server/research-ai/services/observations";

type RouteParams = { params: Promise<{ projectId: string }> };

const BodySchema = z.object({
  query: z.string().min(1),
  limit: z.number().int().min(1).max(50).optional()
});

export async function POST(request: Request, ctx: RouteParams) {
  const { projectId } = await ctx.params;
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true }
  });
  if (!project) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const json = await request.json().catch(() => ({}));
  const parsed = BodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  }

  const result = await searchObservations(prisma, {
    projectId,
    query: parsed.data.query,
    limit: parsed.data.limit
  });

  return NextResponse.json({
    entity: result.entity,
    linkedSources: result.linkedSources,
    provenance: [],
    display: {},
    warnings: result.warnings
  });
}
