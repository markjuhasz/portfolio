export type { ParseCsvResult, SurveyResponseRow } from "@ux-platform/csv-tabular";
export {
  detectDelimiter,
  normalizeCsvText,
  parseCsvRowsLegacy,
  parseSurveyCsv
} from "@ux-platform/csv-tabular";

import { parseSurveyCsv } from "@ux-platform/csv-tabular";

/** @deprecated Prefer parseSurveyCsv for errors; this returns empty rows on failure. */
export function parseCsvRows(csv: string): {
  headers: string[];
  rows: import("@ux-platform/csv-tabular").SurveyResponseRow[];
} {
  const r = parseSurveyCsv(csv);
  if (!r.ok) return { headers: [], rows: [] };
  return { headers: r.headers, rows: r.rows };
}

export function surveyStatsFromResponses(responses: unknown): {
  rowCount: number;
  columnCount: number;
} {
  if (!Array.isArray(responses) || responses.length === 0) {
    return { rowCount: 0, columnCount: 0 };
  }
  const first = responses[0];
  if (!first || typeof first !== "object" || Array.isArray(first)) {
    return { rowCount: responses.length, columnCount: 0 };
  }
  return {
    rowCount: responses.length,
    columnCount: Object.keys(first as Record<string, unknown>).length
  };
}
