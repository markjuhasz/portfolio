import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";
import {
  isOpenVikingEnabled,
  openVikingOptsFromRequest,
  syncProjectEvidenceGraphFromDb
} from "@web/lib/openviking-chat";
import { recomputeThemeRollups } from "@web/lib/theme-rollups";
import { cleanEvidenceSurfaceText } from "@web/lib/evidence-text";
import {
  findChunkIdsForHighlights,
  findOrCreateThemeByName,
  linkThemesFromEvidenceChunkCodes
} from "@web/lib/observation-codebook-tags";
import {
  parseSurveyRowRefsFromEvidenceStrings,
  promoteSurveyRowRefsToResponseEvidence,
  surveyEvidenceLinkEntityType
} from "@web/lib/apply-observation-survey-evidence";
import { parseSynthesisOutput, type CandidateObservation } from "@web/lib/synthesis";
import {
  normalizeWorkflowObservationRow,
  validateWorkflowObservationRow
} from "@ai/workflow-output-quality";

type RouteParams = {
  params: Promise<{ projectId: string }>;
};

function evidenceSuggestionsByItem(parsed: unknown): Map<string, string[]> {
  const out = new Map<string, string[]>();
  if (!parsed || typeof parsed !== "object") return out;
  const raw = (parsed as { evidenceSuggestions?: unknown }).evidenceSuggestions;
  if (!Array.isArray(raw)) return out;
  for (const row of raw) {
    if (!row || typeof row !== "object") continue;
    const itemId =
      typeof (row as { itemId?: unknown }).itemId === "string"
        ? ((row as { itemId: string }).itemId || "").trim()
        : "";
    if (!itemId) continue;
    const hl = Array.isArray((row as { highlightIds?: unknown }).highlightIds)
      ? (row as { highlightIds: unknown[] }).highlightIds
          .filter((x): x is string => typeof x === "string")
          .map(x => x.trim())
          .filter(Boolean)
      : [];
    const ch = Array.isArray((row as { chunkIds?: unknown }).chunkIds)
      ? (row as { chunkIds: unknown[] }).chunkIds
          .filter((x): x is string => typeof x === "string")
          .map(x => x.trim())
          .filter(Boolean)
      : [];
    out.set(itemId, [...new Set([...hl, ...ch])]);
  }
  return out;
}

function collectThemeLabelsFromObservation(candidate: Record<string, unknown>): string[] {
  const out: string[] = [];
  const keys = ["themeNames", "codes", "codeLabels", "taxonomyLabels", "themeTags"] as const;
  for (const k of keys) {
    const v = candidate[k];
    if (!Array.isArray(v)) continue;
    for (const item of v) {
      if (typeof item === "string" && item.trim()) {
        out.push(item.trim());
        continue;
      }
      if (item && typeof item === "object") {
        const o = item as Record<string, unknown>;
        if (typeof o.label === "string" && o.label.trim()) out.push(o.label.trim());
        else if (typeof o.name === "string" && o.name.trim()) out.push(o.name.trim());
      }
    }
  }
  const seen = new Set<string>();
  const deduped: string[] = [];
  for (const s of out) {
    const low = s.toLowerCase();
    if (seen.has(low)) continue;
    seen.add(low);
    deduped.push(s);
  }
  return deduped;
}

