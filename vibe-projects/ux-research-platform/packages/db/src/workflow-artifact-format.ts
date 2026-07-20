/**
 * Workflow / synthesis artifact blobs are often stored as `RAW:` + JSON (see worker indexing).
 * Embedding splits long blobs into overlapping windows — merge before parse/format.
 *
 * Must stay aligned with `apps/worker/src/artifact-retrieval-index.ts` window constants.
 */
export const ARTIFACT_EMBED_CHUNK_CHARS = 1500;
export const ARTIFACT_EMBED_CHUNK_STEP = 1200;

/**
 * Reassemble sequential embedding windows (suffix/prefix overlap).
 */
export function mergeOverlappingEmbedWindows(parts: string[]): string {
  if (parts.length === 0) return "";
  if (parts.length === 1) return parts[0] ?? "";
  let out = parts[0]!;
  for (let i = 1; i < parts.length; i++) {
    const next = parts[i]!;
    const maxLen = Math.min(out.length, next.length);
    let best = 0;
    for (let len = maxLen; len >= 1; len--) {
      if (out.slice(-len) === next.slice(0, len)) {
        best = len;
        break;
      }
    }
    out += next.slice(best);
  }
  return out;
}

function stripLeadingRaw(s: string): string {
  return s.replace(/^\s*RAW\s*:\s*/i, "").trim();
}

/** Split worker `RAW:` / `PARSED:` sections (flexible whitespace). */
export function extractRawParsedSections(blob: string): {
  raw?: string;
  parsed?: string;
} {
  const t = blob.trim();
  const split = t.split(/\n\s*PARSED\s*:\s*\n?/i);
  if (split.length >= 2) {
    const rawPart = stripLeadingRaw(split[0] ?? "");
    const parsedPart = split.slice(1).join("\n").trim();
    return {
      raw: rawPart || undefined,
      parsed: parsedPart || undefined
    };
  }
  if (/^\s*RAW\s*:/i.test(t)) {
    return { raw: stripLeadingRaw(t) };
  }
  if (/^\s*PARSED\s*:/i.test(t)) {
    return { parsed: t.replace(/^\s*PARSED\s*:\s*/i, "").trim() };
  }
  return {};
}

function tryParseJson(text: string): unknown | null {
  const t = text.trim();
  if (!t.startsWith("{") && !t.startsWith("[")) return null;
  try {
    return JSON.parse(t) as unknown;
  } catch {
    return null;
  }
}

/**
 * Pull transcript-style text from workflow JSON (`chunks[].text`).
 * Omits model metadata — human-readable dialogue / segments only.
 */
function formatChunksTranscript(obj: Record<string, unknown>): string | null {
  const chunks = obj.chunks;
  if (!Array.isArray(chunks) || chunks.length === 0) return null;
  const texts: string[] = [];
  for (const ch of chunks) {
    if (!ch || typeof ch !== "object") continue;
    const c = ch as Record<string, unknown>;
    const text =
      typeof c.text === "string"
        ? c.text
        : typeof c.content === "string"
          ? c.content
          : null;
    if (!text?.trim()) continue;
    texts.push(text.trim());
  }
  if (texts.length === 0) return null;
  return texts.join("\n\n");
}

/**
 * Human sources: only transcript-style strings from `chunks[].text` / `.content`,
 * or shallow arrays of `{ text }`. Never dump full JSON (that was the main UI noise).
 */
function extractTranscriptOnlyFromJson(val: unknown, depth = 0): string | null {
  if (depth > 6) return null;
  if (val === null || val === undefined) return null;
  if (typeof val === "string") return val.trim() || null;
  if (Array.isArray(val)) {
    const texts: string[] = [];
    for (const item of val) {
      if (typeof item === "string" && item.trim()) texts.push(item.trim());
      else if (item && typeof item === "object") {
        const r = item as Record<string, unknown>;
        const line =
          typeof r.text === "string"
            ? r.text
            : typeof r.content === "string"
              ? r.content
              : null;
        if (line?.trim()) texts.push(line.trim());
      }
    }
    return texts.length ? texts.join("\n\n") : null;
  }
  if (typeof val === "object") {
    const flat = formatChunksTranscript(val as Record<string, unknown>);
    if (flat) return flat;
    for (const v of Object.values(val as Record<string, unknown>)) {
      const inner = extractTranscriptOnlyFromJson(v, depth + 1);
      if (inner) return inner;
    }
  }
  return null;
}

/** When JSON has no extractable transcript lines, show nothing — not a JSON blob. */
function humanSourceBodyFromParsedJson(val: unknown): string {
  const t = extractTranscriptOnlyFromJson(val);
  return t ?? "";
}

/**
 * When `JSON.parse` fails (split embeddings, trailing garbage) or objects omit `chunks`,
 * scan for `"text": "…"` string values — same transcript lines, no full JSON dump.
 */
