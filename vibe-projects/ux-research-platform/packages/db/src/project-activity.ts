import type { Prisma, PrismaClient } from "@prisma/client";
import { PROJECT_ACTIVITY_SUMMARY_MAX } from "./openviking-memory-caps";

export type RecordProjectActivityInput = {
  projectId: string;
  kind: string;
  entityType?: string | null;
  entityId?: string | null;
  summary: string;
  payload?: Prisma.InputJsonValue | null;
};

function clipSummary(s: string): string {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length <= PROJECT_ACTIVITY_SUMMARY_MAX
    ? t
    : `${t.slice(0, PROJECT_ACTIVITY_SUMMARY_MAX - 1)}…`;
}

/**
 * Inserts a project activity row (short summary, optional JSON payload).
 * Used for OpenViking memory sync and chat digest.
 */
export async function recordProjectActivity(
  prisma: PrismaClient,
  input: RecordProjectActivityInput
): Promise<void> {
  const kind = input.kind.trim().slice(0, 120);
  if (!kind) return;
  await prisma.projectActivity.create({
    data: {
      projectId: input.projectId,
      kind,
      entityType:
        input.entityType != null && input.entityType.trim()
          ? input.entityType.trim().slice(0, 64)
          : null,
      entityId:
        input.entityId != null && input.entityId.trim()
          ? input.entityId.trim().slice(0, 64)
          : null,
      summary: clipSummary(input.summary || kind),
      ...(input.payload !== undefined && input.payload !== null
        ? { payload: input.payload }
        : {})
    }
  });
}