export async function POST(request: Request, { params }: RouteParams) {
  const { projectId } = await params;
  const ovOpts = openVikingOptsFromRequest(request);

  const contentType = request.headers.get("content-type") ?? "";
  const isForm =
    contentType.includes("application/x-www-form-urlencoded") ||
    contentType.includes("multipart/form-data");
  const form = isForm ? await request.formData().catch(() => null) : null;

  if (!form) {
    return NextResponse.json(
      { error: "Invalid form data" },
      { status: 400 }
    );
  }

  const spaceId = (form.get("spaceId") as string | null) ?? "";
  const synthesisJobId = (form.get("synthesisJobId") as string | null) ?? "";

  if (!synthesisJobId) {
    return NextResponse.json(
      { error: "Missing synthesisJobId" },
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

  const workflowOutputNodeId =
    (form.get("workflowOutputNodeId") as string | null)?.trim() ?? "";

  let observations: CandidateObservation[];
  let parsedPayload: unknown = null;

  if (job.outputType === "workflow" && workflowOutputNodeId) {
    const od = job.outputData as Record<string, unknown> | null;
    const wno = od?.workflowNodeOutputs as
      | Record<string, { raw?: string; parsed?: unknown }>
      | undefined;
    const w = wno?.[workflowOutputNodeId];
    if (!w) {
      return NextResponse.json(
        { error: "Workflow output node not found on this job" },
        { status: 400 }
      );
    }
    const merged = parseSynthesisOutput(w.parsed ?? {}, w.raw ?? null);
    parsedPayload = merged;
    observations =
      merged && Array.isArray(merged.observations)
        ? merged.observations.filter(
            (item: unknown): item is CandidateObservation =>
              !!item && typeof item === "object"
          )
        : [];
  } else {
    if (job.outputType !== "observations" && job.outputType !== "themes") {
      return NextResponse.json(
        { error: "Synthesis job does not contain observations output" },
        { status: 400 }
      );
    }
    const parsed = parseSynthesisOutput(job.outputData, job.rawOutput);
    parsedPayload = parsed;
    const rawList =
      parsed && Array.isArray(parsed.observations)
        ? parsed.observations
        : parsed && Array.isArray(parsed.themes)
          ? parsed.themes
          : [];
    observations = rawList.filter(
      (item: unknown): item is CandidateObservation =>
        !!item && typeof item === "object"
    );
  }

  if (observations.length === 0) {
    return NextResponse.json(
      { error: "No observations found in synthesis output" },
      { status: 400 }
    );
  }

  const selectedIds = new Set(
    form.getAll("observationIds").map(v => String(v)).filter(Boolean)
  );

  if (selectedIds.size === 0) {
    return NextResponse.json(
      { error: "No observations selected to save" },
      { status: 400 }
    );
  }

  const selectedCandidates: Array<{ key: string; candidate: CandidateObservation }> =
    [];
  for (const [index, candidate] of observations.entries()) {
    if (!candidate || typeof candidate !== "object") continue;
    const key = candidate.id != null ? String(candidate.id) : String(index);
    if (!selectedIds.has(key)) continue;
    selectedCandidates.push({ key, candidate });
  }

  if (selectedCandidates.length === 0) {
    return NextResponse.json(
      { error: "No observations selected to save" },
      { status: 400 }
    );
  }

  const themesToRollup = new Set<string>();
  const suggestionMap = evidenceSuggestionsByItem(parsedPayload);

  for (const { key, candidate } of selectedCandidates) {
    const raw = candidate as Record<string, unknown>;
    const norm = normalizeWorkflowObservationRow(raw) ?? raw;
    const q = validateWorkflowObservationRow(norm, {});
    if (!q.ok) {
      return NextResponse.json(
        { error: `Observation "${key}" failed quality checks: ${q.reason}` },
        { status: 400 }
      );
    }

    const name =
      typeof norm.title === "string"
        ? norm.title.trim()
        : typeof norm.name === "string"
          ? norm.name.trim()
          : typeof norm.id === "string"
            ? norm.id.trim().replace(/[-_]/g, " ")
            : "";
    const statement = typeof norm.statement === "string" ? norm.statement.trim() : "";
    const whyItMatters =
      typeof norm.whyItMatters === "string" ? norm.whyItMatters.trim() : "";
    const summary =
      statement && whyItMatters
        ? `${statement}\n\nWhy it matters: ${whyItMatters}`
        : typeof norm.summary === "string"
          ? norm.summary.trim()
          : statement || "";
    const confRaw = norm.confidence;
    const confidence =
      typeof confRaw === "number" && !Number.isNaN(confRaw)
        ? Math.min(1, Math.max(0, confRaw))
        : null;

    if (!name && !summary) continue;

    const cand = norm as CandidateObservation;

    const idsFromCandidate = Array.isArray(cand.highlightIds)
      ? cand.highlightIds
          .filter((x): x is string => typeof x === "string")
          .map(x => x.trim())
          .filter(Boolean)
      : [];
    const idsFromCandidateChunks = Array.isArray(cand.chunkIds)
      ? cand.chunkIds
          .filter((x): x is string => typeof x === "string")
          .map(x => x.trim())
          .filter(Boolean)
      : [];
    const idsFromSuggestions = suggestionMap.get(key) ?? [];
    const evidenceIds = [
      ...new Set([...idsFromCandidate, ...idsFromSuggestions, ...idsFromCandidateChunks])
    ];

    /** Survey row promotion does many upserts; run outside interactive $transaction so Prisma's default timeout is not exhausted (P2028). */
    const surveyRowRefs =
      evidenceIds.length > 0 ? parseSurveyRowRefsFromEvidenceStrings(evidenceIds) : [];
    const promotedSurveyOutsideTxn =
      surveyRowRefs.length > 0
        ? await promoteSurveyRowRefsToResponseEvidence(prisma, projectId, surveyRowRefs)
        : [];

    await prisma.$transaction(
      async tx => {
      const created = await tx.observation.create({
        data: {
          projectId,
          name: name || "Observation",
          summary: summary || null,
          confidence,
          sourceSynthesisJobId: job.id
        }
      });

      let evidenceChunkIds: string[] = [];
      if (evidenceIds.length > 0) {
        const [highlights, chunks, surveyEvidenceExisting] = await Promise.all([
          tx.highlight.findMany({
            where: { projectId, id: { in: evidenceIds } },
            select: { id: true }
          }),
          tx.analysisChunk.findMany({
            where: { projectId, id: { in: evidenceIds } },
            select: { id: true }
          }),
          tx.surveyEvidence.findMany({
            where: { projectId, id: { in: evidenceIds } },
            select: { id: true, kind: true }
          })
        ]);

        const surveyEvidenceById = new Map<string, { id: string; kind: string }>();
        for (const se of surveyEvidenceExisting) surveyEvidenceById.set(se.id, se);
        for (const se of promotedSurveyOutsideTxn) surveyEvidenceById.set(se.id, se);

        const highlightRowIds = highlights.map(h => h.id);
        const resolvedFromHighlights = await findChunkIdsForHighlights(
          tx,
          projectId,
          highlightRowIds
        );
        evidenceChunkIds = [...new Set([...chunks.map(c => c.id), ...resolvedFromHighlights])];

        if (highlights.length > 0) {
          await tx.observationHighlight.createMany({
            data: highlights.map(h => ({
              observationId: created.id,
              highlightId: h.id
            })),
            skipDuplicates: true
          });
        }

        const observationId = created.id;
        const linkBase = {
          projectId,
          toEntityType: "observation" as const,
          toEntityId: observationId,
          relationshipType: "supports",
          polarity: "PROVES" as const
        };
        const evidenceLinkRows = [
          ...highlights.map(h => ({
            ...linkBase,
            fromEntityType: "highlight" as const,
            fromEntityId: h.id,
            sourceMethod: "workflow-apply"
          })),
          ...chunks.map(ch => ({
            ...linkBase,
            fromEntityType: "analysis-chunk" as const,
            fromEntityId: ch.id,
            sourceMethod: "workflow-apply"
          })),
          ...[...surveyEvidenceById.values()].map(se => ({
            ...linkBase,
            fromEntityType: surveyEvidenceLinkEntityType(se.kind),
            fromEntityId: se.id,
            sourceMethod: "workflow-apply-survey"
          }))
        ];
        if (evidenceLinkRows.length > 0) {
          await tx.evidenceLink.createMany({ data: evidenceLinkRows });
        }

        if (evidenceChunkIds.length > 0) {
          await tx.observationAnalysisChunk.createMany({
            data: evidenceChunkIds.map(chunkId => ({
              observationId,
              chunkId
            })),
            skipDuplicates: true
          });
        }
      }

      const candObj = cand as Record<string, unknown>;
      const labelThemes = collectThemeLabelsFromObservation(candObj);
      const linkedThemeIds = new Set<string>();
      const sortOrder = { n: 0 };

      await linkThemesFromEvidenceChunkCodes({
        prisma: tx,
        projectId,
        observationId: created.id,
        chunkIds: evidenceChunkIds,
        linkedThemeIds,
        sortOrder,
        themesToRollup
      });

      const themeIdsFromModel = Array.isArray(cand.themeIds)
        ? cand.themeIds.filter((x): x is string => typeof x === "string")
        : [];
      for (const tidRaw of themeIdsFromModel) {
        const tid = tidRaw.trim();
        if (!tid) continue;
        const existing = await tx.theme.findFirst({
          where: { id: tid, projectId }
        });
        if (!existing || linkedThemeIds.has(existing.id)) continue;
        linkedThemeIds.add(existing.id);
        await tx.observationTheme.create({
          data: {
            observationId: created.id,
            themeId: existing.id,
            sortOrder: sortOrder.n++
          }
        });
        themesToRollup.add(existing.id);
      }

      for (const label of labelThemes) {
        const themeRow = await findOrCreateThemeByName(tx, projectId, label);
        if (!themeRow || linkedThemeIds.has(themeRow.id)) continue;
        linkedThemeIds.add(themeRow.id);
        await tx.observationTheme.create({
          data: {
            observationId: created.id,
            themeId: themeRow.id,
            sortOrder: sortOrder.n++
          }
        });
        themesToRollup.add(themeRow.id);
      }
    },
      { maxWait: 20000, timeout: 120000 }
    );
  }

  await recomputeThemeRollups(prisma, [...themesToRollup]);

  if (isOpenVikingEnabled()) {
    void syncProjectEvidenceGraphFromDb(prisma, projectId, ovOpts).catch(err =>
      console.warn("[openviking] evidence graph sync after apply-observations", err)
    );
  }

  const url = new URL(request.url);
  const base = `${url.origin}/spaces/${spaceId}/projects/${projectId}/outcomes/observations`;
  return NextResponse.redirect(base, 303);
}
