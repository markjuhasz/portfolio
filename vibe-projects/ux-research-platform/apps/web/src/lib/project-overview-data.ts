import type { Prisma } from "@prisma/client";

import { prisma } from "@web/lib/prisma";

const INTERVIEW_LIST_TAKE = 5;
const THEME_PREVIEW_TAKE = 5;
const RECENT_EVIDENCE_TAKE = 4;
const CALENDAR_HORIZON_DAYS = 30;
const RECENT_SYNTHESIS_TAKE = 5;
const TOP_CODES = 5;
const RECENT_PARTICIPANTS_TAKE = 5;

export type OverviewInterviewRow = {
  id: string;
  title: string | null;
  status: string;
  createdAt: Date;
  scheduledAt: Date | null;
  endedAt: Date | null;
  updatedAt: Date;
  participants: {
    participant: { displayName: string | null; email: string | null };
  }[];
};

export type CollectingCalendarRow = {
  kind: "interview" | "survey" | "feedback";
  id: string;
  label: string;
  at: Date;
  sublabel?: string | null;
};

export type RecentEvidenceItem = {
  kind: "interview" | "survey" | "feedback";
  id: string;
  title: string;
  createdAt: Date;
};

export type RecentParticipantRow = {
  id: string;
  displayName: string | null;
  email: string | null;
  createdAt: Date;
};

export type TopCodeUsageRow = {
  codeId: string;
  label: string;
  count: number;
};

export type RecentSynthesisRunRow = {
  id: string;
  task: string;
  outputType: string;
  status: string;
  createdAt: Date;
  completedAt: Date | null;
  hasWorkflow: boolean;
};

export type ProjectOverviewData = {
  project: {
    id: string;
    name: string;
    summary: string | null;
    status: string;
    productArea: string | null;
    lastActivityAt: Date | null;
    _count: {
      personas: number;
      journeySteps: number;
      usabilityTasks: number;
      researchPlans: number;
      recommendations: number;
      participants: number;
    };
  };
  readme: {
    updatedAt: Date;
    lastRevisionAt: Date | null;
  } | null;
  researchPlanPreview: {
    primaryQuestionBullets: string[];
  } | null;
  upcomingInterviews: OverviewInterviewRow[];
  recentInterviews: OverviewInterviewRow[];
  interviewsWithoutParticipants: number;
  themes: {
    id: string;
    name: string;
    confidence: number | null;
    observationCount: number;
    updatedAt: Date;
  }[];
  coding: {
    codebookCodeCount: number;
    codebookCount: number;
    themeCount: number;
    highConfidenceThemeCount: number;
    totalChunkCount: number;
    codedChunkCount: number;
    interviewsWithCodingCount: number;
  };
  lastSynthesisJob: {
    id: string;
    status: string;
    completedAt: Date | null;
    createdAt: Date;
    outputType: string;
    task: string;
  } | null;
  observations: {
    id: string;
    name: string;
    summary: string | null;
  }[];
  recommendations: { id: string; title: string; description: string | null }[];
  evidenceLinkCount: number;
  totalInterviewCount: number;
  /** Upcoming fieldwork dates (next ~30 days). */
  collectingCalendar: CollectingCalendarRow[];
  /** Last four evidence items added (interviews, feedback, surveys). */
  recentEvidence: RecentEvidenceItem[];
  recentParticipants: RecentParticipantRow[];
  topCodes: TopCodeUsageRow[];
  recentSynthesisRuns: RecentSynthesisRunRow[];
};

function primaryQuestionBullets(primaryQuestions: Prisma.JsonValue): string[] {
  if (!Array.isArray(primaryQuestions)) return [];
  const out: string[] = [];
  for (const item of primaryQuestions) {
    if (out.length >= 3) break;
    if (typeof item === "string") {
      const t = item.trim();
      if (t) out.push(t);
      continue;
    }
    if (item && typeof item === "object" && "text" in item) {
      const text = (item as { text?: unknown }).text;
      if (typeof text === "string" && text.trim()) out.push(text.trim());
    }
  }
  return out;
}

const interviewInclude = {
  participants: {
    include: {
      participant: { select: { displayName: true, email: true } }
    }
  }
} as const;

function interviewTitle(row: { title: string | null; id: string }): string {
  return row.title?.trim() || `Interview ${row.id.slice(0, 8)}`;
}

function hasWorkflowJson(v: Prisma.JsonValue | null | undefined): boolean {
  if (v == null) return false;
  if (typeof v === "object" && !Array.isArray(v)) return Object.keys(v as object).length > 0;
  return typeof v === "string" ? v.trim().length > 0 : Array.isArray(v) ? v.length > 0 : false;
}

