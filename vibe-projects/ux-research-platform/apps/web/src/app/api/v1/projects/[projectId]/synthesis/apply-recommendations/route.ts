import { NextResponse } from "next/server";
import {
  collectObservationIdsFromEvidenceUpstream,
  compileToExecutionPlan,
  evidenceUpstreamUsesObservationInput,
  findUpstreamEngineLlmNodeId,
  parsePersistedWorkbenchGraph
} from "@ux-platform/synthesis-workflow";
import { prisma } from "@web/lib/prisma";
import {
  extractRecommendationsFromParsed,
  filterRecommendationObservationIds,
  type WorkflowRecommendationRow
} from "@web/lib/workflow-recommendations";
import { parseSynthesisOutput } from "@web/lib/synthesis";
import {
  isNewRecommendationShape,
  validateWorkflowRecommendationRow
} from "@ai/workflow-output-quality";

type RouteParams = {
  params: Promise<{ projectId: string }>;
};

async function linkObservationsToRecommendation(
  projectId: string,
  recommendationId: string,
  observationIds: string[]
): Promise<void> {
  const unique = [...new Set(observationIds.filter(Boolean))];
  for (const obsId of unique) {
    const obs = await prisma.observation.findFirst({
      where: { id: obsId, projectId },
      select: { id: true }
    });
    if (!obs) continue;
    const exists = await prisma.evidenceLink.findFirst({
      where: {
        projectId,
        fromEntityType: "observation",
        fromEntityId: obsId,
        toEntityType: "recommendation",
        toEntityId: recommendationId
      }
    });
    if (exists) continue;
    await prisma.evidenceLink.create({
      data: {
        projectId,
        fromEntityType: "observation",
        fromEntityId: obsId,
        toEntityType: "recommendation",
        toEntityId: recommendationId,
        relationshipType: "supports",
        sourceMethod: "workflow-apply",
        polarity: "PROVES",
        weight: 1
      }
    });
  }
}

