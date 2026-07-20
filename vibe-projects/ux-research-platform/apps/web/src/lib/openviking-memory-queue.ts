import { Queue } from "bullmq";
import { getBullmqRedisConnection } from "@web/lib/redis-bullmq-connection";

const DEBOUNCE_MS = 3000;

/**
 * Debounced OpenViking project memory sync (worker stages memory/ + entities/).
 * Collapses bursts per project via stable jobId + remove waiting/delayed + re-add with delay.
 */
export async function queueOpenVikingMemorySync(projectId: string): Promise<void> {
  const connection = getBullmqRedisConnection();
  const queue = new Queue("openviking-memory", { connection });
  const jobId = `ov-memory:${projectId}`;
  try {
    const existing = await queue.getJob(jobId);
    if (existing) {
      const state = await existing.getState();
      if (state === "waiting" || state === "delayed") {
        await existing.remove();
      }
    }
    await queue.add(
      "sync",
      { projectId },
      {
        jobId,
        delay: DEBOUNCE_MS,
        removeOnComplete: true,
        removeOnFail: 50
      }
    );
  } finally {
    await queue.close();
  }
}
