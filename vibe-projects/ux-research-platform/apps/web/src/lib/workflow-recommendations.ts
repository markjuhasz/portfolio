/**
 * Normalize recommendation-shaped objects from workflow / LLM JSON (handles rationale vs description).
 */
import {
  composeRecommendationDescription,
  isNewRecommendationShape,
  validateWorkflowRecommendationRow
} from "@ai/workflow-output-quality";

export type WorkflowRecommendationRow = {
  /** Stable key for forms: index string */
  indexKey: string;
  title: string;
  description: string | null;
  status: string | null;
  priority: string | null;
  effort: string | null;
  /** Observation row CUIDs from model output (filtered to project scope at apply time). */
  observationIds?: string[];
  /** New workflow shape (optional; for display / validation). */
  action?: string | null;
  surface?: string | null;
  goal?: string | null;
  rationale?: string | null;
};

/** Keep only ids present in allowedScope (deduped, order preserved). */
export function filterRecommendationObservationIds(
  rowObservationIds: string[] | undefined,
  allowedScope: string[]
): string[] {
  const scope = new Set(allowedScope.filter(Boolean));
  if (!rowObservationIds?.length || scope.size === 0) return [];
  const out: string[] = [];
  for (const id of rowObservationIds) {
    if (typeof id !== "string") continue;
    const t = id.trim();
    if (!t || !scope.has(t)) continue;
    if (!out.includes(t)) out.push(t);
  }
  return out;
}

export function extractRecommendationsFromParsed(parsed: unknown): WorkflowRecommendationRow[] {
  if (!parsed || typeof parsed !== "object") return [];
  const p = parsed as Record<string, unknown>;
  const items = Array.isArray(p.recommendations)
    ? p.recommendations
    : Array.isArray(p.roadmapItems)
      ? p.roadmapItems
      : [];
  const out: WorkflowRecommendationRow[] = [];
  for (let i = 0; i < items.length; i++) {
    const raw = items[i];
    if (!raw || typeof raw !== "object") continue;
    const o = raw as Record<string, unknown>;
    const titleRaw =
      typeof o.title === "string"
        ? o.title.trim()
        : typeof o.name === "string"
          ? o.name.trim()
          : "";
    let descRaw = "";
    if (typeof o.description === "string" && o.description.trim()) {
      descRaw = o.description.trim();
    } else if (isNewRecommendationShape(o)) {
      descRaw = composeRecommendationDescription({
        surface: String(o.surface),
        action: String(o.action),
        goal: String(o.goal),
        rationale: String(o.rationale)
      });
    } else if (typeof o.rationale === "string" && o.rationale.trim()) {
      descRaw = o.rationale.trim();
    } else if (typeof o.summary === "string" && o.summary.trim()) {
      descRaw = o.summary.trim();
    }
    if (!titleRaw && !descRaw) continue;
    const status =
      typeof o.status === "string" && o.status.trim() ? o.status.trim().slice(0, 50) : null;
    const priority =
      typeof o.priority === "string" && o.priority.trim() ? o.priority.trim().slice(0, 50) : null;
    const effort =
      typeof o.effort === "string" && o.effort.trim() ? o.effort.trim().slice(0, 50) : null;
    const rawObsIds = Array.isArray(o.observationIds)
      ? o.observationIds
      : Array.isArray(o.sourceObservationIds)
        ? o.sourceObservationIds
        : [];
    const observationIds = [
      ...new Set(
        rawObsIds
          .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
          .map(x => x.trim())
      )
    ];
    out.push({
      indexKey: String(i),
      title: titleRaw || "Recommendation",
      description: descRaw || null,
      status,
      priority,
      effort,
      ...(isNewRecommendationShape(o)
        ? {
            action: typeof o.action === "string" ? o.action.trim() : null,
            surface: typeof o.surface === "string" ? o.surface.trim() : null,
            goal: typeof o.goal === "string" ? o.goal.trim() : null,
            rationale: typeof o.rationale === "string" ? o.rationale.trim() : null
          }
        : {}),
      ...(observationIds.length > 0 ? { observationIds } : {})
    });
  }
  return out;
}