export function extractJsonTextFieldValuesLoose(blob: string): string | null {
  const needle = '"text"';
  const out: string[] = [];
  let pos = 0;
  while (pos < blob.length) {
    const i = blob.indexOf(needle, pos);
    if (i < 0) break;
    let j = i + needle.length;
    while (j < blob.length && /\s/.test(blob[j]!)) j++;
    if (blob[j] !== ":") {
      pos = i + 1;
      continue;
    }
    j++;
    while (j < blob.length && /\s/.test(blob[j]!)) j++;
    if (blob[j] !== '"') {
      pos = i + 1;
      continue;
    }
    j++;
    let buf = "";
    while (j < blob.length) {
      const ch = blob[j]!;
      if (ch === "\\") {
        const nx = blob[j + 1];
        if (nx === "n") {
          buf += "\n";
          j += 2;
          continue;
        }
        if (nx === "r") {
          buf += "\r";
          j += 2;
          continue;
        }
        if (nx === "t") {
          buf += "\t";
          j += 2;
          continue;
        }
        if (nx === '"' || nx === "\\") {
          buf += nx;
          j += 2;
          continue;
        }
        if (nx === "u" && blob.length >= j + 6) {
          const hex = blob.slice(j + 2, j + 6);
          const cp = Number.parseInt(hex, 16);
          if (Number.isFinite(cp)) buf += String.fromCharCode(cp);
          j += 6;
          continue;
        }
        if (nx !== undefined) {
          buf += nx;
          j += 2;
          continue;
        }
      }
      if (ch === '"') {
        if (buf.length > 0) out.push(buf);
        break;
      }
      buf += ch;
      j++;
    }
    pos = j + 1;
  }
  return out.length ? out.join("\n\n") : null;
}

function unescapeJsonStringLoose(s: string): string {
  return s.replace(/\\(.)/g, (_: string, c: string) => {
    if (c === "n") return "\n";
    if (c === "r") return "\r";
    if (c === "t") return "\t";
    if (c === '"' || c === "\\") return c;
    return "\\" + c;
  });
}

/** Pull `"label": "…"` entries (e.g. under `codes`) without full JSON.parse. */
export function extractCodeLabelsLoose(blob: string): string[] {
  const out: string[] = [];
  const re = /"label"\s*:\s*"((?:[^"\\]|\\.)*)"/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(blob)) !== null) {
    const raw = m[1] ?? "";
    if (raw.length > 0) out.push(unescapeJsonStringLoose(raw));
  }
  return out;
}

/**
 * Parse a single chunk-shaped JSON object or fragment (`"text": "…", "codes": […]`).
 */
function tryParseChunkObjectBlob(t: string): {
  transcript: string;
  codeLabels: string[];
} | null {
  let s = t.trim();
  if (!s.startsWith("{")) {
    s = `{${s}}`;
  }
  try {
    const o = JSON.parse(s) as Record<string, unknown>;
    const tx = typeof o.text === "string" ? o.text.trim() : "";
    const codes = Array.isArray(o.codes) ? o.codes : [];
    const labels = codes
      .filter((x): x is Record<string, unknown> => !!x && typeof x === "object")
      .map(c => (typeof c.label === "string" ? c.label.trim() : ""))
      .filter(Boolean);
    if (tx.length > 0) return { transcript: tx, codeLabels: labels };
  } catch {
    /* ignore */
  }
  return null;
}

/**
 * Transcript + code labels for chat UI (snippet + source drawer). Handles fragments and loose JSON.
 */
export function extractTranscriptAndCodeLabelsFromArtifactBlob(blob: string): {
  transcript: string;
  codeLabels: string[];
} {
  const t = blob.trim();
  if (!t) return { transcript: "", codeLabels: [] };

  const parsed = tryParseChunkObjectBlob(t);
  if (parsed) return parsed;

  const looseTx = extractJsonTextFieldValuesLoose(t);
  const looseLabels = extractCodeLabelsLoose(t);
  if (looseTx?.trim()) {
    const uniq = [...new Set(looseLabels)];
    return { transcript: looseTx.trim(), codeLabels: uniq };
  }

  const fallbackTx = formatWorkflowArtifactBlobForUi(t).trim();
  if (fallbackTx) {
    return { transcript: fallbackTx, codeLabels: [...new Set(looseLabels)] };
  }

  return { transcript: "", codeLabels: [...new Set(looseLabels)] };
}

/**
 * Human-facing chat source body: transcript lines only — never full JSON dumps.
 */
export function formatWorkflowArtifactBlobForUi(blob: string): string {
  const t = blob.trim();
  if (!t) return "";

  const sections = extractRawParsedSections(t);
  const candidates = [sections.parsed, sections.raw, t].filter(
    (x): x is string => typeof x === "string" && x.trim().length > 0
  );

  for (const c of candidates) {
    const parsed = tryParseJson(c.trim());
    if (parsed !== null && typeof parsed === "object") {
      const body = humanSourceBodyFromParsedJson(parsed);
      if (body.trim()) return body.trim();
    }
  }

  const stripped = stripLeadingRaw(t);
  const parsed2 = tryParseJson(stripped);
  if (parsed2 !== null && typeof parsed2 === "object") {
    const body = humanSourceBodyFromParsedJson(parsed2);
    if (body.trim()) return body.trim();
  }

  const trimmed = t.trim();
  if (
    !trimmed.startsWith("{") &&
    !trimmed.startsWith("[") &&
    !/^RAW\s*:/i.test(trimmed)
  ) {
    return trimmed;
  }

  const loose =
    extractJsonTextFieldValuesLoose(t) ??
    extractJsonTextFieldValuesLoose(stripped) ??
    (sections.parsed ? extractJsonTextFieldValuesLoose(sections.parsed) : null) ??
    (sections.raw ? extractJsonTextFieldValuesLoose(sections.raw) : null);
  if (loose?.trim()) return loose.trim();

  return "";
}

/**
 * Merge DB rows (ordered chunkIndex) then format — required when embedding split one JSON blob.
 */
export function formatMergedArtifactChunks(chunkContentsInOrder: string[]): string {
  if (chunkContentsInOrder.length === 0) return "";
  const merged =
    chunkContentsInOrder.length === 1
      ? chunkContentsInOrder[0]!
      : mergeOverlappingEmbedWindows(chunkContentsInOrder);
  return formatWorkflowArtifactBlobForUi(merged);
}
