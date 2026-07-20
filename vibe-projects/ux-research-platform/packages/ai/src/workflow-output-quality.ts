import {
  workflowObservationOutputRowSchema,
  workflowRecommendationQualityRowSchema
} from "./model-output-schemas.js";

const SOLUTIONING_RE =
  /\b(should|must\s+add|need\s+to\s+add|we\s+should|add\s+a|add\s+an|change\s+the|improve\s+by|introduce|redesign|replace\s+the|fix\s+the|enable\s+users\s+to|put\s+a\s+button|build\s+a)\b/i;

const QUOTE_SUMMARY_START =
  /^(users\s+said|user\s+said|participants\s+said|participant\s+said|a\s+user\s+said|they\s+said|someone\s+said)\b/i;

const VAGUE_SURFACES = new Set([
  "product",
  "experience",
  "app",
  "the app",
  "the product",
  "the experience",
  "overall",
  "general",
  "ux",
  "ui"
]);

const ACTION_VERB_RE =
  /\b(clarify|make|add|improve|expose|reduce|support|define|test|iterate|investigate|prioritize|remove|simplify|reorder|restructure|document|train|align|adjust|refine|validate|monitor|ship|roll\s*out|communicate|standardize|instrument|prototype|research)\b/i;

const OBS_KINDS = new Set([
  "behavior",
  "friction",
  "need",
  "expectation",
  "mental_model",
  "pattern"
]);

const EV_STRENGTH = new Set(["weak", "moderate", "strong"]);

function tokenize(text: string): Set<string> {
  const words = text.toLowerCase().match(/[a-z0-9]{3,}/g) ?? [];
  return new Set(words);
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 0;
  let inter = 0;
  for (const x of a) {
    if (b.has(x)) inter += 1;
  }
  const uni = a.size + b.size - inter;
  return uni === 0 ? 0 : inter / uni;
}

function evidenceIdCount(row: Record<string, unknown>): number {
  const hl = Array.isArray(row.highlightIds) ? row.highlightIds.filter((x): x is string => typeof x === "string") : [];
  const ch = Array.isArray(row.chunkIds) ? row.chunkIds.filter((x): x is string => typeof x === "string") : [];
  return new Set([...hl.map(s => s.trim()), ...ch.map(s => s.trim())].filter(Boolean)).size;
}

/** Map legacy numeric confidence (0–1) to qualitative levels. */
export function confidenceNumberToLevel(n: number): "low" | "medium" | "high" {
  if (n >= 0.72) return "high";
  if (n >= 0.45) return "medium";
  return "low";
}

export function confidenceLevelToNumber(level: "low" | "medium" | "high"): number {
  switch (level) {
    case "high":
      return 0.78;
    case "medium":
      return 0.55;
    default:
      return 0.33;
  }
}

export function composeRecommendationDescription(row: {
  surface: string;
  action: string;
  goal: string;
  rationale: string;
}): string {
  const parts = [
    `[Surface: ${row.surface.trim()}]`,
    row.action.trim(),
    `Goal: ${row.goal.trim()}.`,
    row.rationale.trim()
  ];
  return parts.join(" ").slice(0, 8000);
}

export function isNewObservationShape(row: Record<string, unknown>): boolean {
  const title = String(row.title ?? row.name ?? "").trim();
  const statement = String(row.statement ?? row.summary ?? "").trim();
  const conf = row.confidence;
  const confOk =
    conf === "low" ||
    conf === "medium" ||
    conf === "high" ||
    (typeof conf === "number" && !Number.isNaN(conf));
  return (
    title.length >= 8 &&
    statement.length >= 40 &&
    typeof row.kind === "string" &&
    OBS_KINDS.has(row.kind) &&
    typeof row.whyItMatters === "string" &&
    row.whyItMatters.trim().length >= 20 &&
    typeof row.evidenceStrength === "string" &&
    EV_STRENGTH.has(row.evidenceStrength) &&
    confOk
  );
}

export function isNewRecommendationShape(row: Record<string, unknown>): boolean {
  return (
    typeof row.action === "string" &&
    row.action.trim().length >= 20 &&
    typeof row.surface === "string" &&
    row.surface.trim().length >= 3 &&
    typeof row.goal === "string" &&
    row.goal.trim().length >= 12 &&
    typeof row.rationale === "string" &&
    row.rationale.trim().length >= 20 &&
    typeof row.title === "string" &&
    row.title.trim().length >= 8
  );
}

/**
 * Coalesce new + legacy observation fields; returns a plain object safe to merge back.
 */
