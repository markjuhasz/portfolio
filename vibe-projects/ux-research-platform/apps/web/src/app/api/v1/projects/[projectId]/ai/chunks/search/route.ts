import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@web/lib/prisma";
import { searchChunks } from "@web/server/research-ai/services/chunks";

type RouteParams = { params: Promise<{ projectId: string }> };

const BodySchema = z.object({
  query: z.string().min(1),
  limit: z.number().int().min(1).max(100).optional(),
  interviewId: z.string().optional(),
  participantId: z.string().optional(),
  transcriptId: z.string().optional(),
  codeIds: z.array(z.string()).optional()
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
    return NextResponse.json({ error: "Invalid body", issues: parsed.error.flatten() }, { status: 400 });
  }

  const result = await searchChunks(prisma, {
    projectId,
    query: parsed.data.query,
    limit: parsed.data.limit,
    interviewId: parsed.data.interviewId,
    participantId: parsed.data.participantId,
    transcriptId: parsed.data.transcriptId,
    codeIds: parsed.data.codeIds
  });

  return NextResponse.json({
    entity: result.entity,
    linkedSources: result.linkedSources,
    provenance: [],
    display: {},
    warnings: result.warnings
  });
}
