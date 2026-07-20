import { prisma } from "@web/lib/prisma";
import {
  polarityDelta,
  scoreFromPolarities,
  type LinkPolarity,
  type SignedScore
} from "@web/lib/project-map-scoring";
import { cleanEvidenceSurfaceText } from "@web/lib/evidence-text";

type NodeKind = "evidence" | "observation" | "recommendation";
type EvidenceSourceType =
  | "analysis-chunk"
  | "highlight"
  | "manual-evidence"
  | "survey-aggregate"
  | "survey-response";

export type ProjectMapNode = {
  id: string;
  kind: NodeKind;
  title: string;
  summary?: string | null;
  tags: string[];
  confidence?: number | null;
  meta: Record<string, string | number | null | undefined>;
  signedScore: SignedScore;
};

export type ProjectMapEdge = {
  id: string;
  fromNodeId: string;
  toNodeId: string;
  polarity: LinkPolarity;
  weight: number;
  source: "evidence-link";
};

export type ProjectMapData = {
  evidence: ProjectMapNode[];
  observations: ProjectMapNode[];
  recommendations: ProjectMapNode[];
  edges: ProjectMapEdge[];
  /** Theme names from linked synthesis on observations (filters label these as themes, not codebook codes). */
  availableCodebookTags: string[];
};

const ALLOWED_POLARITIES = new Set<LinkPolarity>([
  "PROVES",
  "DISPROVES",
  "NEUTRAL"
]);

function normalizePolarity(
  raw: string | null | undefined,
  relationshipType?: string | null
): LinkPolarity {
  if (raw && ALLOWED_POLARITIES.has(raw as LinkPolarity)) {
    return raw as LinkPolarity;
  }
  const rel = (relationshipType ?? "").toLowerCase();
  if (rel.includes("disprove") || rel.includes("contradict")) return "DISPROVES";
  if (rel.includes("neutral")) return "NEUTRAL";
  return "PROVES";
}

function evidenceNodeId(sourceType: EvidenceSourceType, sourceId: string): string {
  return `evidence:${sourceType}:${sourceId}`;
}
function observationNodeId(observationId: string): string {
  return `observation:${observationId}`;
}
function recommendationNodeId(recommendationId: string): string {
  return `recommendation:${recommendationId}`;
}

// Cap for "browse" evidence rows; chunks referenced by EvidenceLink are always loaded so edges show.
const EVIDENCE_LIMIT = 300;

function analysisChunkIdsFromEvidenceLinks(
  links: Array<{ fromEntityType: string; fromEntityId: string; toEntityType: string; toEntityId: string }>
): string[] {
  const ids = new Set<string>();
  for (const l of links) {
    if (l.fromEntityType === "analysis-chunk") ids.add(l.fromEntityId);
    if (l.toEntityType === "analysis-chunk") ids.add(l.toEntityId);
  }
  return [...ids];
}

function highlightIdsFromEvidenceLinks(
  links: Array<{ fromEntityType: string; fromEntityId: string; toEntityType: string; toEntityId: string }>
): string[] {
  const ids = new Set<string>();
  for (const l of links) {
    if (l.fromEntityType === "highlight") ids.add(l.fromEntityId);
    if (l.toEntityType === "highlight") ids.add(l.toEntityId);
  }
  return [...ids];
}

function surveyEvidenceIdsFromEvidenceLinks(
  links: Array<{ fromEntityType: string; fromEntityId: string; toEntityType: string; toEntityId: string }>
): string[] {
  const ids = new Set<string>();
  for (const l of links) {
    if (l.fromEntityType === "survey-aggregate" || l.fromEntityType === "survey-response") {
      ids.add(l.fromEntityId);
    }
    if (l.toEntityType === "survey-aggregate" || l.toEntityType === "survey-response") {
      ids.add(l.toEntityId);
    }
  }
  return [...ids];
}

function formatEvidenceMapDate(d: Date): string {
  return d.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric"
  });
}

function participantLabelFromChunk(
  p: { displayName: string | null; email: string | null } | null | undefined
): string | null {
  if (!p) return null;
  const d = p.displayName?.trim();
  if (d) return d;
  const e = p.email?.trim();
  return e || null;
}

