import { Queue } from "bullmq";
import { getBullmqRedisConnection } from "@web/lib/redis-bullmq-connection";

/** Queues worker job: LLM splits transcript into exactly `speakerCount` speakers. */
export async function queueSpeakerSegmentationJob(
  interviewId: string,
  speakerCount: number
): Promise<void> {
  const connection = getBullmqRedisConnection();
  const queue = new Queue("interview-analysis", { connection });
  try {
    await queue.add("segment-speakers", {
      interviewId,
      mode: "segment-speakers",
      speakerCount
    });
  } finally {
    await queue.close();
  }
}
