/**
 * Parse pasted interview transcripts into speaker-attributed segments and a canonical full text.
 * Supports optional [mm:ss] / [h:mm:ss] timestamps, "Name: …" turns, continuation lines, and optional
 * Word-style lines `HH:MM:SS Speaker text…` (see `parseTranscriptWordTimestampLines`).
 */

export type ParsedTranscriptSegment = {
  speakerLabel: string | null;
  body: string;
  startMs: number | null;
};

function parseBracketTimestampMs(line: string): { ms: number | null; rest: string } {
  const hms = /^\[(\d{1,2}):(\d{1,2}):(\d{2})\]\s*/.exec(line);
  if (hms) {
    const h = parseInt(hms[1]!, 10);
    const m = parseInt(hms[2]!, 10);
    const s = parseInt(hms[3]!, 10);
    return {
      ms: ((h * 60 + m) * 60 + s) * 1000,
      rest: line.slice(hms[0].length)
    };
  }
  const mmss = /^\[(\d{1,2}):(\d{2})\]\s*/.exec(line);
  if (mmss) {
    const m = parseInt(mmss[1]!, 10);
    const s = parseInt(mmss[2]!, 10);
    return { ms: (m * 60 + s) * 1000, rest: line.slice(mmss[0].length) };
  }
  return { ms: null, rest: line };
}

function stripMarkdownBoldAroundSpeaker(s: string): string {
  return s.replace(/^\*{1,2}(.+?)\*{1,2}$/, "$1").trim();
}

/** Single-token headings / meta lines that are not speaker names (case-insensitive). */
const LONG_LABEL_BLOCKLIST = new Set([
  "note",
  "notes",
  "tip",
  "tips",
  "example",
  "examples",
  "summary",
  "agenda",
  "overview",
  "introduction",
  "conclusion",
  "transcript",
  "timestamp",
  "timestamps",
  "chapter",
  "section",
  "question",
  "answer",
  "answers",
  "figure",
  "table",
  "important",
  "remember",
  "see",
  "warning",
  "caution",
  "abstract",
  "references",
  "appendix",
  "title",
  "description"
]);

const MAX_SPEAKER_LABEL_WORDS = 5;

function startsLikeClockOrBareTime(s: string): boolean {
  return /^\d{1,2}:\d{2}(?::\d{2})?\b/.test(s.trim());
}

/**
 * Tier-B labels only: reject prose headings, times, and phrase-like "labels".
 */
