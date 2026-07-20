import type { PrismaClient } from "@prisma/client";

const MAX_IDS_IN_DIGEST = 48;

export type InputSessionSummary = {
  key: string;
  label: string;
  sessionDate: string | null;
  participantNames: string[];
};

export type CodeFrequencyRow = {
  label: string;
  count: number;
};

export type SynthesisJobDigestEntities = {
  job: {
    id: string;
    task: string;
    role: string;
    model: string;
    outputType: string;
    completedAt: Date | null;
    status: string;
  };
  chunkIds: string[];
  /** Distinct input sessions (interview or feedback) contributing chunks from this job. */
  inputSessions: InputSessionSummary[];
  /** All code labels applied to job chunks, sorted by frequency descending. */
  codeFrequency: CodeFrequencyRow[];
  documents: { id: string; title: string; kind: string }[];
  journeySteps: { id: string; stage: string }[];
  recommendations: { id: string; title: string }[];
  iaTreeNodes: { id: string; label: string; treeTitle: string }[];
};

function sessionDateLabel(d: Date | null | undefined): string | null {
  if (!d || !(d instanceof Date) || Number.isNaN(d.getTime())) return null;
  try {
    return d.toISOString().slice(0, 10);
  } catch {
    return null;
  }
}

/**
 * Loads counts, ids, input-session context, and code frequencies for synthesis-job RAG + chat resolution.
 */
export async function loadSynthesisJobDigestEntities(
  prisma: PrismaClient,
  projectId: string,
  jobId: string
): Promise<SynthesisJobDigestEntities | null> {
  const job = await prisma.synthesisJob.findFirst({
    where: { id: jobId, projectId },
    select: {
      id: true,
      task: true,
      role: true,
      model: true,
      outputType: true,
      completedAt: true,
      status: true
    }
  });
  if (!job) return null;

  const [chunksWithMeta, documents, journeys, recommendations, trees, codeGroups] =
    await Promise.all([
      prisma.analysisChunk.findMany({
        where: { projectId, sourceSynthesisJobId: jobId },
        select: {
          id: true,
          capturedAt: true,
          interview: {
            select: {
              id: true,
              title: true,
              startedAt: true,
              endedAt: true,
              scheduledAt: true,
              createdAt: true,
              participants: {
                select: {
                  participant: { select: { displayName: true } }
                }
              }
            }
          },
          feedbackItem: {
            select: {
              id: true,
              title: true,
              sessionAt: true,
              createdAt: true
            }
          },
          participant: { select: { displayName: true } },
          assignments: {
            select: {
              code: { select: { label: true } }
            }
          }
        },
        orderBy: { createdAt: "asc" },
        take: 3000
      }),
      prisma.projectDocument.findMany({
        where: { sourceSynthesisJobId: jobId },
        select: { id: true, title: true, kind: true },
        orderBy: { title: "asc" }
      }),
      prisma.journeyStep.findMany({
        where: { sourceSynthesisJobId: jobId },
        select: { id: true, stage: true },
        orderBy: { sortOrder: "asc" }
      }),
      prisma.recommendation.findMany({
        where: { sourceSynthesisJobId: jobId },
        select: { id: true, title: true },
        orderBy: { title: "asc" }
      }),
      prisma.iaTree.findMany({
        where: { sourceSynthesisJobId: jobId },
        select: {
          id: true,
          title: true,
          nodes: { select: { id: true, label: true }, orderBy: { sortOrder: "asc" } }
        }
      }),
      prisma.chunkCodeAssignment.groupBy({
        by: ["codeId"],
        where: {
          chunk: { projectId, sourceSynthesisJobId: jobId }
        },
        _count: { _all: true }
      })
    ]);

  const chunkIds = chunksWithMeta.map(c => c.id);

  const sessionMap = new Map<string, InputSessionSummary>();

  for (const ch of chunksWithMeta) {
    if (ch.interview) {
      const iv = ch.interview;
      const key = `interview:${iv.id}`;
      const names = new Set<string>();
      for (const p of iv.participants) {
        const n = p.participant.displayName?.trim();
        if (n) names.add(n);
      }
      const pn = ch.participant?.displayName?.trim();
      if (pn) names.add(pn);
      const date =
        sessionDateLabel(iv.startedAt) ??
        sessionDateLabel(iv.scheduledAt) ??
        sessionDateLabel(iv.endedAt) ??
        sessionDateLabel(iv.createdAt);
      const label = iv.title?.trim() || `Interview ${iv.id.slice(0, 8)}`;
      const existing = sessionMap.get(key);
      if (!existing) {
        sessionMap.set(key, {
          key,
          label,
          sessionDate: date,
          participantNames: [...names]
        });
      } else {
        for (const n of names) {
          if (!existing.participantNames.includes(n)) existing.participantNames.push(n);
        }
        if (!existing.sessionDate && date) existing.sessionDate = date;
      }
    } else if (ch.feedbackItem) {
      const fb = ch.feedbackItem;
      const key = `feedback:${fb.id}`;
      const names = new Set<string>();
      const pn = ch.participant?.displayName?.trim();
      if (pn) names.add(pn);
      const date =
        sessionDateLabel(ch.capturedAt) ??
        sessionDateLabel(fb.sessionAt) ??
        sessionDateLabel(fb.createdAt);
      const label = fb.title?.trim() || `Feedback session ${fb.id.slice(0, 8)}`;
      const existing = sessionMap.get(key);
      if (!existing) {
        sessionMap.set(key, {
          key,
          label,
          sessionDate: date,
          participantNames: [...names]
        });
      } else {
        for (const n of names) {
          if (!existing.participantNames.includes(n)) existing.participantNames.push(n);
        }
        if (!existing.sessionDate && date) existing.sessionDate = date;
      }
    }
  }

  const inputSessions = [...sessionMap.values()].sort((a, b) =>
    (a.label || "").localeCompare(b.label || "")
  );

  const codeIds = codeGroups.map(g => g.codeId);
  const codes =
    codeIds.length > 0
      ? await prisma.code.findMany({
          where: { id: { in: codeIds }, projectId },
          select: { id: true, label: true }
        })
      : [];
  const labelById = new Map(codes.map(c => [c.id, c.label]));

  const codeFrequency: CodeFrequencyRow[] = codeGroups
    .map(g => ({
      label: (labelById.get(g.codeId) ?? g.codeId).trim(),
      count: g._count._all
    }))
    .filter(r => r.label.length > 0)
    .sort((a, b) => b.count - a.count);

  const iaTreeNodes: { id: string; label: string; treeTitle: string }[] = [];
  for (const t of trees) {
    for (const n of t.nodes) {
      iaTreeNodes.push({ id: n.id, label: n.label, treeTitle: t.title });
    }
  }

  return {
    job,
    chunkIds,
    inputSessions,
    codeFrequency,
    documents,
    journeySteps: journeys,
    recommendations,
    iaTreeNodes
  };
}