export async function loadProjectOverviewData(
  projectId: string
): Promise<ProjectOverviewData | null> {
  const calStart = new Date();
  const calEnd = new Date(calStart);
  calEnd.setUTCDate(calEnd.getUTCDate() + CALENDAR_HORIZON_DAYS);

  const [
    project,
    readme,
    researchPlan,
    upcomingInterviews,
    recentInterviews,
    interviewsWithoutParticipants,
    themeCount,
    highConfidenceThemeCount,
    codebookCodeCount,
    codebookCount,
    totalChunkCount,
    codedChunkCount,
    codedInterviewGroups,
    lastSynthesisJob,
    themes,
    observations,
    recommendations,
    evidenceLinkCount,
    totalInterviewCount,
    calInterviews,
    calSurveys,
    calFeedback,
    evInterviews,
    evFeedback,
    evSurveys,
    recentParticipants,
    topCodeAgg,
    recentSynthesisRunsRaw
  ] = await Promise.all([
    prisma.project.findUnique({
      where: { id: projectId },
      select: {
        id: true,
        name: true,
        summary: true,
        status: true,
        productArea: true,
        lastActivityAt: true,
        _count: {
          select: {
            personas: true,
            journeySteps: true,
            usabilityTasks: true,
            researchPlans: true,
            recommendations: true,
            participants: true
          }
        }
      }
    }),
    prisma.projectReadme.findUnique({
      where: { projectId },
      select: {
        updatedAt: true,
        currentRevision: { select: { createdAt: true } }
      }
    }),
    prisma.researchPlan.findFirst({
      where: { projectId },
      orderBy: { createdAt: "desc" },
      select: { primaryQuestions: true }
    }),
    prisma.interview.findMany({
      where: {
        projectId,
        status: { in: ["scheduled", "pending"] }
      },
      orderBy: [{ scheduledAt: "asc" }, { createdAt: "asc" }],
      take: INTERVIEW_LIST_TAKE,
      include: interviewInclude
    }),
    prisma.interview.findMany({
      where: {
        projectId,
        status: { notIn: ["scheduled", "pending"] }
      },
      orderBy: { updatedAt: "desc" },
      take: INTERVIEW_LIST_TAKE,
      include: interviewInclude
    }),
    prisma.interview.count({
      where: { projectId, participants: { none: {} } }
    }),
    prisma.theme.count({ where: { projectId } }),
    prisma.theme.count({
      where: { projectId, confidence: { gte: 0.75 } }
    }),
    prisma.code.count({
      where: { projectId, codebookId: { not: null }, deprecatedAt: null }
    }),
    prisma.codebook.count({ where: { projectId } }),
    prisma.analysisChunk.count({ where: { projectId } }),
    prisma.analysisChunk.count({
      where: { projectId, assignments: { some: {} } }
    }),
    prisma.analysisChunk.groupBy({
      by: ["interviewId"],
      where: {
        projectId,
        assignments: {
          some: {
            code: { codebookId: { not: null }, deprecatedAt: null }
          }
        }
      }
    }),
    prisma.synthesisJob.findFirst({
      where: { projectId },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        status: true,
        completedAt: true,
        createdAt: true,
        outputType: true,
        task: true
      }
    }),
    prisma.theme.findMany({
      where: { projectId },
      orderBy: { updatedAt: "desc" },
      take: THEME_PREVIEW_TAKE,
      select: {
        id: true,
        name: true,
        confidence: true,
        observationCount: true,
        updatedAt: true
      }
    }),
    prisma.observation.findMany({
      where: { projectId },
      orderBy: { updatedAt: "desc" },
      take: 5,
      select: { id: true, name: true, summary: true }
    }),
    prisma.recommendation.findMany({
      where: { projectId },
      orderBy: { createdAt: "desc" },
      take: 5,
      select: { id: true, title: true, description: true }
    }),
    prisma.evidenceLink.count({ where: { projectId } }),
    prisma.interview.count({ where: { projectId } }),
    prisma.interview.findMany({
      where: {
        projectId,
        status: { in: ["scheduled", "pending"] },
        scheduledAt: { gte: calStart, lte: calEnd }
      },
      orderBy: { scheduledAt: "asc" },
      take: 24,
      select: { id: true, title: true, scheduledAt: true, status: true }
    }),
    prisma.surveyInstance.findMany({
      where: {
        projectId,
        closesAt: { gte: calStart, lte: calEnd }
      },
      orderBy: { closesAt: "asc" },
      take: 24,
      select: { id: true, name: true, closesAt: true }
    }),
    prisma.feedbackItem.findMany({
      where: {
        projectId,
        sessionAt: { gte: calStart, lte: calEnd }
      },
      orderBy: { sessionAt: "asc" },
      take: 24,
      select: { id: true, title: true, sessionAt: true }
    }),
    prisma.interview.findMany({
      where: { projectId },
      orderBy: { createdAt: "desc" },
      take: RECENT_EVIDENCE_TAKE,
      select: { id: true, title: true, createdAt: true }
    }),
    prisma.feedbackItem.findMany({
      where: { projectId },
      orderBy: { createdAt: "desc" },
      take: RECENT_EVIDENCE_TAKE,
      select: { id: true, title: true, createdAt: true }
    }),
    prisma.surveyInstance.findMany({
      where: { projectId },
      orderBy: { createdAt: "desc" },
      take: RECENT_EVIDENCE_TAKE,
      select: { id: true, name: true, createdAt: true }
    }),
    prisma.participant.findMany({
      where: { projectId },
      orderBy: { createdAt: "desc" },
      take: RECENT_PARTICIPANTS_TAKE,
      select: { id: true, displayName: true, email: true, createdAt: true }
    }),
    prisma.$queryRaw<Array<{ codeId: string; cnt: number }>>`
      SELECT a."codeId" AS "codeId", COUNT(*)::int AS cnt
      FROM "ChunkCodeAssignment" a
      INNER JOIN "AnalysisChunk" ch ON ch.id = a."chunkId"
      INNER JOIN "Code" co ON co.id = a."codeId"
      WHERE ch."projectId" = ${projectId}
        AND co."deprecatedAt" IS NULL
        AND co."codebookId" IS NOT NULL
      GROUP BY a."codeId"
      ORDER BY cnt DESC
      LIMIT ${TOP_CODES}
    `,
    prisma.synthesisJob.findMany({
      where: { projectId },
      orderBy: { createdAt: "desc" },
      take: RECENT_SYNTHESIS_TAKE,
      select: {
        id: true,
        task: true,
        outputType: true,
        status: true,
        createdAt: true,
        completedAt: true,
        workflow: true
      }
    })
  ]);

  if (!project) {
    return null;
  }

  const calendarRows: CollectingCalendarRow[] = [];
  for (const row of calInterviews) {
    if (!row.scheduledAt) continue;
    calendarRows.push({
      kind: "interview",
      id: row.id,
      label: interviewTitle(row),
      at: row.scheduledAt,
      sublabel: row.status
    });
  }
  for (const row of calSurveys) {
    if (!row.closesAt) continue;
    calendarRows.push({
      kind: "survey",
      id: row.id,
      label: row.name,
      at: row.closesAt
    });
  }
  for (const row of calFeedback) {
    if (!row.sessionAt) continue;
    calendarRows.push({
      kind: "feedback",
      id: row.id,
      label: row.title?.trim() || `Feedback ${row.id.slice(0, 8)}`,
      at: row.sessionAt
    });
  }
  calendarRows.sort((a, b) => a.at.getTime() - b.at.getTime());

  type EvTmp = RecentEvidenceItem & { _t: number };
  const evMerged: EvTmp[] = [
    ...evInterviews.map(r => ({
      kind: "interview" as const,
      id: r.id,
      title: interviewTitle(r),
      createdAt: r.createdAt,
      _t: r.createdAt.getTime()
    })),
    ...evFeedback.map(r => ({
      kind: "feedback" as const,
      id: r.id,
      title: r.title?.trim() || `Feedback ${r.id.slice(0, 8)}`,
      createdAt: r.createdAt,
      _t: r.createdAt.getTime()
    })),
    ...evSurveys.map(r => ({
      kind: "survey" as const,
      id: r.id,
      title: r.name,
      createdAt: r.createdAt,
      _t: r.createdAt.getTime()
    }))
  ];
  evMerged.sort((a, b) => b._t - a._t);
  const recentEvidence: RecentEvidenceItem[] = evMerged.slice(0, RECENT_EVIDENCE_TAKE).map(({ _t: _x, ...rest }) => rest);

  const codeIds = topCodeAgg.map(r => r.codeId);
  const codeLabels =
    codeIds.length > 0
      ? await prisma.code.findMany({
          where: { id: { in: codeIds }, projectId },
          select: { id: true, label: true }
        })
      : [];
  const labelById = new Map(codeLabels.map(c => [c.id, c.label]));
  const topCodes: TopCodeUsageRow[] = topCodeAgg.map(r => ({
    codeId: r.codeId,
    label: labelById.get(r.codeId) ?? r.codeId,
    count: r.cnt
  }));

  const recentSynthesisRuns: RecentSynthesisRunRow[] = recentSynthesisRunsRaw.map(j => ({
    id: j.id,
    task: j.task,
    outputType: j.outputType,
    status: j.status,
    createdAt: j.createdAt,
    completedAt: j.completedAt,
    hasWorkflow: hasWorkflowJson(j.workflow)
  }));

  return {
    project,
    readme: readme
      ? {
          updatedAt: readme.updatedAt,
          lastRevisionAt: readme.currentRevision?.createdAt ?? null
        }
      : null,
    researchPlanPreview: researchPlan
      ? {
          primaryQuestionBullets: primaryQuestionBullets(
            researchPlan.primaryQuestions
          )
        }
      : null,
    upcomingInterviews: upcomingInterviews as OverviewInterviewRow[],
    recentInterviews: recentInterviews as OverviewInterviewRow[],
    interviewsWithoutParticipants,
    themes,
    coding: {
      codebookCodeCount,
      codebookCount,
      themeCount,
      highConfidenceThemeCount,
      totalChunkCount,
      codedChunkCount,
      interviewsWithCodingCount: codedInterviewGroups.length
    },
    lastSynthesisJob,
    observations,
    recommendations,
    evidenceLinkCount,
    totalInterviewCount,
    collectingCalendar: calendarRows,
    recentEvidence,
    recentParticipants,
    topCodes,
    recentSynthesisRuns
  };
}
