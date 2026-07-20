import { createHash } from "node:crypto";

/** Deterministic key; truncates via hash when the full key would exceed safe index length. */
export function surveyEvidenceAggregateSourceKey(
  surveyInstanceId: string,
  questionKey: string,
  answerText: string
): string {
  const full = `agg:${surveyInstanceId}:${questionKey}:${answerText}`;
  if (full.length <= 900) return full;
  const h = createHash("sha256")
    .update(`${questionKey}\0${answerText}`, "utf8")
    .digest("hex");
  return `agg:${surveyInstanceId}:${h}`;
}

export function surveyEvidenceResponseSourceKey(
  surveyInstanceId: string,
  questionKey: string,
  responseRowIndex: number
): string {
  return `resp:${surveyInstanceId}:${questionKey}:${responseRowIndex}`;
}