/** Flat text embedded for `ArtifactRetrievalChunk` (synthesis_job source): sessions, code stats, ids. */
export function buildSynthesisJobIndexingDigestText(entities: SynthesisJobDigestEntities): string {
  const lines: string[] = [];
  const j = entities.job;
  lines.push("Synthesis job retrieval digest");
  lines.push(`Job id: ${j.id}`);
  lines.push(`Task: ${j.task.slice(0, 800)}`);
  lines.push(`Role: ${j.role}`);
  lines.push(`Model: ${j.model}`);
  lines.push(`Output type: ${j.outputType}`);
  lines.push(`Status: ${j.status}`);
  if (j.completedAt) lines.push(`Completed: ${j.completedAt.toISOString()}`);
  lines.push("");

  lines.push("Input sessions (evidence sources):");
  if (entities.inputSessions.length === 0) {
    lines.push("  (none linked via interview or feedback item)");
  } else {
    for (const s of entities.inputSessions) {
      const datePart = s.sessionDate ? ` · date ${s.sessionDate}` : "";
      const people =
        s.participantNames.length > 0
          ? ` · participants: ${s.participantNames.join(", ")}`
          : "";
      lines.push(`  - ${s.label}${datePart}${people}`);
    }
  }
  lines.push("");

  lines.push("Codes applied to this job’s chunks (label × chunk-assignments):");
  if (entities.codeFrequency.length === 0) {
    lines.push("  (none)");
  } else {
    for (const c of entities.codeFrequency) {
      lines.push(`  - ${c.label}: ${c.count}`);
    }
  }
  lines.push("");

  lines.push(`Analysis chunks produced: ${entities.chunkIds.length}`);
  const idSample = entities.chunkIds.slice(0, MAX_IDS_IN_DIGEST);
  if (idSample.length) {
    lines.push(
      `Chunk ids: ${idSample.join(", ")}${
        entities.chunkIds.length > MAX_IDS_IN_DIGEST
          ? ` (+${entities.chunkIds.length - MAX_IDS_IN_DIGEST} more)`
          : ""
      }`
    );
  }
  lines.push(`Project documents: ${entities.documents.length}`);
  for (const d of entities.documents.slice(0, 24)) {
    lines.push(`  doc ${d.id}: [${d.kind}] ${d.title}`);
  }
  lines.push(`Journey steps: ${entities.journeySteps.length}`);
  for (const s of entities.journeySteps.slice(0, 20)) {
    lines.push(`  journey ${s.id}: ${s.stage}`);
  }
  lines.push(`Recommendations: ${entities.recommendations.length}`);
  for (const r of entities.recommendations.slice(0, 20)) {
    lines.push(`  rec ${r.id}: ${r.title}`);
  }
  lines.push(`IA tree nodes: ${entities.iaTreeNodes.length}`);
  for (const n of entities.iaTreeNodes.slice(0, 24)) {
    lines.push(`  ia ${n.id}: ${n.treeTitle} › ${n.label}`);
  }

  return lines.join("\n").slice(0, 120_000);
}