export function normalizeWorkflowObservationRow(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const o = { ...(raw as Record<string, unknown>) };

  const titleRaw =
    (typeof o.title === "string" ? o.title : typeof o.name === "string" ? o.name : "").trim();
  const statementRaw =
    (typeof o.statement === "string" ? o.statement : typeof o.summary === "string" ? o.summary : "").trim();

  if (titleRaw) {
    o.title = titleRaw;
    o.name = titleRaw;
  }
  if (statementRaw) {
    o.statement = statementRaw;
    o.summary = statementRaw;
  }

  if (typeof o.confidence === "number" && !Number.isNaN(o.confidence)) {
    const clamped = Math.min(1, Math.max(0, o.confidence));
    o.confidence = confidenceNumberToLevel(clamped);
  }

  return o;
}

export type ObservationValidationContext = {
  allowedHighlightIds?: ReadonlySet<string>;
  allowedChunkIds?: ReadonlySet<string>;
};

function validateObservationEvidenceIds(
  row: Record<string, unknown>,
  ctx: ObservationValidationContext
): { ok: true } | { ok: false; reason: string } {
  const hl = Array.isArray(row.highlightIds)
    ? row.highlightIds.filter((x): x is string => typeof x === "string").map(s => s.trim()).filter(Boolean)
    : [];
  const ch = Array.isArray(row.chunkIds)
    ? row.chunkIds.filter((x): x is string => typeof x === "string").map(s => s.trim()).filter(Boolean)
    : [];
  if (hl.length === 0 && ch.length === 0) {
    return { ok: false, reason: "Observation must link to at least one highlightId or chunkId." };
  }
  const { allowedHighlightIds, allowedChunkIds } = ctx;
  if (allowedHighlightIds && allowedHighlightIds.size > 0) {
    for (const id of hl) {
      if (!allowedHighlightIds.has(id)) {
        return { ok: false, reason: `highlightId not in evidence scope: ${id}` };
      }
    }
  }
  if (allowedChunkIds && allowedChunkIds.size > 0) {
    for (const id of ch) {
      if (!allowedChunkIds.has(id)) {
        return { ok: false, reason: `chunkId not in evidence scope: ${id}` };
      }
    }
  }
  return { ok: true };
}

/** Relaxed checks for pre-schema legacy observation rows. */
export function validateWorkflowObservationRowLegacy(
  row: Record<string, unknown>,
  ctx: ObservationValidationContext = {}
): { ok: true } | { ok: false; reason: string } {
  const title = String(row.title ?? row.name ?? "").trim();
  const statement = String(row.statement ?? row.summary ?? "").trim();
  if (title.length < 3 && statement.length < 10) {
    return { ok: false, reason: "Legacy observation missing name/title or summary." };
  }
  const text = `${title}\n${statement}`;
  if (SOLUTIONING_RE.test(text)) {
    return { ok: false, reason: "Observation contains solutioning language." };
  }
  if (statement.length >= 12 && QUOTE_SUMMARY_START.test(statement)) {
    return { ok: false, reason: "Observation reads like a quote summary." };
  }
  return validateObservationEvidenceIds(row, ctx);
}

export function validateWorkflowObservationRow(
  row: Record<string, unknown>,
  ctx: ObservationValidationContext = {}
): { ok: true } | { ok: false; reason: string } {
  const ev = validateObservationEvidenceIds(row, ctx);
  if (!ev.ok) return ev;

  if (!isNewObservationShape(row)) {
    return validateWorkflowObservationRowLegacy(row, ctx);
  }

  const parsed = workflowObservationOutputRowSchema.safeParse(row);
  if (!parsed.success) {
    const msg = parsed.error.issues.map(i => i.message).join("; ") || "Invalid observation shape";
    return { ok: false, reason: msg };
  }

  const title = String(row.title ?? "").trim();
  const statement = String(row.statement ?? "").trim();
  const why = String(row.whyItMatters ?? "").trim();

  if (SOLUTIONING_RE.test(title) || SOLUTIONING_RE.test(statement)) {
    return { ok: false, reason: "Observation contains solutioning language; describe the pattern, not the fix." };
  }
  if (QUOTE_SUMMARY_START.test(statement)) {
    return { ok: false, reason: "Observation reads like a quote summary; interpret the pattern instead." };
  }
  const whyJ = jaccard(tokenize(statement), tokenize(why));
  if (why.length > 0 && whyJ >= 0.72) {
    return { ok: false, reason: "whyItMatters is too similar to statement; add distinct implication." };
  }

  const confLevel =
    row.confidence === "low" || row.confidence === "medium" || row.confidence === "high"
      ? row.confidence
      : null;
  const ids = evidenceIdCount(row);
  if (confLevel === "high" && ids <= 1) {
    return { ok: false, reason: "confidence cannot be high with only one linked evidence id." };
  }
  if (row.evidenceStrength === "strong" && ids <= 1) {
    return { ok: false, reason: "evidenceStrength cannot be strong with only one linked evidence id." };
  }

  return { ok: true };
}

export type RecommendationValidationContext = {
  observationTextsById?: ReadonlyMap<string, string>;
};

