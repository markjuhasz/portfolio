export type CandidateInsight = {
  id?: string;
  title?: string;
  statement?: string;
};

/** @deprecated use CandidateObservation */
export type CandidateTheme = {
  id?: string;
  name?: string;
  summary?: string;
};

export type CandidateObservation = {
  id?: string;
  name?: string;
  summary?: string;
  title?: string;
  statement?: string;
  kind?: string;
  whyItMatters?: string;
  evidenceStrength?: string;
  observationConfidenceLevel?: string;
  /** 0–1 */
  confidence?: number;
  /** Interview highlight row ids (evidence); used with evidenceSuggestions */
  highlightIds?: string[];
  /** Analysis chunk ids (coded evidence); merged with chunks resolved from highlights */
  chunkIds?: string[];
  /** Taxonomy Theme ids (project catalog) */
  themeIds?: string[];
  /** Human-readable codebook labels → matched or created as Theme on save */
  themeNames?: string[];
  /** Qualitative code labels (same as themeNames for taxonomy) */
  codes?: string[];
  codeLabels?: string[];
};

export type CuratedHighlightItem = {
  id?: string;
  title?: string;
  rationale?: string;
  highlightIds?: string[];
};

export type CandidateRoadmapItem = {
  id?: string;
  title?: string;
  description?: string;
  status?: string;
};

function tryParseJson(text: string): any | null {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** Parse model output text (fences, slice between braces). */
function parseFromRawOutput(rawOutput: string | null | undefined): any | null {
  const raw = (rawOutput ?? "").trim();
  if (!raw) return null;

  const direct = tryParseJson(raw);
  if (direct) return direct;

  const fencedMatch =
    raw.match(/```json\s*([\s\S]*?)```/i) ?? raw.match(/```\s*([\s\S]*?)```/i);
  if (fencedMatch?.[1]) {
    const fencedParsed = tryParseJson(fencedMatch[1].trim());
    if (fencedParsed) return fencedParsed;
  }

  const firstBrace = raw.indexOf("{");
  const lastBrace = raw.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    const objectSlice = raw.slice(firstBrace, lastBrace + 1).trim();
    const objectParsed = tryParseJson(objectSlice);
    if (objectParsed) return objectParsed;
  }

  return null;
}

function isEmptyPayloadSlice(v: unknown): boolean {
  if (v === undefined || v === null) return true;
  if (Array.isArray(v)) return v.length === 0;
  return false;
}

/**
 * When outputData only has metadata (e.g. openVikingTrace) but rawOutput holds the JSON
 * payload, merge so apply-* routes and UI see observations/highlights/etc.
 */
function mergeSynthesisPayload(
  primary: Record<string, unknown>,
  fromRaw: Record<string, unknown>
): Record<string, unknown> {
  const merged = { ...primary };
  const keys = [
    "observations",
    "themes",
    "insights",
    "highlights",
    "roadmapItems",
    "evidenceSuggestions",
    "normalizedSources",
    "researchPlan",
    "personas",
    "journey",
    "usabilityPlan",
    "recommendations"
  ] as const;
  for (const key of keys) {
    if (isEmptyPayloadSlice(merged[key]) && fromRaw[key] !== undefined) {
      merged[key] = fromRaw[key] as unknown;
    }
  }
  return merged;
}

export function parseSynthesisOutput(
  outputData: unknown,
  rawOutput: string | null | undefined
): any | null {
  const fromRaw = parseFromRawOutput(rawOutput);

  if (outputData && typeof outputData === "object" && !Array.isArray(outputData)) {
    const o = outputData as Record<string, unknown>;
    if (fromRaw && typeof fromRaw === "object" && !Array.isArray(fromRaw)) {
      return mergeSynthesisPayload(o, fromRaw as Record<string, unknown>);
    }
    return outputData;
  }

  if (fromRaw) return fromRaw;
  return null;
}

