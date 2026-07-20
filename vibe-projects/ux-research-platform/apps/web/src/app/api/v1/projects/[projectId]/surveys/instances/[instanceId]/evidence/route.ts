import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";
import {
  surveyEvidenceAggregateSourceKey,
  surveyEvidenceResponseSourceKey
} from "@web/lib/survey-evidence-source-key";

type RouteParams = {
  params: Promise<{ projectId: string; instanceId: string }>;
};

function linkEntityTypeForKind(kind: "aggregate" | "response"): "survey-aggregate" | "survey-response" {
  return kind === "aggregate" ? "survey-aggregate" : "survey-response";
}

async function appendSurveyEvidenceActivity(
  projectId: string,
  evidenceId: string,
  summaryLine: string
) {
  const summary = summaryLine.slice(0, 512);
  await prisma.projectActivity.create({
    data: {
      projectId,
      kind: "survey_evidence_promoted",
      entityType: "survey-evidence",
      entityId: evidenceId,
      summary
    }
  });
}

export async function GET(_request: Request, { params }: RouteParams) {
  const { projectId, instanceId } = await params;
  const instance = await prisma.surveyInstance.findFirst({
    where: { id: instanceId, projectId },
    select: { id: true }
  });
  if (!instance) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const items = await prisma.surveyEvidence.findMany({
    where: { projectId, surveyInstanceId: instanceId },
    orderBy: { updatedAt: "desc" }
  });
  return NextResponse.json({ items });
}

export async function POST(request: Request, { params }: RouteParams) {
  const { projectId, instanceId } = await params;
  const instance = await prisma.surveyInstance.findFirst({
    where: { id: instanceId, projectId },
    select: { id: true, name: true }
  });
  if (!instance) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const body = (await request.json().catch(() => null)) as
    | {
        kind?: string;
        questionKey?: string;
        answerText?: string;
        bucketCount?: number;
        totalCount?: number;
        pct?: number;
        responseRowIndex?: number;
      }
    | null;

  if (!body || (body.kind !== "aggregate" && body.kind !== "response")) {
    return NextResponse.json(
      { error: "kind must be aggregate or response" },
      { status: 400 }
    );
  }

  const questionKey = String(body.questionKey ?? "").trim();
  const answerText = String(body.answerText ?? "").trim();
  if (!questionKey) {
    return NextResponse.json({ error: "questionKey is required" }, { status: 400 });
  }

  if (body.kind === "aggregate") {
    if (!answerText) {
      return NextResponse.json({ error: "answerText is required for aggregate" }, { status: 400 });
    }
    const bucketCount = Number(body.bucketCount);
    const totalCount = Number(body.totalCount);
    const pct = Number(body.pct);
    if (
      !Number.isFinite(bucketCount) ||
      !Number.isFinite(totalCount) ||
      !Number.isFinite(pct) ||
      bucketCount < 0 ||
      totalCount < 1
    ) {
      return NextResponse.json(
        { error: "Invalid bucketCount, totalCount, or pct" },
        { status: 400 }
      );
    }

    const sourceKey = surveyEvidenceAggregateSourceKey(instanceId, questionKey, answerText);
    const existed = await prisma.surveyEvidence.findUnique({
      where: { sourceKey },
      select: { id: true }
    });
    const row = await prisma.surveyEvidence.upsert({
      where: { sourceKey },
      create: {
        projectId,
        surveyInstanceId: instanceId,
        kind: "aggregate",
        questionKey,
        answerText,
        bucketCount: Math.floor(bucketCount),
        totalCount: Math.floor(totalCount),
        pct,
        responseRowIndex: null,
        sourceKey
      },
      update: {
        answerText,
        bucketCount: Math.floor(bucketCount),
        totalCount: Math.floor(totalCount),
        pct,
        updatedAt: new Date()
      }
    });

    if (!existed) {
      const summary = `Survey evidence: ${instance.name} — ${questionKey}: ${answerText} (${Math.round(pct * 10) / 10}%)`;
      await appendSurveyEvidenceActivity(projectId, row.id, summary);
    }

    return NextResponse.json({
      item: row,
      linkEntityType: linkEntityTypeForKind("aggregate")
    });
  }

  const responseRowIndex = Number(body.responseRowIndex);
  if (!Number.isFinite(responseRowIndex) || responseRowIndex < 0 || !Number.isInteger(responseRowIndex)) {
    return NextResponse.json({ error: "Invalid responseRowIndex" }, { status: 400 });
  }

  const sourceKey = surveyEvidenceResponseSourceKey(instanceId, questionKey, responseRowIndex);
  const existed = await prisma.surveyEvidence.findUnique({
    where: { sourceKey },
    select: { id: true }
  });
  const row = await prisma.surveyEvidence.upsert({
    where: { sourceKey },
    create: {
      projectId,
      surveyInstanceId: instanceId,
      kind: "response",
      questionKey,
      answerText,
      bucketCount: null,
      totalCount: null,
      pct: null,
      responseRowIndex,
      sourceKey
    },
    update: {
      answerText,
      updatedAt: new Date()
    }
  });

  if (!existed) {
    const preview = answerText.length > 80 ? `${answerText.slice(0, 80)}…` : answerText;
    const summary = `Survey evidence: ${instance.name} — row ${responseRowIndex + 1}, ${questionKey}: ${preview || "(empty)"}`;
    await appendSurveyEvidenceActivity(projectId, row.id, summary);
  }

  return NextResponse.json({
    item: row,
    linkEntityType: linkEntityTypeForKind("response")
  });
}
