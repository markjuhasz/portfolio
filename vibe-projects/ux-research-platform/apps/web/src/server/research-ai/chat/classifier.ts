import type { PrismaClient } from "@prisma/client";

export type RetrievalStrategy =
  | "evidence_first"
  | "observation_first"
  | "recommendation_first"
  | "mixed";

const EVIDENCE_HINT =
  /\b(said|quote|verbatim|transcript|participants?\s+said|tell me what users|what did users)\b/i;
const OBS_HINT =
  /\b(insight|pattern|theme|observation|finding|confusion|summary of)\b/i;
const REC_HINT =
  /\b(recommendation|should we|priorit|roadmap|next step)\b/i;

export function classifyResearchQuestion(q: string): RetrievalStrategy {
  const s = q.trim();
  if (!s) return "mixed";
  if (EVIDENCE_HINT.test(s) && !OBS_HINT.test(s)) return "evidence_first";
  if (REC_HINT.test(s)) return "recommendation_first";
  if (OBS_HINT.test(s)) return "observation_first";
  return "mixed";
}
