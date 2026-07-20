import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@web/lib/prisma";
import {
  getUxResearchReport,
  uxReportItemDraftKey
} from "@web/lib/synthesis";

type RouteParams = {
  params: Promise<{ projectId: string }>;
};

function asStringArray(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return v.filter((x): x is string => typeof x === "string");
}

export async function POST(request: Request, { params }: RouteParams) {
  const { projectId } = await params;

  const contentType = request.headers.get("content-type") ?? "";
  const isForm =
    contentType.includes("application/x-www-form-urlencoded") ||
    contentType.includes("multipart/form-data");
  const form = isForm ? await request.formData().catch(() => null) : null;

  if (!form) {
    return NextResponse.json({ error: "Invalid form data" }, { status: 400 });
  }

  const spaceId = (form.get("spaceId") as string | null) ?? "";
  const synthesisJobId = (form.get("synthesisJobId") as string | null) ?? "";

  if (!synthesisJobId) {
    return NextResponse.json({ error: "Missing synthesisJobId" }, { status: 400 });
  }

  const job = await prisma.synthesisJob.findUnique({
    where: { id: synthesisJobId }
  });

  if (!job || job.projectId !== projectId) {
    return NextResponse.json(
      { error: "Synthesis job not found for this project" },
      { status: 404 }
    );
  }

  if (job.outputType !== "ux-research-report") {
    return NextResponse.json(
      { error: "Synthesis job does not contain a UX research report" },
      { status: 400 }
    );
  }

  const report = getUxResearchReport(job.outputType, job.outputData, job.rawOutput);
  if (!report) {
    return NextResponse.json(
      { error: "Could not parse UX research report from job" },
      { status: 400 }
    );
  }

  const jobIdOpt = job.id;

  const includeResearchPlan = form.get("includeResearchPlan") === "1";
  const selectedPersonas = new Set(form.getAll("personaDraftIds").map(v => String(v)));
  const selectedJourney = new Set(form.getAll("journeyDraftIds").map(v => String(v)));
  const selectedTasks = new Set(form.getAll("usabilityTaskDraftIds").map(v => String(v)));
  const selectedRecs = new Set(form.getAll("recommendationDraftIds").map(v => String(v)));

  const personas = Array.isArray(report.personas) ? report.personas : [];
  const journey = Array.isArray(report.journey) ? report.journey : [];
  const tasks = Array.isArray(report.usabilityPlan?.tasks)
    ? report.usabilityPlan!.tasks!
    : [];
  const objectives = asStringArray(report.usabilityPlan?.objectives);
  const recommendations = Array.isArray(report.recommendations)
    ? report.recommendations
    : [];

  const observationInputIds: string[] = [];
  for (const row of job.inputs as unknown[]) {
    if (!row || typeof row !== "object") continue;
    const o = row as { entityType?: string; entityIds?: unknown };
    if (o.entityType === "observation" && Array.isArray(o.entityIds)) {
      for (const id of o.entityIds) {
        if (typeof id === "string" && id) observationInputIds.push(id);
      }
    }
  }
  const rp =
    report.researchPlan && typeof report.researchPlan === "object"
      ? (report.researchPlan as Record<string, unknown>)
      : null;

  if (includeResearchPlan) {
    const plan = await prisma.researchPlan.create({
      data: {
        projectId,
        primaryQuestions: asStringArray(
          rp?.primaryQuestions
        ) as Prisma.InputJsonValue,
        methodsNote:
          typeof rp?.methodsNote === "string" ? rp.methodsNote : null,
        participantNote:
          typeof rp?.participantNote === "string" ? rp.participantNote : null,
        accessibilityNote:
          typeof rp?.accessibilityNote === "string" ? rp.accessibilityNote : null,
        usabilityObjectives: objectives as Prisma.InputJsonValue,
        sourceSynthesisJobId: jobIdOpt
      }
    });
  }

  for (const [index, raw] of personas.entries()) {
    if (!raw || typeof raw !== "object") continue;
    const p = raw as Record<string, unknown>;
    const key = uxReportItemDraftKey(p.id, index, "persona");
    if (selectedPersonas.size > 0 && !selectedPersonas.has(key)) continue;

    const name =
      typeof p.name === "string" && p.name.trim()
        ? p.name.trim()
        : `Persona ${index + 1}`;
    const created = await prisma.persona.create({
      data: {
        projectId,
        name,
        demographics:
          typeof p.demographics === "string" ? p.demographics : null,
        behaviors: typeof p.behaviors === "string" ? p.behaviors : null,
        goals: asStringArray(p.goals) as Prisma.InputJsonValue,
        painPoints: asStringArray(p.painPoints) as Prisma.InputJsonValue,
        quoteHints: asStringArray(p.quoteHints) as Prisma.InputJsonValue,
        sortOrder: index,
        sourceSynthesisJobId: jobIdOpt
      }
    });
  }

  for (const [index, raw] of journey.entries()) {
    if (!raw || typeof raw !== "object") continue;
    const j = raw as Record<string, unknown>;
    const key = uxReportItemDraftKey(j.id, index, "journey");
    if (selectedJourney.size > 0 && !selectedJourney.has(key)) continue;

    const stage =
      typeof j.stage === "string" && j.stage.trim()
        ? j.stage.trim()
        : `Stage ${index + 1}`;
    const created = await prisma.journeyStep.create({
      data: {
        projectId,
        stage,
        userGoal: typeof j.userGoal === "string" ? j.userGoal : null,
        touchpoints: typeof j.touchpoints === "string" ? j.touchpoints : null,
        painPoints: typeof j.painPoints === "string" ? j.painPoints : null,
        opportunities:
          typeof j.opportunities === "string" ? j.opportunities : null,
        sortOrder: index,
        sourceSynthesisJobId: jobIdOpt
      }
    });
  }

  for (const [index, raw] of tasks.entries()) {
    if (!raw || typeof raw !== "object") continue;
    const t = raw as Record<string, unknown>;
    const key = uxReportItemDraftKey(t.id, index, "utask");
    if (selectedTasks.size > 0 && !selectedTasks.has(key)) continue;

    const name =
      typeof t.name === "string" && t.name.trim()
        ? t.name.trim()
        : `Task ${index + 1}`;
    const created = await prisma.usabilityTask.create({
      data: {
        projectId,
        name,
        scenario: typeof t.scenario === "string" ? t.scenario : null,
        successCriteria:
          typeof t.successCriteria === "string" ? t.successCriteria : null,
        metricsNote: typeof t.metricsNote === "string" ? t.metricsNote : null,
        sortOrder: index,
        sourceSynthesisJobId: jobIdOpt
      }
    });
  }

  for (const [index, raw] of recommendations.entries()) {
    if (!raw || typeof raw !== "object") continue;
    const r = raw as Record<string, unknown>;
    const key = uxReportItemDraftKey(r.id, index, "rec");
    if (selectedRecs.size > 0 && !selectedRecs.has(key)) continue;

    const title =
      typeof r.title === "string" && r.title.trim()
        ? r.title.trim()
        : `Recommendation ${index + 1}`;
    const rationale =
      typeof r.rationale === "string" ? r.rationale : null;
    const priority =
      r.priority === "high" ||
      r.priority === "medium" ||
      r.priority === "low"
        ? r.priority
        : null;
    const effort =
      r.effort === "high" || r.effort === "medium" || r.effort === "low"
        ? r.effort
        : null;

    const created = await prisma.recommendation.create({
      data: {
        projectId,
        title,
        description: rationale,
        status: "backlog",
        priority,
        effort,
        sourceObservationIds: observationInputIds,
        sourceSynthesisJobId: jobIdOpt
      }
    });

    if (observationInputIds.length > 0) {
      for (const obsId of observationInputIds) {
        const exists = await prisma.evidenceLink.findFirst({
          where: {
            projectId,
            fromEntityType: "observation",
            fromEntityId: obsId,
            toEntityType: "recommendation",
            toEntityId: created.id
          }
        });
        if (exists) continue;
        await prisma.evidenceLink.create({
          data: {
            projectId,
            fromEntityType: "observation",
            fromEntityId: obsId,
            toEntityType: "recommendation",
            toEntityId: created.id,
            relationshipType: "supports",
            sourceMethod: "ux-report-apply",
            polarity: "PROVES",
            weight: 1
          }
        });
      }
    }
  }

  const url = new URL(request.url);
  const target = `${url.origin}/spaces/${spaceId}/projects/${projectId}/discover/research-plans`;
  return NextResponse.redirect(target, 303);
}
