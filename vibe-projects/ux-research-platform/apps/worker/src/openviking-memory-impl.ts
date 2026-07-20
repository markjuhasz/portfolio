import fs from "fs/promises";
import path from "path";
import type { PrismaClient } from "@prisma/client";
import { writeProjectMemoryStaging } from "@ux-platform/db/src/project-memory-staging";
import {
  addResourceDirectory,
  isOpenVikingEnabled,
  openVikingHealth,
  prepareStagingDir
} from "./openviking-client.js";

export function projectMemoryTargetUri(projectId: string): string {
  return `viking://resources/ux-platform/${projectId}/memory/`;
}

export function projectEntitiesTargetUri(projectId: string): string {
  return `viking://resources/ux-platform/${projectId}/entities/`;
}

async function rmStagingQuiet(dir: string | undefined): Promise<void> {
  if (!dir) return;
  await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
}

/**
 * Stages Postgres-backed project memory + entity stubs and ingests into OpenViking.
 */
export async function syncProjectMemoryToOpenViking(
  prisma: PrismaClient,
  projectId: string
): Promise<void> {
  if (!isOpenVikingEnabled()) return;
  if (!(await openVikingHealth())) {
    console.warn("[openviking-memory] skip sync (health check failed)", projectId);
    return;
  }

  let base: string | undefined;
  try {
    base = await prepareStagingDir("project-memory-pack", projectId, `${Date.now()}`);
    const memoryDir = path.join(base, "memory_xfer");
    const entitiesDir = path.join(base, "entities_xfer");
    await fs.mkdir(memoryDir, { recursive: true });
    await fs.mkdir(entitiesDir, { recursive: true });

    await writeProjectMemoryStaging(prisma, projectId, { memoryDir, entitiesDir });

    await addResourceDirectory(memoryDir, projectMemoryTargetUri(projectId));
    await addResourceDirectory(entitiesDir, projectEntitiesTargetUri(projectId));

    console.info("[openviking-memory] synced", projectId);
  } catch (e) {
    console.warn("[openviking-memory] sync failed:", projectId, e);
  } finally {
    await rmStagingQuiet(base);
  }
}
