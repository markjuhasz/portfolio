import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";

/** Palette must always reflect latest DB rows; avoid static/edge caching of this GET. */
export const dynamic = "force-dynamic";

type RouteParams = {
  params: Promise<{ projectId: string }>;
};

const CHUNK_LIMIT = 500;
const HIGHLIGHT_LIMIT = 500;
const DOC_LIMIT = 300;
const OBSERVATION_LIMIT = 300;
const RECOMMENDATION_LIMIT = 300;
/** Per-session cap for palette transcript preview (full text is on the interview page). */
const INTERVIEW_TRANSCRIPT_PREVIEW_CHARS = 50_000;

/** Isolated queries so one missing/outdated table does not 500 the whole index. */
async function safeFindMany<T>(
  label: string,
  run: () => Promise<T[]>
): Promise<T[]> {
  try {
    return await run();
  } catch (err) {
    console.error(`[command-palette-index] ${label}`, err);
    return [];
  }
}

/** Flat index for command palette: project entities with stable routes. */
export async function GET(_request: Request, { params }: RouteParams) {
  const { projectId } = await params;

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true }
  });

  if (!project) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const [
    documents,
    chunks,
    highlights,
    interviews,
    observations,
    recommendations,
    themes,
    participants,
    roadmapItems,
    researchPlans,
    personas,
    journeySteps,
    usabilityTasks
  ] = await Promise.all([
    safeFindMany("documents", () =>
      prisma.projectDocument.findMany({
        where: { projectId },
        orderBy: { updatedAt: "desc" },
        take: DOC_LIMIT,
        select: { id: true, title: true, kind: true }
      })
    ),
    safeFindMany("chunks", () =>
      prisma.analysisChunk.findMany({
        where: { projectId },
        orderBy: { createdAt: "desc" },
        take: CHUNK_LIMIT,
        select: {
          id: true,
          text: true,
          stableQuoteId: true,
          sequenceIndex: true,
          interviewId: true,
          speakerSummary: true,
          interview: { select: { title: true } }
        }
      })
    ),
    safeFindMany("highlights", () =>
      prisma.highlight.findMany({
        where: { projectId, archivedAt: null },
        orderBy: { updatedAt: "desc" },
        take: HIGHLIGHT_LIMIT,
        select: {
          id: true,
          quoteText: true,
          interviewId: true,
          interview: { select: { title: true } }
        }
      })
    ),
    safeFindMany("interviews", () =>
      prisma.interview.findMany({
        where: { projectId, archivedAt: null },
        orderBy: { updatedAt: "desc" },
        select: {
          id: true,
          title: true,
          status: true,
          summaryText: true,
          createdAt: true,
          scheduledAt: true,
          endedAt: true,
          participants: {
            select: {
              participant: {
                select: { displayName: true, email: true }
              }
            }
          },
          transcripts: {
            orderBy: { createdAt: "desc" },
            take: 1,
            select: { redactedText: true }
          }
        }
      })
    ),
    safeFindMany("observations", () =>
      prisma.observation.findMany({
        where: { projectId },
        orderBy: { updatedAt: "desc" },
        take: OBSERVATION_LIMIT,
        select: { id: true, name: true, summary: true }
      })
    ),
    safeFindMany("recommendations", () =>
      prisma.recommendation.findMany({
        where: { projectId },
        orderBy: { updatedAt: "desc" },
        take: RECOMMENDATION_LIMIT,
        select: { id: true, title: true, description: true, status: true }
      })
    ),
    safeFindMany("themes", () =>
      prisma.theme.findMany({
        where: { projectId },
        orderBy: { updatedAt: "desc" },
        select: { id: true, name: true }
      })
    ),
    safeFindMany("participants", () =>
      prisma.participant.findMany({
        where: { projectId },
        orderBy: { updatedAt: "desc" },
        select: { id: true, displayName: true, email: true }
      })
    ),
    safeFindMany("roadmapItems", () =>
      prisma.roadmapItem.findMany({
        where: { projectId },
        orderBy: { createdAt: "asc" },
        select: { id: true, title: true, status: true }
      })
    ),
    safeFindMany("researchPlans", () =>
      prisma.researchPlan.findMany({
        where: { projectId },
        orderBy: { createdAt: "desc" },
        select: { id: true, createdAt: true }
      })
    ),
    safeFindMany("personas", () =>
      prisma.persona.findMany({
        where: { projectId },
        orderBy: { sortOrder: "asc" },
        select: { id: true, name: true }
      })
    ),
    safeFindMany("journeySteps", () =>
      prisma.journeyStep.findMany({
        where: { projectId },
        orderBy: { sortOrder: "asc" },
        select: { id: true, stage: true, userGoal: true }
      })
    ),
    safeFindMany("usabilityTasks", () =>
      prisma.usabilityTask.findMany({
        where: { projectId },
        orderBy: { sortOrder: "asc" },
        select: { id: true, name: true, scenario: true }
      })
    )
  ]);

  const interviewsPayload = interviews.map(
    ({ transcripts, ...iv }) => {
      const raw = transcripts[0]?.redactedText;
      return {
        ...iv,
        transcriptPreview:
          raw != null && raw.length > 0
            ? raw.slice(0, INTERVIEW_TRANSCRIPT_PREVIEW_CHARS)
            : null
      };
    }
  );

  return NextResponse.json({
    documents,
    chunks,
    highlights,
    interviews: interviewsPayload,
    observations,
    recommendations,
    themes,
    participants,
    roadmapItems,
    researchPlans,
    personas,
    journeySteps,
    usabilityTasks
  });
}