export type SynthesisJobArtifactLinks = {
  synthesisWorkbenchPath: string;
  chunksPath: string;
  outcomesPath: string;
};

/** Human-readable body for chat drawer / lazy-load (canonical DB view, not embedding shards). */
export function formatSynthesisJobArtifactForChat(args: {
  spaceId: string;
  projectId: string;
  entities: SynthesisJobDigestEntities;
}): { fullText: string; links: SynthesisJobArtifactLinks } {
  const { spaceId, projectId, entities } = args;
  const base = `/spaces/${spaceId}/projects/${projectId}`;
  const links: SynthesisJobArtifactLinks = {
    synthesisWorkbenchPath: `${base}/synthesis/workbench-pro`,
    chunksPath: `${base}/processing/coding/chunks`,
    outcomesPath: `${base}/outcomes`
  };

  const lines: string[] = [];
  lines.push("## Synthesis run");
  lines.push("");
  lines.push(`**Task:** ${entities.job.task}`);
  lines.push(`**Role:** ${entities.job.role}`);
  lines.push(`**Output type:** ${entities.job.outputType}`);
  lines.push(`**Status:** ${entities.job.status}`);
  if (entities.job.completedAt) {
    lines.push(`**Completed:** ${entities.job.completedAt.toLocaleString()}`);
  }
  lines.push("");

  lines.push("### Input sessions");
  if (entities.inputSessions.length === 0) {
    lines.push("*No interview or feedback session linked on chunks from this run.*");
  } else {
    for (const s of entities.inputSessions) {
      const date = s.sessionDate ? `**Date:** ${s.sessionDate}` : "";
      const people =
        s.participantNames.length > 0
          ? `**Participants:** ${s.participantNames.join(", ")}`
          : "";
      const bits = [date, people].filter(Boolean).join(" · ");
      lines.push(`- **${s.label}**${bits ? ` — ${bits}` : ""}`);
    }
  }
  lines.push("");

  lines.push("### Code coverage (this run)");
  if (entities.codeFrequency.length === 0) {
    lines.push("*No code assignments on chunks from this run.*");
  } else {
    for (const c of entities.codeFrequency) {
      lines.push(`- **${c.label}** — ${c.count} assignment(s)`);
    }
  }
  lines.push("");

  lines.push("### Outputs from this run");
  lines.push(`- **${entities.chunkIds.length}** coded chunk(s)`);
  lines.push(`- **${entities.documents.length}** project document(s)`);
  lines.push(`- **${entities.journeySteps.length}** journey step(s)`);
  lines.push(`- **${entities.recommendations.length}** recommendation(s)`);
  lines.push(`- **${entities.iaTreeNodes.length}** IA tree node(s)`);
  lines.push("");

  if (entities.documents.length > 0) {
    lines.push("### Documents");
    for (const d of entities.documents) {
      lines.push(`- ${d.title} (${d.kind})`);
    }
    lines.push("");
  }
  if (entities.journeySteps.length > 0) {
    lines.push("### Journey stages");
    for (const s of entities.journeySteps) {
      lines.push(`- ${s.stage}`);
    }
    lines.push("");
  }
  if (entities.recommendations.length > 0) {
    lines.push("### Recommendations");
    for (const r of entities.recommendations) {
      lines.push(`- ${r.title}`);
    }
    lines.push("");
  }

  return { fullText: lines.join("\n"), links };
}