export async function loadProjectMapData(projectId: string): Promise<ProjectMapData> {
  const linksPromise = prisma
    .$queryRaw<
      Array<{
        id: string;
        fromEntityType: string;
        fromEntityId: string;
        toEntityType: string;
        toEntityId: string;
        relationshipType: string;
        polarity: string | null;
        weight: number | null;
      }>
    >`SELECT "id", "fromEntityType", "fromEntityId", "toEntityType", "toEntityId", "relationshipType", "polarity", "weight"
      FROM "EvidenceLink"
      WHERE "projectId" = ${projectId}
      ORDER BY "createdAt" ASC`
    .catch(async () => {
      // Back-compat fallback when DB has not applied Project Map migration yet.
      return prisma.$queryRaw<
        Array<{
          id: string;
          fromEntityType: string;
          fromEntityId: string;
          toEntityType: string;
          toEntityId: string;
          relationshipType: string;
        }>
      >`SELECT "id", "fromEntityType", "fromEntityId", "toEntityType", "toEntityId", "relationshipType"
        FROM "EvidenceLink"
        WHERE "projectId" = ${projectId}
        ORDER BY "createdAt" ASC`;
    })
    .then(rows =>
      rows.map(row => ({
        ...row,
        polarity: "polarity" in row ? row.polarity : null,
        weight: "weight" in row ? row.weight : null
      }))
    );

  const [links, observationHighlightRows] = await Promise.all([
    linksPromise,
    prisma.observationHighlight.findMany({
      where: { observation: { projectId } },
      select: { observationId: true, highlightId: true }
    })
  ]);

  const linkedChunkIds = analysisChunkIdsFromEvidenceLinks(links);
  const highlightIdsFromLinks = highlightIdsFromEvidenceLinks(links);
  const linkedSurveyEvidenceIds = surveyEvidenceIdsFromEvidenceLinks(links);
  const linkedHighlightIds = [
    ...new Set([
      ...highlightIdsFromLinks,
      ...observationHighlightRows.map(r => r.highlightId)
    ])
  ];
  const reservedForLinked = linkedChunkIds.length + linkedHighlightIds.length;

  const chunkInclude = {
    interview: { select: { id: true, title: true } },
    participant: { select: { displayName: true, email: true } },
    assignments: {
      where: { code: { codebookId: { not: null } } },
      select: { codeId: true }
    }
  } as const;

  const [
    chunksLinked,
    highlightsLinked,
    chunksRecent,
    manualRows,
    surveyEvidenceLinked,
    surveyEvidenceRecent,
    observations,
    recommendations
  ] = await Promise.all([
      linkedChunkIds.length > 0
        ? prisma.analysisChunk.findMany({
            where: { projectId, id: { in: linkedChunkIds } },
            include: chunkInclude
          })
        : Promise.resolve([]),
      linkedHighlightIds.length > 0
        ? prisma.highlight.findMany({
            where: { projectId, id: { in: linkedHighlightIds } },
            include: { interview: { select: { id: true, title: true } } }
          })
        : Promise.resolve([]),
      prisma.analysisChunk.findMany({
        where: {
          projectId,
          ...(linkedChunkIds.length > 0 ? { id: { notIn: linkedChunkIds } } : {})
        },
        orderBy: { createdAt: "desc" },
        take: Math.max(0, EVIDENCE_LIMIT - reservedForLinked),
        include: chunkInclude
      }),
      prisma.manualEvidence.findMany({
        where: { projectId },
        orderBy: { updatedAt: "desc" },
        take: 500
      }),
      linkedSurveyEvidenceIds.length > 0
        ? prisma.surveyEvidence.findMany({
            where: { projectId, id: { in: linkedSurveyEvidenceIds } },
            include: { surveyInstance: { select: { id: true, name: true } } }
          })
        : Promise.resolve([]),
      prisma.surveyEvidence.findMany({
        where: {
          projectId,
          ...(linkedSurveyEvidenceIds.length > 0
            ? { id: { notIn: linkedSurveyEvidenceIds } }
            : {})
        },
        orderBy: { updatedAt: "desc" },
        take: Math.max(0, 500 - linkedSurveyEvidenceIds.length),
        include: { surveyInstance: { select: { id: true, name: true } } }
      }),
    prisma.observation.findMany({
      where: { projectId },
      orderBy: { updatedAt: "desc" },
      include: {
        themes: {
          include: { theme: { select: { name: true } } },
          orderBy: { sortOrder: "asc" }
        },
      }
    }),
    prisma.recommendation.findMany({
      where: { projectId },
      orderBy: { createdAt: "asc" }
    })
  ]);

  const surveyEvidenceById = new Map<string, (typeof surveyEvidenceLinked)[number]>();
  for (const se of surveyEvidenceLinked) surveyEvidenceById.set(se.id, se);
  for (const se of surveyEvidenceRecent) surveyEvidenceById.set(se.id, se);
  const surveyEvidenceRows = [...surveyEvidenceById.values()];

  const chunkById = new Map<string, (typeof chunksLinked)[number]>();
  for (const c of chunksLinked) chunkById.set(c.id, c);
  for (const c of chunksRecent) chunkById.set(c.id, c);
  const chunks = [...chunkById.values()];

  const chunkEvidenceNodes: ProjectMapNode[] = chunks.map(c => {
    const speaker = c.speakerSummary?.trim() || null;
    const at = c.capturedAt ?? c.createdAt;
    const participantFromRow = participantLabelFromChunk(c.participant);
    const participantLabel = participantFromRow ?? (speaker || null);
    return {
    id: evidenceNodeId("analysis-chunk", c.id),
    kind: "evidence" as const,
    title:
      cleanEvidenceSurfaceText(c.text).slice(0, 90) +
      (cleanEvidenceSurfaceText(c.text).length > 90 ? "..." : ""),
    summary: cleanEvidenceSurfaceText(c.text),
    tags: ["chunk"],
    confidence: null,
    meta: {
      sourceType: "analysis-chunk" as EvidenceSourceType,
      sourceLabel: c.pipelineType === "project-map-quote" ? "Interview quote" : "Analysis chunk",
      interview: c.interview?.title ?? null,
      interviewId: c.interview?.id ?? null,
      speaker,
      codeAssignments: c.assignments.length,
      evidenceSortTimeMs: at.getTime(),
      evidenceDateLabel: formatEvidenceMapDate(at),
      participantLabel
    },
    signedScore: { proves: 0, disproves: 0, neutral: 0, score: 0 }
  };
  });

  const highlightEvidenceNodes: ProjectMapNode[] = highlightsLinked.map(h => ({
    id: evidenceNodeId("highlight", h.id),
    kind: "evidence" as const,
    title:
      cleanEvidenceSurfaceText(h.quoteText).slice(0, 90) +
      (cleanEvidenceSurfaceText(h.quoteText).length > 90 ? "..." : ""),
    summary: cleanEvidenceSurfaceText(h.quoteText),
    tags: ["highlight"],
    confidence: null,
    meta: {
      sourceType: "highlight" as EvidenceSourceType,
      sourceLabel: "Interview highlight",
      interview: h.interview?.title ?? null,
      interviewId: h.interview?.id ?? null,
      codeAssignments: 0,
      evidenceSortTimeMs: h.updatedAt.getTime(),
      evidenceDateLabel: formatEvidenceMapDate(h.createdAt),
      participantLabel: null
    },
    signedScore: { proves: 0, disproves: 0, neutral: 0, score: 0 }
  }));

  const manualEvidenceNodes: ProjectMapNode[] = manualRows.map(m => {
    const body = cleanEvidenceSurfaceText(m.bodyText);
    const titleFromUser = m.title?.trim() ?? "";
    const titleBase = titleFromUser
      ? titleFromUser.slice(0, 90) + (titleFromUser.length > 90 ? "..." : "")
      : body.slice(0, 90) + (body.length > 90 ? "..." : "");
    const at = m.updatedAt;
    return {
      id: evidenceNodeId("manual-evidence", m.id),
      kind: "evidence" as const,
      title: titleBase,
      summary: body,
      tags: ["manual-evidence"],
      confidence: null,
      meta: {
        sourceType: "manual-evidence" as EvidenceSourceType,
        sourceLabel: "Manual evidence",
        interview: null,
        interviewId: null,
        codeAssignments: 0,
        evidenceSortTimeMs: at.getTime(),
        evidenceDateLabel: formatEvidenceMapDate(m.createdAt),
        participantLabel: null
      },
      signedScore: { proves: 0, disproves: 0, neutral: 0, score: 0 }
    };
  });

  const surveyEvidenceNodes: ProjectMapNode[] = surveyEvidenceRows.map(se => {
    const sourceType: EvidenceSourceType =
      se.kind === "aggregate" ? "survey-aggregate" : "survey-response";
    const sourceLabel =
      se.kind === "aggregate" ? "Survey aggregate" : "Survey response";
    const at = se.updatedAt;
    const surveyName = se.surveyInstance?.name ?? null;
    const surveyId = se.surveyInstance?.id ?? null;
    const qk = se.questionKey;
    const ans = cleanEvidenceSurfaceText(se.answerText);

    let title: string;
    let summary: string;
    if (se.kind === "aggregate" && se.pct != null && se.bucketCount != null && se.totalCount != null) {
      const pctRounded = Math.round(se.pct * 10) / 10;
      const base = `${pctRounded}% (${se.bucketCount}/${se.totalCount}) — ${qk}: ${ans}`;
      title = base.slice(0, 90) + (base.length > 90 ? "..." : "");
      summary = `${pctRounded}% (${se.bucketCount}/${se.totalCount})\n${qk}: ${ans}`;
    } else {
      title = ans.slice(0, 90) + (ans.length > 90 ? "..." : "");
      summary = ans;
    }

    return {
      id: evidenceNodeId(sourceType, se.id),
      kind: "evidence" as const,
      title,
      summary,
      tags: [sourceType],
      confidence: null,
      meta: {
        sourceType,
        sourceLabel,
        interview: null,
        interviewId: null,
        codeAssignments: 0,
        evidenceSortTimeMs: at.getTime(),
        evidenceDateLabel: formatEvidenceMapDate(se.createdAt),
        participantLabel: null,
        surveyId,
        surveyName,
        questionKey: qk,
        bucketCount: se.bucketCount ?? null,
        totalCount: se.totalCount ?? null,
        pct: se.pct ?? null,
        responseRowIndex: se.responseRowIndex ?? null
      },
      signedScore: { proves: 0, disproves: 0, neutral: 0, score: 0 }
    };
  });

  const evidenceNodes: ProjectMapNode[] = [
    ...chunkEvidenceNodes,
    ...highlightEvidenceNodes,
    ...manualEvidenceNodes,
    ...surveyEvidenceNodes
  ];

  const observationNodes: ProjectMapNode[] = observations.map(o => ({
    id: observationNodeId(o.id),
    kind: "observation",
    title: o.name,
    summary: o.summary ? cleanEvidenceSurfaceText(o.summary) : o.summary,
    tags: o.themes.map(t => t.theme.name),
    confidence: o.confidence,
    meta: {
      evidenceCount: 0
    },
    signedScore: { proves: 0, disproves: 0, neutral: 0, score: 0 }
  }));

  const recommendationNodes: ProjectMapNode[] = recommendations.map(r => ({
    id: recommendationNodeId(r.id),
    kind: "recommendation",
    title: r.title,
    summary: r.description,
    tags: [],
    confidence: null,
    meta: {
      status: r.status,
      priority: r.priority ?? "",
      effort: r.effort ?? ""
    },
    signedScore: { proves: 0, disproves: 0, neutral: 0, score: 0 }
  }));

  const evidenceNodeSet = new Set(evidenceNodes.map(n => n.id));
  const observationNodeSet = new Set(observationNodes.map(n => n.id));
  const recommendationNodeSet = new Set(recommendationNodes.map(n => n.id));

  const edges: ProjectMapEdge[] = [];
  const edgeDedupe = new Set<string>();

  const pushEdge = (
    fromNodeId: string,
    toNodeId: string,
    polarity: LinkPolarity,
    weight: number,
    source: "evidence-link",
    idHint: string
  ) => {
    const dedupeKey = `${fromNodeId}|${toNodeId}|${source}`;
    if (edgeDedupe.has(dedupeKey)) return;
    edgeDedupe.add(dedupeKey);
    edges.push({
      id: idHint,
      fromNodeId,
      toNodeId,
      polarity,
      weight,
      source
    });
  };

  for (const link of links) {
    const polarity = normalizePolarity(link.polarity, link.relationshipType);
    const weight = link.weight ?? 1;

    const asEvidence = (t: string, id: string): string | null => {
      if (t === "analysis-chunk") return evidenceNodeId("analysis-chunk", id);
      if (t === "highlight") return evidenceNodeId("highlight", id);
      if (t === "manual-evidence") return evidenceNodeId("manual-evidence", id);
      if (t === "survey-aggregate") return evidenceNodeId("survey-aggregate", id);
      if (t === "survey-response") return evidenceNodeId("survey-response", id);
      return null;
    };
    const asObservation = (t: string, id: string): string | null =>
      t === "observation" ? observationNodeId(id) : null;
    const asRecommendation = (t: string, id: string): string | null =>
      t === "recommendation" || t === "roadmap-item"
        ? recommendationNodeId(id)
        : null;

    const fromEvidence = asEvidence(link.fromEntityType, link.fromEntityId);
    const toEvidence = asEvidence(link.toEntityType, link.toEntityId);
    const fromObservation = asObservation(link.fromEntityType, link.fromEntityId);
    const toObservation = asObservation(link.toEntityType, link.toEntityId);
    const fromRecommendation = asRecommendation(link.fromEntityType, link.fromEntityId);
    const toRecommendation = asRecommendation(link.toEntityType, link.toEntityId);

    if (
      fromEvidence &&
      toObservation &&
      evidenceNodeSet.has(fromEvidence) &&
      observationNodeSet.has(toObservation)
    ) {
      pushEdge(fromEvidence, toObservation, polarity, weight, "evidence-link", link.id);
    } else if (
      toEvidence &&
      fromObservation &&
      evidenceNodeSet.has(toEvidence) &&
      observationNodeSet.has(fromObservation)
    ) {
      pushEdge(toEvidence, fromObservation, polarity, weight, "evidence-link", link.id);
    } else if (
      fromObservation &&
      toRecommendation &&
      observationNodeSet.has(fromObservation) &&
      recommendationNodeSet.has(toRecommendation)
    ) {
      pushEdge(fromObservation, toRecommendation, polarity, weight, "evidence-link", link.id);
    } else if (
      toObservation &&
      fromRecommendation &&
      observationNodeSet.has(toObservation) &&
      recommendationNodeSet.has(fromRecommendation)
    ) {
      pushEdge(toObservation, fromRecommendation, polarity, weight, "evidence-link", link.id);
    }
  }

  for (const oh of observationHighlightRows) {
    const fromN = evidenceNodeId("highlight", oh.highlightId);
    const toN = observationNodeId(oh.observationId);
    if (evidenceNodeSet.has(fromN) && observationNodeSet.has(toN)) {
      pushEdge(
        fromN,
        toN,
        "PROVES",
        1,
        "evidence-link",
        `observation-highlight:${oh.observationId}:${oh.highlightId}`
      );
    }
  }

  const observationScoreRows = new Map<string, Array<{ polarity: LinkPolarity; weight: number }>>();
  for (const edge of edges) {
    if (!edge.toNodeId.startsWith("observation:")) continue;
    const list = observationScoreRows.get(edge.toNodeId) ?? [];
    list.push({ polarity: edge.polarity, weight: edge.weight });
    observationScoreRows.set(edge.toNodeId, list);
  }
  for (const node of observationNodes) {
    node.signedScore = scoreFromPolarities(observationScoreRows.get(node.id) ?? []);
  }

  const observationScoreById = new Map(
    observationNodes.map(node => [node.id, node.signedScore.score])
  );
  const recommendationRows = new Map<string, Array<{ polarity: LinkPolarity; weight: number }>>();
  for (const edge of edges) {
    if (!edge.fromNodeId.startsWith("observation:")) continue;
    if (!edge.toNodeId.startsWith("recommendation:")) continue;
    const obsScore = observationScoreById.get(edge.fromNodeId) ?? 0;
    const signed = obsScore * polarityDelta(edge.polarity, edge.weight);
    const polarity: LinkPolarity = signed > 0 ? "PROVES" : signed < 0 ? "DISPROVES" : "NEUTRAL";
    const list = recommendationRows.get(edge.toNodeId) ?? [];
    list.push({ polarity, weight: Math.abs(signed) || 1 });
    recommendationRows.set(edge.toNodeId, list);
  }
  for (const node of recommendationNodes) {
    node.signedScore = scoreFromPolarities(recommendationRows.get(node.id) ?? []);
  }

  const tagSet = new Set<string>();
  for (const obs of observationNodes) {
    for (const tag of obs.tags) {
      if (tag) tagSet.add(tag);
    }
  }

  const obsHasIncomingEvidence = (obsNodeId: string) =>
    edges.some(
      e => e.toNodeId === obsNodeId && e.fromNodeId.startsWith("evidence:")
    );
  const recHasIncomingObs = (recNodeId: string) =>
    edges.some(
      e => e.toNodeId === recNodeId && e.fromNodeId.startsWith("observation:")
    );

  observationNodes.sort((a, b) => {
    const la = obsHasIncomingEvidence(a.id) ? 0 : 1;
    const lb = obsHasIncomingEvidence(b.id) ? 0 : 1;
    if (la !== lb) return la - lb;
    return a.title.localeCompare(b.title, undefined, { sensitivity: "base" });
  });
  recommendationNodes.sort((a, b) => {
    const la = recHasIncomingObs(a.id) ? 0 : 1;
    const lb = recHasIncomingObs(b.id) ? 0 : 1;
    if (la !== lb) return la - lb;
    return a.title.localeCompare(b.title, undefined, { sensitivity: "base" });
  });

  return {
    evidence: evidenceNodes,
    observations: observationNodes,
    recommendations: recommendationNodes,
    edges,
    availableCodebookTags: [...tagSet].sort((a, b) => a.localeCompare(b))
  };
}

