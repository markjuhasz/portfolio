/**
 * Qualitative feedback intake aligned with common UX-research practice:
 * provenance (who / how captured), scope, material type, risk, and traceability.
 */
export type FeedbackSentiment = "positive" | "neutral" | "negative" | "mixed" | "unknown";
export type FeedbackUrgency = "low" | "medium" | "high" | "unknown";
export type FeedbackCaptureMode = "verbatim" | "paraphrase" | "synthesis";
export type FeedbackSensitivity = "standard" | "sensitive";

export type FeedbackCaptureContext = {
  contributorRole?: string;
  contributorLabel?: string;
  productFocus?: string;
  situation?: string;
  intakeNotes?: string;
  sentiment?: FeedbackSentiment;
  urgency?: FeedbackUrgency;
  captureMode?: FeedbackCaptureMode;
  sensitivity?: FeedbackSensitivity;
  relatedUrl?: string;
};

const SENTIMENTS = new Set<FeedbackSentiment>(["positive", "neutral", "negative", "mixed", "unknown"]);
const URGENCIES = new Set<FeedbackUrgency>(["low", "medium", "high", "unknown"]);
const CAPTURE_MODES = new Set<FeedbackCaptureMode>(["verbatim", "paraphrase", "synthesis"]);
const SENS = new Set<FeedbackSensitivity>(["standard", "sensitive"]);

function trimStr(v: unknown, max: number): string | undefined {
  if (typeof v !== "string") return undefined;
  const t = v.trim();
  if (!t) return undefined;
  return t.slice(0, max);
}

function pickEnum<T extends string>(v: unknown, allowed: Set<T>): T | undefined {
  if (typeof v !== "string") return undefined;
  const s = v.trim() as T;
  return allowed.has(s) ? s : undefined;
}

/** Parse and normalize JSON from API or DB; unknown keys ignored. */
export function parseFeedbackCaptureContext(raw: unknown): FeedbackCaptureContext {
  if (raw === null || raw === undefined) return {};
  if (typeof raw !== "object" || Array.isArray(raw)) return {};
  const o = raw as Record<string, unknown>;
  const related = trimStr(o.relatedUrl, 2000);
  const out: FeedbackCaptureContext = {};
  const cr = trimStr(o.contributorRole, 200);
  const cl = trimStr(o.contributorLabel, 200);
  const pf = trimStr(o.productFocus, 500);
  const sit = trimStr(o.situation, 4000);
  const inn = trimStr(o.intakeNotes, 2000);
  if (cr) out.contributorRole = cr;
  if (cl) out.contributorLabel = cl;
  if (pf) out.productFocus = pf;
  if (sit) out.situation = sit;
  if (inn) out.intakeNotes = inn;
  const se = pickEnum(o.sentiment, SENTIMENTS);
  if (se) out.sentiment = se;
  const ur = pickEnum(o.urgency, URGENCIES);
  if (ur) out.urgency = ur;
  const cm = pickEnum(o.captureMode, CAPTURE_MODES);
  if (cm) out.captureMode = cm;
  const sn = pickEnum(o.sensitivity, SENS);
  if (sn) out.sensitivity = sn;
  if (related && /^https?:\/\//i.test(related)) out.relatedUrl = related;
  return out;
}

export function captureContextSummaryLines(ctx: FeedbackCaptureContext): string[] {
  const lines: string[] = [];
  if (ctx.contributorRole || ctx.contributorLabel) {
    const parts = [ctx.contributorRole, ctx.contributorLabel].filter(Boolean);
    if (parts.length) lines.push(`Stakeholder: ${parts.join(" · ")}`);
  }
  if (ctx.productFocus) lines.push(`Focus: ${ctx.productFocus}`);
  if (ctx.sentiment && ctx.sentiment !== "unknown") lines.push(`Sentiment: ${ctx.sentiment}`);
  if (ctx.urgency && ctx.urgency !== "unknown") lines.push(`Urgency: ${ctx.urgency}`);
  if (ctx.captureMode) lines.push(`Capture: ${ctx.captureMode}`);
  if (ctx.sensitivity === "sensitive") lines.push("Sensitivity: sensitive / handle carefully");
  return lines;
}

export function hasCaptureContextContent(ctx: FeedbackCaptureContext): boolean {
  return Object.keys(ctx).length > 0;
}