function observationIdsFromJobInputs(inputs: unknown): string[] {
  const out: string[] = [];
  if (!Array.isArray(inputs)) return out;
  for (const row of inputs) {
    if (!row || typeof row !== "object") continue;
    const o = row as { entityType?: string; entityIds?: unknown };
    if (o.entityType === "observation" && Array.isArray(o.entityIds)) {
      for (const id of o.entityIds) {
        if (typeof id === "string" && id) out.push(id);
      }
    }
  }
  return [...new Set(out)];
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
  const workflowOutputNodeId = (form.get("workflowOutputNodeId") as string | null)?.trim() ?? "";

  if (!synthesisJobId || !workflowOutputNodeId) {
    return NextResponse.json(
      { error: "Missing synthesisJobId or workflowOutputNodeId" },
      { status: 400 }
    );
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

  if (job.outputType !== "workflow") {
    return NextResponse.json(
      { error: "Job is not a workflow output; use UX report apply for other types." },
      { status: 400 }
    );
  }

  const od = job.outputData as Record<string, unknown> | null;
  const wno = od?.workflowNodeOutputs as
    | Record<string, { raw?: string; parsed?: unknown; sourceObservationIds?: string[] }>
    | undefined;
  const w = wno?.[workflowOutputNodeId];
  if (!w) {
    return NextResponse.json(
      { error: "Workflow output node not found on this job" },
      { status: 400 }
    );
  }

  const merged = parseSynthesisOutput(w.parsed ?? {}, w.raw ?? null);
  const candidates = extractRecommendationsFromParsed(merged);
  if (candidates.length === 0) {
    return NextResponse.json(
      { error: "No recommendations found in this workflow output" },
      { status: 400 }
    );
  }

  const byIndex = new Map<string, WorkflowRecommendationRow>();
  for (const c of candidates) {
    byIndex.set(c.indexKey, c);
  }

  const selectedIndices = new Set(
    form.getAll("recommendationIndices").map(v => String(v)).filter(Boolean)
  );
  if (selectedIndices.size === 0) {
    return NextResponse.json({ error: "No recommendations selected" }, { status: 400 });
  }

  const srcFromNode = Array.isArray(w.sourceObservationIds)
    ? w.sourceObservationIds.filter((x): x is string => typeof x === "string")
    : [];
  const srcFromJob = observationIdsFromJobInputs(job.inputs);

  let srcFromWorkflow: string[] = [];
  let observationInputRequired = false;
  const graph = parsePersistedWorkbenchGraph(job.workflow);
  if (graph) {
    const compiled = compileToExecutionPlan(graph);
    if (compiled.ok) {
      const engineId = findUpstreamEngineLlmNodeId(graph, workflowOutputNodeId);
      if (engineId) {
        srcFromWorkflow = collectObservationIdsFromEvidenceUpstream(
          compiled.plan,
          engineId
        );
        observationInputRequired = evidenceUpstreamUsesObservationInput(
          compiled.plan,
          engineId
        );
      }
    }
  }

  const sourceObservationIds = [
    ...new Set([...srcFromNode, ...srcFromJob, ...srcFromWorkflow])
  ];

  const mergedRec = merged as Record<string, unknown>;
  const recItems = Array.isArray(mergedRec.recommendations)
    ? mergedRec.recommendations
    : Array.isArray(mergedRec.roadmapItems)
      ? mergedRec.roadmapItems
      : [];

  const observationTextsById = new Map<string, string>();
  if (sourceObservationIds.length > 0) {
    const obsRows = await prisma.observation.findMany({
      where: { projectId, id: { in: sourceObservationIds } },
      select: { id: true, name: true, summary: true }
    });
    for (const r of obsRows) {
      observationTextsById.set(r.id, `${r.name ?? ""}\n${r.summary ?? ""}`.trim());
    }
  }

  if (observationInputRequired && sourceObservationIds.length === 0) {
    return NextResponse.json(
      {
        error:
          "This workflow used observation inputs for recommendations; apply requires at least one linked observation. Re-run the workflow or fix the observation input node."
      },
      { status: 400 }
    );
  }

  if (observationInputRequired) {
    for (const idx of selectedIndices) {
      const row = byIndex.get(idx);
      if (!row) continue;
      const filtered = filterRecommendationObservationIds(
        row.observationIds,
        sourceObservationIds
      );
      if (filtered.length === 0) {
        const n = Number(idx) + 1;
        return NextResponse.json(
          {
            error:
              `Recommendation row ${n} has no valid "observationIds" tied to the observations used as evidence. Each item must list only the observation CUIDs (from the "[id]" lines in the prompt) that directly support that recommendation. Re-run the workflow or deselect that row.`
          },
          { status: 400 }
        );
      }
    }
  }

  for (const idx of selectedIndices) {
    const raw = recItems[Number(idx)];
    if (raw && typeof raw === "object" && isNewRecommendationShape(raw as Record<string, unknown>)) {
      const v = validateWorkflowRecommendationRow(raw as Record<string, unknown>, {
        observationTextsById: observationTextsById.size > 0 ? observationTextsById : undefined
      });
      if (!v.ok) {
        const n = Number(idx) + 1;
        return NextResponse.json(
          { error: `Recommendation row ${n} failed quality checks: ${v.reason}` },
          { status: 400 }
        );
      }
    }
  }

  for (const idx of selectedIndices) {
    const row = byIndex.get(idx);
    if (!row) continue;
    const filtered = filterRecommendationObservationIds(
      row.observationIds,
      sourceObservationIds
    );
    const idsForRow = observationInputRequired
      ? filtered
      : filtered.length > 0
        ? filtered
        : sourceObservationIds;

    const created = await prisma.recommendation.create({
      data: {
        projectId,
        title: row.title.slice(0, 500),
        description: row.description?.slice(0, 8000) ?? null,
        status: row.status?.slice(0, 50) ?? "backlog",
        priority: row.priority,
        effort: row.effort,
        sourceObservationIds: idsForRow,
        sourceSynthesisJobId: job.id
      }
    });
    if (idsForRow.length > 0) {
      await linkObservationsToRecommendation(projectId, created.id, idsForRow);
    }
  }

  const url = new URL(request.url);
  const base = `${url.origin}/spaces/${spaceId}/projects/${projectId}/outcomes/recommendations`;
  return NextResponse.redirect(base, 303);
}