export function getCandidateInsights(
  outputType: string | null | undefined,
  outputData: unknown,
  rawOutput: string | null | undefined
): CandidateInsight[] {
  if (outputType !== "insights") return [];

  const parsed = parseSynthesisOutput(outputData, rawOutput);
  if (!parsed || !Array.isArray(parsed.insights)) return [];

  return parsed.insights.filter(
    (item: unknown): item is CandidateInsight =>
      !!item && typeof item === "object"
  );
}

export function getCandidateObservations(
  outputType: string | null | undefined,
  outputData: unknown,
  rawOutput: string | null | undefined
): CandidateObservation[] {
  if (outputType !== "observations" && outputType !== "themes") return [];

  const parsed = parseSynthesisOutput(outputData, rawOutput);
  if (!parsed) return [];
  const list = Array.isArray(parsed.observations)
    ? parsed.observations
    : Array.isArray(parsed.themes)
      ? parsed.themes
      : [];
  return list.filter(
    (item: unknown): item is CandidateObservation =>
      !!item && typeof item === "object"
  );
}

/** @deprecated use getCandidateObservations */
export function getCandidateThemes(
  outputType: string | null | undefined,
  outputData: unknown,
  rawOutput: string | null | undefined
): CandidateTheme[] {
  return getCandidateObservations(outputType, outputData, rawOutput);
}

/** Draft research recommendations (synthesis task was recommendation-oriented). */
export function getCandidateRecommendations(
  outputType: string | null | undefined,
  outputData: unknown,
  rawOutput: string | null | undefined,
  task?: string | null
): CandidateRoadmapItem[] {
  const t = task ?? "";
  const legacyRoadmapTask =
    t === "create-roadmap-recommendations" || t === "create-recommendations";
  if (outputType === "roadmap" && t === "create-roadmap-items") return [];
  if (outputType !== "recommendations" && !(outputType === "roadmap" && legacyRoadmapTask)) {
    return [];
  }

  const parsed = parseSynthesisOutput(outputData, rawOutput);
  if (!parsed) return [];
  const list = Array.isArray(parsed.recommendations)
    ? parsed.recommendations
    : Array.isArray(parsed.roadmapItems)
      ? parsed.roadmapItems
      : [];

  return list.filter(
    (item: unknown): item is CandidateRoadmapItem =>
      !!item && typeof item === "object"
  );
}

/** Strategic roadmap items from `create-roadmap-items` only. */
export function getCandidateRoadmapItems(
  outputType: string | null | undefined,
  outputData: unknown,
  rawOutput: string | null | undefined,
  task?: string | null
): CandidateRoadmapItem[] {
  if (outputType !== "roadmap") return [];
  const t = task ?? "";
  if (t === "create-roadmap-recommendations" || t === "create-recommendations") {
    return [];
  }

  const parsed = parseSynthesisOutput(outputData, rawOutput);
  if (!parsed || !Array.isArray(parsed.roadmapItems)) return [];

  return parsed.roadmapItems.filter(
    (item: unknown): item is CandidateRoadmapItem =>
      !!item && typeof item === "object"
  );
}

export type EvidenceSuggestion = {
  itemId: string;
  highlightIds: string[];
  chunkIds?: string[];
};

function stringIds(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((x): x is string => typeof x === "string")
    .map(x => x.trim())
    .filter(Boolean);
}

export type NormalizedEvidenceSource = {
  sourceId: string;
  provider: string;
  uri: string;
  contextId?: string;
  title?: string;
  snippet?: string;
  score?: number;
};

/**
 * Returns raw evidence suggestions from job output (itemId -> highlightIds).
 */
export function getEvidenceSuggestions(
  outputData: unknown,
  rawOutput: string | null | undefined
): EvidenceSuggestion[] {
  const parsed = parseSynthesisOutput(outputData, rawOutput);
  if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.evidenceSuggestions)) {
    return [];
  }
  const out: EvidenceSuggestion[] = [];
  for (const x of parsed.evidenceSuggestions) {
    if (!x || typeof x !== "object") continue;
    const row = x as Record<string, unknown>;
    const itemId = typeof row.itemId === "string" ? row.itemId.trim() : "";
    if (!itemId) continue;
    const highlightIds = stringIds(row.highlightIds);
    const chunkIds = stringIds(row.chunkIds);
    if (highlightIds.length === 0 && chunkIds.length === 0) continue;
    out.push({
      itemId,
      highlightIds,
      ...(chunkIds.length > 0 ? { chunkIds } : {})
    });
  }
  return out;
}