export function validateWorkflowRecommendationRow(
  row: Record<string, unknown>,
  ctx: RecommendationValidationContext = {}
): { ok: true } | { ok: false; reason: string } {
  if (!isNewRecommendationShape(row)) {
    const title = String(row.title ?? row.name ?? "").trim();
    const desc =
      typeof row.description === "string"
        ? row.description.trim()
        : typeof row.rationale === "string"
          ? row.rationale.trim()
          : typeof row.summary === "string"
            ? row.summary.trim()
            : "";
    if (!title && !desc) {
      return { ok: false, reason: "Recommendation missing title and description." };
    }
    return { ok: true };
  }

  const parsed = workflowRecommendationQualityRowSchema.safeParse(row);
  if (!parsed.success) {
    const msg = parsed.error.issues.map(i => i.message).join("; ") || "Invalid recommendation shape";
    return { ok: false, reason: msg };
  }

  const action = String(row.action ?? "").trim();
  const surface = String(row.surface ?? "").trim();
  const goal = String(row.goal ?? "").trim();
  const title = String(row.title ?? "").trim();

  if (!ACTION_VERB_RE.test(action)) {
    return { ok: false, reason: "action must include a clear change verb (e.g. clarify, make, reduce, test)." };
  }
  if (VAGUE_SURFACES.has(surface.toLowerCase())) {
    return { ok: false, reason: "surface is too vague; name a workflow, screen, or control area." };
  }
  const g = goal.toLowerCase();
  const a = action.toLowerCase();
  if (g.length > 0 && a.length > 0 && g === a) {
    return { ok: false, reason: "goal must be an outcome, not a restatement of the action." };
  }

  const obsIds = Array.isArray(row.observationIds)
    ? row.observationIds.filter((x): x is string => typeof x === "string").map(s => s.trim()).filter(Boolean)
    : [];
  const combined = [title, action, String(row.rationale ?? ""), goal, surface].join(" ").toLowerCase();
  if (ctx.observationTextsById && obsIds.length > 0) {
    let maxJ = 0;
    for (const id of obsIds) {
      const t = ctx.observationTextsById.get(id);
      if (!t) continue;
      maxJ = Math.max(maxJ, jaccard(tokenize(combined), tokenize(t.toLowerCase())));
    }
    if (maxJ >= 0.62) {
      return {
        ok: false,
        reason:
          "Recommendation text is too close to the linked observation wording; add concrete action, surface, and goal."
      };
    }
  }

  return { ok: true };
}

/** Filter observations in-place on parsed workflow output. Returns number kept. */
export function sanitizeWorkflowObservationsPayload(
  parsed: Record<string, unknown>,
  ctx: ObservationValidationContext = {}
): number {
  const keys: ("observations" | "themes")[] = ["observations", "themes"];
  let kept = 0;
  for (const key of keys) {
    const arr = parsed[key];
    if (!Array.isArray(arr)) continue;
    const next: unknown[] = [];
    for (const item of arr) {
      const norm = normalizeWorkflowObservationRow(item);
      if (!norm) continue;
      const v = validateWorkflowObservationRow(norm, ctx);
      if (!v.ok) continue;
      if (isNewObservationShape(norm)) {
        const lev: "low" | "medium" | "high" =
          norm.confidence === "low" || norm.confidence === "medium" || norm.confidence === "high"
            ? norm.confidence
            : typeof norm.confidence === "number"
              ? confidenceNumberToLevel(norm.confidence)
              : "medium";
        (norm as { observationConfidenceLevel?: string }).observationConfidenceLevel = lev;
        norm.confidence = confidenceLevelToNumber(lev);
      }
      next.push(norm);
      kept += 1;
    }
    parsed[key] = next;
  }
  return kept;
}

/** Filter recommendations arrays in parsed output. Returns number kept. */
export function sanitizeWorkflowRecommendationsPayload(
  parsed: Record<string, unknown>,
  ctx: RecommendationValidationContext = {}
): number {
  const keys: ("recommendations" | "roadmapItems")[] = ["recommendations", "roadmapItems"];
  let kept = 0;
  for (const key of keys) {
    const arr = parsed[key];
    if (!Array.isArray(arr)) continue;
    const next: unknown[] = [];
    for (const item of arr) {
      if (!item || typeof item !== "object") continue;
      const row = { ...(item as Record<string, unknown>) };
      if (isNewRecommendationShape(row)) {
        if (!row.description || String(row.description).trim().length === 0) {
          row.description = composeRecommendationDescription({
            surface: String(row.surface),
            action: String(row.action),
            goal: String(row.goal),
            rationale: String(row.rationale)
          });
        }
        const v = validateWorkflowRecommendationRow(row, ctx);
        if (!v.ok) continue;
        next.push(row);
        kept += 1;
        continue;
      }
      const v = validateWorkflowRecommendationRow(row, ctx);
      if (!v.ok) continue;
      next.push(row);
      kept += 1;
    }
    parsed[key] = next;
  }
  return kept;
}
