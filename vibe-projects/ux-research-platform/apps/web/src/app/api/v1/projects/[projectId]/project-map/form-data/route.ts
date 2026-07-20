import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";
import { cleanEvidenceSurfaceText } from "@web/lib/evidence-text";

type RouteParams = {
  params: Promise<{ projectId: string }>;
};

const TAKE = 500;

/**
 * Picker data for project map / outcomes modals (linking and manual entry).
 */
export async function GET(_request: Request, { params }: RouteParams) {
  const { projectId } = await params;

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true }
  });
  if (!project) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const [chunks, highlights, observations, recommendations] = await Promise.all([
    prisma.analysisChunk.findMany({
      where: { projectId },
      take: TAKE,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        text: true,
        interview: { select: { id: true, title: true } }
      }
    }),
    prisma.highlight.findMany({
      where: { projectId },
      take: TAKE,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        quoteText: true,
        interview: { select: { id: true, title: true } }
      }
    }),
    prisma.observation.findMany({
      where: { projectId },
      take: TAKE,
      orderBy: { updatedAt: "desc" },
      select: { id: true, name: true }
    }),
    prisma.recommendation.findMany({
      where: { projectId },
      take: TAKE,
      orderBy: { createdAt: "desc" },
      select: { id: true, title: true }
    })
  ]);

  return NextResponse.json({
    chunks: chunks.map(c => ({
      id: c.id,
      label: cleanEvidenceSurfaceText(c.text).slice(0, 120) + (c.text.length > 120 ? "…" : ""),
      interviewId: c.interview?.id ?? null,
      interviewTitle: c.interview?.title ?? null
    })),
    highlights: highlights.map(h => ({
      id: h.id,
      label: cleanEvidenceSurfaceText(h.quoteText).slice(0, 120) + (h.quoteText.length > 120 ? "…" : ""),
      interviewId: h.interview?.id ?? null,
      interviewTitle: h.interview?.title ?? null
    })),
    observations: observations.map(o => ({ id: o.id, title: o.name })),
    recommendations: recommendations.map(r => ({ id: r.id, title: r.title }))
  });
}
