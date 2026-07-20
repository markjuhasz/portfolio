import type { PrismaClient } from "@prisma/client";
import {
  PROJECT_ACTIVITY_QUERY_LIMIT,
  PROJECT_CHAT_DIGEST_MAX_DEFAULT,
  PROJECT_CHAT_DIGEST_MAX_FULL
} from "./openviking-memory-caps";

export type BuildProjectMemoryDigestOptions = {
  /** When true, allow a larger digest (project chat "full" retrieval). */
  fullRetrieval?: boolean;
  maxChars?: number;
};

/**
 * Bounded plain-text digest for project chat system prompt (Postgres-backed).
 */
export async function buildProjectMemoryDigestForChat(
  prisma: PrismaClient,
  projectId: string,
  opts?: BuildProjectMemoryDigestOptions
): Promise<string> {
  const cap =
    opts?.maxChars ??
    (opts?.fullRetrieval ? PROJECT_CHAT_DIGEST_MAX_FULL : PROJECT_CHAT_DIGEST_MAX_DEFAULT);

  const [
    project,
    interviewCount,
    participantCount,
    chunkCount,
    observationCount,
    recommendationCount,
    activities
  ] = await Promise.all([
    prisma.project.findFirst({
      where: { id: projectId },
      select: {
        name: true,
        status: true,
        productArea: true,
        summary: true,
        updatedAt: true
      }
    }),
    prisma.interview.count({ where: { projectId } }),
    prisma.participant.count({ where: { projectId } }),
    prisma.analysisChunk.count({ where: { projectId } }),
    prisma.observation.count({ where: { projectId } }),
    prisma.recommendation.count({ where: { projectId } }),
    prisma.projectActivity.findMany({
      where: { projectId },
      orderBy: { createdAt: "desc" },
      take: Math.min(50, PROJECT_ACTIVITY_QUERY_LIMIT),
      select: {
        createdAt: true,
        kind: true,
        entityType: true,
        entityId: true,
        summary: true
      }
    })
  ]);

  if (!project) {
    return "(project not found)";
  }

  const lines: string[] = [
    `Project: ${project.name}`,
    `Status: ${project.status}`,
    project.productArea ? `Product area: ${project.productArea}` : "",
    project.summary ? `Summary: ${project.summary.replace(/\s+/g, " ").trim().slice(0, 400)}` : "",
    "",
    "Counts:",
    `- Interviews: ${interviewCount}, Participants: ${participantCount}, Evidence chunks: ${chunkCount}, Observations: ${observationCount}, Recommendations: ${recommendationCount}`,
    "",
    "Recent activity (newest first):"
  ].filter(Boolean);

  if (activities.length === 0) {
    lines.push("(none recorded yet)");
  } else {
    for (const a of activities) {
      const ent =
        a.entityType && a.entityId ? ` ${a.entityType}:${a.entityId}` : "";
      lines.push(
        `- ${a.createdAt.toISOString()} [${a.kind}]${ent} — ${a.summary}`
      );
    }
  }

  let out = lines.join("\n").replace(/\s+\n/g, "\n").trim();
  if (out.length > cap) {
    out = `${out.slice(0, cap - 1)}…`;
  }
  return out;
}