function isPlausibleLongSpeakerLabel(label: string): boolean {
  const t = label.trim();
  if (t.length < 2) return false;
  if (/^https?:\/\//i.test(t)) return false;
  if (/^\d+$/.test(t)) return false;
  if (/[.?!]$/.test(t)) return false;
  if (!/^\p{L}/u.test(t)) return false;

  const words = t.split(/\s+/).filter(Boolean);
  if (words.length > MAX_SPEAKER_LABEL_WORDS) return false;

  const firstLower = words[0]!.toLowerCase();
  if (LONG_LABEL_BLOCKLIST.has(firstLower)) return false;

  return true;
}

/**
 * Detect "Speaker: rest of line" after optional timestamp.
 * Tier A: 1–2 letter codes (e.g. I:, L:) common in typed notes.
 * Tier B: short role/name-like tokens (Moderator:, Participant 2:). Rejects most "sentence: detail" prose.
 */
function trySpeakerTurn(line: string): {
  label: string;
  rest: string;
  lineStartMs: number | null;
} | null {
  const trimmed = line.trim();
  if (!trimmed) return null;

  const { ms: lineStartMs, rest: afterTs } = parseBracketTimestampMs(trimmed);

  if (startsLikeClockOrBareTime(afterTs)) return null;

  const short = /^([A-Za-z]{1,2}):\s*(.*)$/.exec(afterTs);
  if (short) {
    let label = short[1]!.trim();
    label = stripMarkdownBoldAroundSpeaker(label);
    if (label.length >= 1) {
      return {
        label,
        rest: short[2] ?? "",
        lineStartMs
      };
    }
  }

  const m = /^([^:\n]{2,80}):\s*(.*)$/.exec(afterTs);
  if (!m) return null;

  let label = m[1]!.trim();
  label = stripMarkdownBoldAroundSpeaker(label);
  if (label.length < 2) return null;
  if (/^https?:\/\//i.test(label)) return null;
  if (!isPlausibleLongSpeakerLabel(label)) return null;

  return {
    label,
    rest: m[2] ?? "",
    lineStartMs
  };
}

export type ParseTranscriptOptions = {
  /**
   * When false, the transcript is stored as a single segment (no `Name:` line splitting).
   * Use with explicit single-speaker imports.
   */
  detectSpeakerPrefixes?: boolean;
};

const WORD_LINE_TIME = /^(\d{1,2}):(\d{2}):(\d{2})\s+(.+)$/;

function hmsTripleToMs(h: number, m: number, s: number): number {
  return ((h * 60 + m) * 60 + s) * 1000;
}

/**
 * After `HH:MM:SS`, split "Speaker …" from body. Word often repeats one-word names; multi-word names
 * are inferred using the first token that clearly begins speech.
 */
export function splitWordTimestampSpeakerRest(rest: string): { speaker: string; body: string } {
  const tokens = rest.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) {
    return { speaker: "Unknown", body: "" };
  }
  if (tokens.length === 1) {
    return { speaker: tokens[0]!, body: "" };
  }

  const bodyStarter = (t: string) =>
    /^[a-z(\["'`0-9]/.test(t) ||
    /^(I|I'm|I've|I'd|I'll|Im|Ive|Id|Ill)\b/i.test(t) ||
    /^(The|A|An|But|And|So|Or|If|When|Because|Although|This|That|These|Those|We|They|You|It|There|Here|Yes|No|Okay|OK|Well|Hmm)\b/i.test(
      t
    );

  let cut = 1;
  for (let i = 1; i <= Math.min(MAX_SPEAKER_LABEL_WORDS, tokens.length - 1); i++) {
    const next = tokens[i]!;
    if (bodyStarter(next)) {
      cut = i;
      break;
    }
    cut = i + 1;
  }
  if (cut >= tokens.length) {
    cut = 1;
  }

  return {
    speaker: tokens.slice(0, cut).join(" "),
    body: tokens.slice(cut).join(" ")
  };
}

/**
 * Microsoft Word-style lines: `00:11:56 Speaker name …` (no colon after the speaker).
 * Continuation lines (no leading timestamp) append to the previous turn's body.
 */
export function parseTranscriptWordTimestampLines(raw: string): ParsedTranscriptSegment[] {
  const normalized = raw.replace(/\r\n/g, "\n").trim();
  if (!normalized) {
    return [];
  }

  const lines = normalized.split("\n");
  const segments: ParsedTranscriptSegment[] = [];
  let preamble: string[] = [];

  type Block = { speaker: string; bodyLines: string[]; startMs: number };
  let current: Block | null = null;

  const flush = () => {
    if (!current) return;
    const body = current.bodyLines.join("\n").trimEnd();
    segments.push({
      speakerLabel: current.speaker,
      body,
      startMs: current.startMs
    });
    current = null;
  };

  for (const line of lines) {
    const trimmedLine = line.trimEnd();
    const wm = WORD_LINE_TIME.exec(trimmedLine);
    if (wm) {
      flush();
      const h = parseInt(wm[1]!, 10);
      const m = parseInt(wm[2]!, 10);
      const s = parseInt(wm[3]!, 10);
      const rest = wm[4] ?? "";
      const { speaker, body } = splitWordTimestampSpeakerRest(rest);
      const startMs = hmsTripleToMs(h, m, s);
      current = { speaker, bodyLines: body ? [body] : [], startMs };
    } else if (current) {
      // Word often emits:
      //   00:11:56 Rob
      //
      //   actual text starts here...
      // Drop a single empty spacer line before the first body line so it doesn't render in the transcript.
      if (current.bodyLines.length === 0 && line.trim().length === 0) {
        continue;
      }
      current.bodyLines.push(line);
    } else {
      preamble.push(line);
    }
  }
  flush();

  if (preamble.length > 0) {
    const text = preamble.join("\n").trimEnd();
    if (text.length > 0) {
      segments.unshift({
        speakerLabel: null,
        body: text,
        startMs: null
      });
    }
  }

  if (segments.length === 0) {
    return [{ speakerLabel: null, body: normalized, startMs: null }];
  }

  return segments;
}

/** Merge consecutive turns with the same trimmed speaker label (e.g. Word repeating the same name). */
export function mergeAdjacentSameSpeakerSegments(
  segments: ParsedTranscriptSegment[]
): ParsedTranscriptSegment[] {
  if (segments.length <= 1) return segments;
  const out: ParsedTranscriptSegment[] = [];
  for (const seg of segments) {
    const label = seg.speakerLabel?.trim() ?? "";
    const prev = out[out.length - 1];
    const prevLabel = prev?.speakerLabel?.trim() ?? "";
    if (prev && label.length > 0 && prevLabel === label) {
      const mergedBody = [prev.body, seg.body].filter((b) => b.trim().length > 0).join("\n");
      out[out.length - 1] = {
        speakerLabel: prev.speakerLabel,
        body: mergedBody,
        startMs: prev.startMs ?? seg.startMs
      };
    } else {
      out.push({ ...seg });
    }
  }
  return out;
}

export function reconstructRedactedText(segments: ParsedTranscriptSegment[]): string {
  return segments
    .map((s) => (s.speakerLabel ? `${s.speakerLabel}: ${s.body}` : s.body))
    .join("\n");
}

export function parseTranscriptWithSpeakers(
  raw: string,
  options?: ParseTranscriptOptions
): {
  segments: ParsedTranscriptSegment[];
  redactedText: string;
} {
  const normalized = raw.replace(/\r\n/g, "\n").trim();
  if (!normalized) {
    return { segments: [], redactedText: "" };
  }

  if (options?.detectSpeakerPrefixes === false) {
    return {
      segments: [{ speakerLabel: null, body: normalized, startMs: null }],
      redactedText: normalized
    };
  }

  const lines = normalized.split("\n");
  const segments: ParsedTranscriptSegment[] = [];

  let currentSpeaker: string | null = null;
  let segmentStartMs: number | null = null;
  const buffer: string[] = [];

  const flush = () => {
    const body = buffer.join("\n").trimEnd();
    buffer.length = 0;
    if (!body) return;
    segments.push({
      speakerLabel: currentSpeaker,
      body,
      startMs: segmentStartMs
    });
    segmentStartMs = null;
  };

  for (const line of lines) {
    const turn = trySpeakerTurn(line);
    if (turn) {
      flush();
      currentSpeaker = turn.label;
      segmentStartMs = turn.lineStartMs;
      if (turn.rest.trim().length > 0) {
        buffer.push(turn.rest);
      }
    } else {
      buffer.push(line);
    }
  }
  flush();

  if (segments.length === 0) {
    return {
      segments: [{ speakerLabel: null, body: normalized, startMs: null }],
      redactedText: normalized
    };
  }

  const redactedText = reconstructRedactedText(segments);

  return { segments, redactedText };
}

export function uniqueSpeakerLabels(segments: ParsedTranscriptSegment[]): string[] {
  const seen = new Set<string>();
  for (const s of segments) {
    if (s.speakerLabel) seen.add(s.speakerLabel);
  }
  return [...seen];
}

/** Map each segment body to [start,end) character offsets inside `full` (reconstructed transcript). */
export function segmentBodyRangesInFull(
  segments: { speakerLabel: string | null; redactedText: string }[],
  full: string
): { start: number; end: number }[] {
  const ranges: { start: number; end: number }[] = [];
  let i = 0;
  for (let j = 0; j < segments.length; j++) {
    const seg = segments[j]!;
    const prefix = seg.speakerLabel ? `${seg.speakerLabel}: ` : "";
    if (prefix) {
      if (!full.startsWith(prefix, i)) {
        return [];
      }
      i += prefix.length;
    }
    const body = seg.redactedText;
    if (!full.startsWith(body, i)) {
      return [];
    }
    ranges.push({ start: i, end: i + body.length });
    i += body.length;
    if (j < segments.length - 1) {
      if (full[i] === "\n") {
        i += 1;
      } else {
        return [];
      }
    }
  }
  if (i !== full.length) {
    return [];
  }
  return ranges;
}