export function getNormalizedEvidenceSources(
  outputData: unknown,
  rawOutput: string | null | undefined
): NormalizedEvidenceSource[] {
  const parsed = parseSynthesisOutput(outputData, rawOutput);
  if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.normalizedSources)) {
    return [];
  }
  return parsed.normalizedSources.filter(
    (x: unknown): x is NormalizedEvidenceSource =>
      !!x &&
      typeof x === "object" &&
      typeof (x as NormalizedEvidenceSource).sourceId === "string" &&
      typeof (x as NormalizedEvidenceSource).uri === "string"
  );
}

/**
 * Returns evidence ids (highlights + analysis chunks) keyed by draft observation id for UI and apply routes.
 */
export function getEvidenceSuggestionsByItemId(
  outputData: unknown,
  rawOutput: string | null | undefined
): Map<string, string[]> {
  const parsed = parseSynthesisOutput(outputData, rawOutput);
  const map = new Map<string, string[]>();

  function mergeKey(key: string, ids: string[]) {
    const k = key.trim();
    if (!k || ids.length === 0) return;
    const cur = map.get(k) ?? [];
    map.set(k, [...new Set([...cur, ...ids])]);
  }

  if (parsed && typeof parsed === "object" && Array.isArray(parsed.evidenceSuggestions)) {
    for (const x of parsed.evidenceSuggestions) {
      if (!x || typeof x !== "object") continue;
      const row = x as Record<string, unknown>;
      const itemId = typeof row.itemId === "string" ? row.itemId.trim() : "";
      if (!itemId) continue;
      const highlightIds = stringIds(row.highlightIds);
      const chunkIds = stringIds(row.chunkIds);
      if (highlightIds.length === 0 && chunkIds.length === 0) continue;
      mergeKey(itemId, [...highlightIds, ...chunkIds]);
    }
  }

  if (parsed && typeof parsed === "object") {
    const obsList = Array.isArray(parsed.observations)
      ? parsed.observations
      : Array.isArray(parsed.themes)
        ? parsed.themes
        : [];
    for (let i = 0; i < obsList.length; i++) {
      const item = obsList[i];
      if (!item || typeof item !== "object") continue;
      const o = item as Record<string, unknown>;
      const key =
        typeof o.id === "string" && o.id.trim() ? o.id.trim() : String(i);
      const inline = [...stringIds(o.highlightIds), ...stringIds(o.chunkIds)];
      mergeKey(key, inline);
    }
  }

  return map;
}

export type UxResearchReport = {
  researchPlan?: Record<string, unknown>;
  personas?: unknown[];
  journey?: unknown[];
  usabilityPlan?: { objectives?: unknown[]; tasks?: unknown[] };
  recommendations?: unknown[];
  evidenceSuggestions?: EvidenceSuggestion[];
};

/**
 * Parsed UX research report output when outputType is ux-research-report.
 */
export function getUxResearchReport(
  outputType: string | null | undefined,
  outputData: unknown,
  rawOutput: string | null | undefined
): UxResearchReport | null {
  if (outputType !== "ux-research-report") return null;
  const parsed = parseSynthesisOutput(outputData, rawOutput);
  if (!parsed || typeof parsed !== "object") return null;
  return parsed as UxResearchReport;
}

/** Stable draft id for UX report items; must match worker `assignStableIds` fallbacks. */
export function uxReportItemDraftKey(
  id: unknown,
  index: number,
  fallbackPrefix: string
): string {
  if (typeof id === "string" && id.trim()) return id.trim();
  return `${fallbackPrefix}_${index}`;
}
