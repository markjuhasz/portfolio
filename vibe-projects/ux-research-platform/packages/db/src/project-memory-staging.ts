import fs from "fs/promises";
import path from "path";
import type { PrismaClient } from "@prisma/client";
import {
  PROJECT_ACTIVITY_QUERY_LIMIT,
  PROJECT_MEMORY_ENTITY_FILE_MAX,
  PROJECT_MEMORY_ENTITY_INTERVIEW_MAX,
  PROJECT_MEMORY_ENTITY_PARTICIPANT_MAX,
  PROJECT_MEMORY_EVENT_FILE_BODY_MAX,
  PROJECT_MEMORY_EVENT_FILES_MAX
} from "./openviking-memory-caps";

export type ProjectMemoryStagingDirs = {
  memoryDir: string;
  entitiesDir: string;
};

/**
 * Writes OpenViking staging trees:
 * - memoryDir: digest.md + events/*.md
 * - entitiesDir: interviews/*.meta.md, participants/*.meta.md
 */
export async function writeProjectMemoryStaging(
  prisma: PrismaClient,
  projectId: string,
  dirs: ProjectMemoryStagingDirs
): Promise<void> {
  const { memoryDir, entitiesDir } = dirs;
  const eventsDir = path.join(memoryDir, "events");
  await fs.mkdir(eventsDir, { recursive: true });
  const intDir = path.join(entitiesDir, "interviews");
  const partDir = path.join(entitiesDir, "participants");
  await fs.mkdir(intDir, { recursive: true });
  await fs.mkdir(partDir, { recursive: true });

  const [
    project,
    interviewCount,
    participantCount,
    chunkCount,
    observationCount,
    recommendationCount,
    activities,
    interviews,
    participants
  ] = await Promise.all([
    prisma.project.findFirst({
      where: { id: projectId },
      select: {
        id: true,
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
      take: PROJECT_ACTIVITY_QUERY_LIMIT,
      select: {
        id: true,
        createdAt: true,
        kind: true,
        entityType: true,
        entityId: true,
        summary: true
      }
    }),
    prisma.interview.findMany({
      where: { projectId },
      orderBy: { updatedAt: "desc" },
      take: PROJECT_MEMORY_ENTITY_INTERVIEW_MAX,
      select: {
        id: true,
        title: true,
        status: true,
        scheduledAt: true,
        startedAt: true,
        endedAt: true,
        summaryText: true,
        updatedAt: true
      }
    }),
    prisma.participant.findMany({
      where: { projectId },
      orderBy: { updatedAt: "desc" },
      take: PROJECT_MEMORY_ENTITY_PARTICIPANT_MAX,
      select: {
        id: true,
        displayName: true,
        email: true,
        updatedAt: true
      }
    })
  ]);

  if (!project) {
    throw new Error(`writeProjectMemoryStaging: project not found ${projectId}`);
  }

  const activityLines = activities.map(a => {
    const iso = a.createdAt.toISOString();
    const ent =
      a.entityType && a.entityId ? ` ${a.entityType}:${a.entityId}` : "";
    return `- ${iso} [${a.kind}]${ent} — ${a.summary}`;
  });

  const digestBody = [
    "---",
    `meta: ${JSON.stringify({ type: "project_memory_digest", projectId, generatedAt: new Date().toISOString() })}`,
    "---",
    "",
    `# ${project.name}`,
    "",
    "## Counts",
    "",
    `- Interviews: ${interviewCount}`,
    `- Participants: ${participantCount}`,
    `- Evidence chunks: ${chunkCount}`,
    `- Observations: ${observationCount}`,
    `- Recommendations: ${recommendationCount}`,
    "",
    "## Recent activity",
    "",
    ...(activityLines.length > 0 ? activityLines : ["(none yet)"]),
    ""
  ].join("\n");

  await fs.writeFile(
    path.join(memoryDir, "digest.md"),
    digestBody.slice(0, 80_000),
    "utf8"
  );

  const eventSlice = activities.slice(0, PROJECT_MEMORY_EVENT_FILES_MAX);
  for (const a of eventSlice) {
    const safeKind = a.kind.replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0, 60) || "event";
    const fname = `${a.createdAt.toISOString().replace(/[:.]/g, "-")}_${safeKind}_${a.id.slice(0, 8)}.md`;
    const evBody = [
      "---",
      `meta: ${JSON.stringify({
        type: "project_activity",
        activityId: a.id,
        projectId,
        kind: a.kind,
        entityType: a.entityType,
        entityId: a.entityId
      })}`,
      "---",
      "",
      a.summary
    ].join("\n");
    await fs.writeFile(
      path.join(eventsDir, fname),
      evBody.slice(0, PROJECT_MEMORY_EVENT_FILE_BODY_MAX),
      "utf8"
    );
  }

  for (const iv of interviews) {
    const meta = {
      type: "interview_entity",
      interviewId: iv.id,
      projectId,
      title: iv.title,
      status: iv.status
    };
    const body = [
      "---",
      `meta: ${JSON.stringify(meta)}`,
      "---",
      "",
      `## ${iv.title ?? "Interview"}`,
      "",
      `Status: ${iv.status}`,
      iv.scheduledAt ? `Scheduled: ${iv.scheduledAt.toISOString()}` : "",
      iv.summaryText?.trim()
        ? `\nSummary (excerpt): ${iv.summaryText.trim().slice(0, 1200)}`
        : ""
    ]
      .filter(Boolean)
      .join("\n");
    await fs.writeFile(
      path.join(intDir, `${iv.id}.meta.md`),
      body.slice(0, PROJECT_MEMORY_ENTITY_FILE_MAX),
      "utf8"
    );
  }

  for (const p of participants) {
    const meta = {
      type: "participant_entity",
      participantId: p.id,
      projectId
    };
    const body = [
      "---",
      `meta: ${JSON.stringify(meta)}`,
      "---",
      "",
      `## ${p.displayName ?? "Participant"}`,
      "",
      p.email ? `Email: ${p.email}` : ""
    ]
      .filter(Boolean)
      .join("\n");
    await fs.writeFile(
      path.join(partDir, `${p.id}.meta.md`),
      body.slice(0, PROJECT_MEMORY_ENTITY_FILE_MAX),
      "utf8"
    );
  }
}
