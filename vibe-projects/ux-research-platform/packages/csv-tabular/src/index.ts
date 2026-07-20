export type SurveyResponseRow = Record<string, string>;

export type ParseCsvSuccess = {
  ok: true;
  headers: string[];
  rows: SurveyResponseRow[];
  delimiter: string;
  strippedBom: boolean;
};

export type ParseCsvFailure = {
  ok: false;
  error: string;
  code:
    | "empty"
    | "unclosed_quote"
    | "no_header_row"
    | "inconsistent_columns";
};

export type ParseCsvResult = ParseCsvSuccess | ParseCsvFailure;

const CANDIDATE_DELIMS = [",", ";", "\t"] as const;

/** Remove UTF-8 BOM and normalize newlines. */
export function normalizeCsvText(raw: string): { text: string; strippedBom: boolean } {
  let text = raw.replace(/^\uFEFF/, "");
  const strippedBom = text.length !== raw.length;
  text = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  return { text, strippedBom };
}

function splitRowLine(line: string, delimiter: string): string[] {
  const row: string[] = [];
  let cell = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    const next = line[i + 1];
    if (ch === '"') {
      if (inQuotes && next === '"') {
        cell += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (ch === delimiter && !inQuotes) {
      row.push(cell.trim());
      cell = "";
      continue;
    }
    cell += ch;
  }
  row.push(cell.trim());
  return row;
}

function parseRowsRaw(text: string, delimiter: string): { rows: string[][]; error: ParseCsvFailure | null } {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    const next = text[i + 1];
    if (ch === '"') {
      if (inQuotes && next === '"') {
        cell += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (ch === delimiter && !inQuotes) {
      row.push(cell.trim());
      cell = "";
      continue;
    }
    if (ch === "\n" && !inQuotes) {
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = "";
      continue;
    }
    cell += ch;
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim());
    rows.push(row);
  }

  if (inQuotes) {
    return {
      rows: [],
      error: {
        ok: false,
        error: "CSV has an unclosed quoted field. Check for stray quotation marks or multiline cells.",
        code: "unclosed_quote"
      }
    };
  }

  return { rows, error: null };
}

function nonEmptyRows(rows: string[][]): string[][] {
  return rows.filter(r => r.some(c => c.length > 0));
}

function scoreDelimiter(sampleLines: string[], delimiter: string): { score: number; cols: number } | null {
  if (sampleLines.length === 0) return null;
  const counts = sampleLines.map(line => splitRowLine(line, delimiter).length);
  const first = counts[0]!;
  if (first < 2) return null;
  const allMatch = counts.every(c => c === first);
  if (!allMatch) return { score: first - 0.5, cols: first };
  return { score: first, cols: first };
}

export function detectDelimiter(text: string): string {
  const lines = text.split("\n").filter(l => l.trim().length > 0).slice(0, 12);
  if (lines.length === 0) return ",";
  let best = ",";
  let bestScore = 0;
  for (const d of CANDIDATE_DELIMS) {
    const s = scoreDelimiter(lines, d);
    if (s && s.score > bestScore) {
      bestScore = s.score;
      best = d;
    }
  }
  return best;
}

/**
 * Parse CSV/TSV with UTF-8 BOM strip, delimiter autodetect (comma, semicolon, tab), and structured errors.
 */
export function parseSurveyCsv(raw: string, options?: { delimiter?: string }): ParseCsvResult {
  const { text, strippedBom } = normalizeCsvText(raw);
  if (!text.trim()) {
    return { ok: false, error: "File is empty.", code: "empty" };
  }

  const delimiter = options?.delimiter ?? detectDelimiter(text);
  const { rows: rawRows, error } = parseRowsRaw(text, delimiter);
  if (error) return error;

  const nonEmpty = nonEmptyRows(rawRows);
  if (nonEmpty.length === 0) {
    return { ok: false, error: "No data rows found after parsing.", code: "empty" };
  }

  const rawHeaders = nonEmpty[0] ?? [];
  const headers = rawHeaders.map((h, idx) => h || `column_${idx + 1}`);
  const body = nonEmpty.slice(1);

  if (body.length === 0) {
    return {
      ok: false,
      error: "CSV has a header row only; no data rows to import.",
      code: "no_header_row"
    };
  }

  const colCount = headers.length;
  for (let r = 0; r < body.length; r++) {
    const row = body[r]!;
    if (row.length > colCount) {
      return {
        ok: false,
        error: `Too many fields in row ${r + 2}: got ${row.length}, header has ${colCount}. Check quoting or delimiter.`,
        code: "inconsistent_columns"
      };
    }
  }

  const rows: SurveyResponseRow[] = body.map(cols => {
    const out: SurveyResponseRow = {};
    for (let i = 0; i < headers.length; i++) {
      out[headers[i]!] = cols[i] ?? "";
    }
    return out;
  });

  return { ok: true, headers, rows, delimiter, strippedBom };
}

/** Legacy-compatible: comma-only parse (throws nothing; returns empty on fatal issues). */
export function parseCsvRowsLegacy(csv: string): { headers: string[]; rows: SurveyResponseRow[] } {
  const r = parseSurveyCsv(csv, { delimiter: "," });
  if (!r.ok) return { headers: [], rows: [] };
  return { headers: r.headers, rows: r.rows };
}

/** Build row objects from persisted `SurveyInstance.responses` or re-parse `csvData`. */
export function rowsFromSurveyStored(s: {
  responses: unknown;
  csvData: string | null;
}): SurveyResponseRow[] {
  if (Array.isArray(s.responses) && s.responses.length > 0) {
    const out: SurveyResponseRow[] = [];
    for (const r of s.responses) {
      if (!r || typeof r !== "object" || Array.isArray(r)) continue;
      const row: SurveyResponseRow = {};
      for (const [k, v] of Object.entries(r as Record<string, unknown>)) {
        row[k] = typeof v === "string" ? v : String(v ?? "");
      }
      out.push(row);
    }
    return out;
  }
  if (s.csvData && typeof s.csvData === "string" && s.csvData.trim()) {
    const p = parseSurveyCsv(s.csvData);
    if (p.ok) return p.rows;
  }
  return [];
}
