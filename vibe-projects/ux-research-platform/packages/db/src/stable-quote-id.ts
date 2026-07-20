import { createHash } from "node:crypto";

type SessionRef =
  | { interviewId: string; feedbackItemId?: undefined; projectInline?: undefined }
  | { feedbackItemId: string; interviewId?: undefined; projectInline?: undefined }
  | { projectInline: true; interviewId?: undefined; feedbackItemId?: undefined };

/** Stable id for AnalysisChunk.stableQuoteId (unique per project with @@unique). */
export function buildStableQuoteId(
  params: {
    projectId: string;
    workflowNodeId: string;
    sequenceIndex: number;
    text: string;
  } & SessionRef
): string {
  const sessionKey =
    "projectInline" in params && params.projectInline
      ? `project-map:${params.projectId}`
      : params.feedbackItemId != null
        ? `feedback:${params.feedbackItemId}`
        : `interview:${params.interviewId ?? ""}`;
  const digest = createHash("sha1")
    .update(
      `${params.projectId}:${sessionKey}:${params.workflowNodeId}:${params.sequenceIndex}:${params.text}`
    )
    .digest("hex")
    .slice(0, 12)
    .toUpperCase();
  return `Q-${params.projectId.slice(0, 8)}-${digest}`;
}
