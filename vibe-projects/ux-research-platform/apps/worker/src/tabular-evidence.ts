import { rowsFromSurveyStored } from "@ux-platform/csv-tabular";

export type TabularRowRef = { instanceId: string; rowIndex: number };

export const DEFAULT_TABULAR_MAX_ROWS = 800;
export const DEFAULT_TABULAR_MAX_CHARS = 220_000;

export const rowsFromSurveyInstance = rowsFromSurveyStored;

function orderedKeys(
  row: Record<string, string>,
  includeColumnKeys: string[] | null | undefined
): string[] {
  if (includeColumnKeys && includeColumnKeys.length > 0) {
    const set = new Set(Object.keys(row));
    const ordered: string[] = [];
    for (const k of includeColumnKeys) {
      if (set.has(k)) ordered.push(k);
    }
    for (const k of Object.keys(row).sort()) {
      if (!ordered.includes(k)) ordered.push(k);
    }
    return ordered;
  }
  return Object.keys(row).sort();
}

function formatRowBlock(
  keys: string[],
  row: Record<string, string>,
  maxCellChars: number
): string {
  const lines: string[] = [];
  for (const k of keys) {
    let v = row[k] ?? "";
    if (v.length > maxCellChars) v = `${v.slice(0, maxCellChars)}…`;
    lines.push(`${k}: ${v}`);
  }
  return lines.join("\n");
}

export type SerializeSurveyTabularOpts = {
  maxRows: number;
  maxTotalChars: number;
  /** Default column order when an instance has no per-instance order. */
  includeColumnKeys?: string[] | null;
  maxCellChars?: number;
};

export type SerializeSurveyTabularResult = {
  text: string;
  tabularRowRefs: TabularRowRef[];
  truncatedByRows: boolean;
  truncatedByChars: boolean;
  rowsIncluded: number;
  rowsTotal: number;
};

/**
 * Build LLM-oriented evidence text with stable [survey_row:instanceId:rowIndex] anchors.
 */
export function serializeSurveyInstancesToEvidence(
  instances: {
    id: string;
    name: string;
    sourceFileName: string | null;
    template?: { name: string } | null;
    /** Per-instance column order (from SurveyInstance.columnMapping). */
    columnOrder?: string[] | null;
  }[],
  rowsById: Map<string, Record<string, string>[]>,
  opts: SerializeSurveyTabularOpts
): SerializeSurveyTabularResult {
  const maxCellChars = opts.maxCellChars ?? 4000;
  let text =
    "=== Tabular / survey evidence (rows are citeable via [survey_row:instanceId:rowIndex]) ===\n";
  const tabularRowRefs: TabularRowRef[] = [];
  let rowsTotal = 0;
  let rowsIncluded = 0;
  let truncatedByRows = false;
  let truncatedByChars = false;

  for (const inst of instances) {
    const rows = rowsById.get(inst.id) ?? [];
    rowsTotal += rows.length;
  }

  outer: for (const inst of instances) {
    const rows = rowsById.get(inst.id) ?? [];
    const header = `\n## ${inst.name} [instance:${inst.id}]\n`;
    if (inst.template?.name) {
      /* skip extra line if template name duplicates */
    }
    let block = header;
    if (inst.template?.name) {
      block += `Template: ${inst.template.name}\n`;
    }
    if (inst.sourceFileName) {
      block += `Source file: ${inst.sourceFileName}\n`;
    }
    block += `Row count: ${rows.length}\n`;

    if (text.length + block.length > opts.maxTotalChars) {
      truncatedByChars = true;
      break;
    }
    text += block;

    const cap = Math.min(rows.length, opts.maxRows - rowsIncluded);
    if (rows.length > cap && cap >= 0) {
      truncatedByRows = true;
    }

    for (let i = 0; i < rows.length; i++) {
      if (rowsIncluded >= opts.maxRows) {
        truncatedByRows = true;
        break outer;
      }
      const row = rows[i]!;
      const colOrder = inst.columnOrder?.length
        ? inst.columnOrder
        : opts.includeColumnKeys;
      const keys = orderedKeys(row, colOrder);
      const rowBody = formatRowBlock(keys, row, maxCellChars);
      const rowBlock = `\n[survey_row:${inst.id}:${i}]\n${rowBody}\n`;
      if (text.length + rowBlock.length > opts.maxTotalChars) {
        truncatedByChars = true;
        break outer;
      }
      text += rowBlock;
      tabularRowRefs.push({ instanceId: inst.id, rowIndex: i });
      rowsIncluded++;
    }
  }

  if (truncatedByRows || truncatedByChars) {
    text += `\n---\n[Notice] Evidence truncated: `;
    const parts: string[] = [];
    if (truncatedByRows) {
      parts.push(`row cap ${opts.maxRows} (${rowsIncluded} rows included of ${rowsTotal} total across instances)`);
    }
    if (truncatedByChars) {
      parts.push(`character budget ~${opts.maxTotalChars}`);
    }
    text += `${parts.join("; ")}. Export or narrow filters to work with the full table.\n`;
  }

  return {
    text: text.trim(),
    tabularRowRefs,
    truncatedByRows,
    truncatedByChars,
    rowsIncluded,
    rowsTotal
  };
}

const SURVEY_ROW_LINE = /^\[survey_row:([^:]+):(\d+)\]\s*$/;

/** Keep non-row lines; filter row blocks by instance id and/or row index range. */
export function filterTextByTabularScope(
  text: string,
  opts: {
    surveyInstanceIds?: string[];
    tabularRowIndexMin?: number;
    tabularRowIndexMax?: number;
  }
): string {
  const hasInst = opts.surveyInstanceIds && opts.surveyInstanceIds.length > 0;
  const hasRange =
    opts.tabularRowIndexMin != null || opts.tabularRowIndexMax != null;
  if (!hasInst && !hasRange) return text;

  const instSet = hasInst ? new Set(opts.surveyInstanceIds) : null;
  const min = opts.tabularRowIndexMin ?? -Infinity;
  const max = opts.tabularRowIndexMax ?? Infinity;

  const lines = text.split("\n");
  const out: string[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    const m = line.match(SURVEY_ROW_LINE);
    if (m) {
      const instId = m[1]!;
      const rowIdx = parseInt(m[2]!, 10);
      let keep = true;
      if (instSet && !instSet.has(instId)) keep = false;
      if (rowIdx < min || rowIdx > max) keep = false;
      const start = i;
      i++;
      while (i < lines.length && !lines[i]!.match(SURVEY_ROW_LINE)) {
        i++;
      }
      if (keep) {
        for (let j = start; j < i; j++) out.push(lines[j]!);
      }
    } else {
      out.push(line);
      i++;
    }
  }
  return out.join("\n");
}

export function tabularRefsStillInText(
  refs: TabularRowRef[] | undefined,
  text: string,
  stripBecauseCharCap: boolean
): TabularRowRef[] | undefined {
  if (!refs?.length || stripBecauseCharCap) return undefined;
  const kept = refs.filter(r =>
    text.includes(`[survey_row:${r.instanceId}:${r.rowIndex}]`)
  );
  return kept.length > 0 ? kept : undefined;
}
