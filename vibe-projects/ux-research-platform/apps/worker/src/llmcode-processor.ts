import type { PrismaClient } from "@prisma/client";
import { buildStableQuoteId } from "@ux-platform/db/src/stable-quote-id";
import {
  budgetForTask,
  buildLlmcodeLineProtocolInstructions,
  llmcodeBatchJsonSchema,
  llmcodeLlmTimeoutMs,
  parseJsonLooseLogged,
  parseLlmcodeAssignmentsProtocol,
  resolveLlmModelForTask
} from "@ux-platform/ai";
import {
  chatCompletionWorkflow,
  effectiveWorkflowModelId,
  isGeminiModel,
  isWorkflowLlmConfigured
} from "./llm-completion.js";
import { sleepMs, runWithLlmTimeout } from "./util.js";

function useLlmcodeLineProtocolOutput(): boolean {
  return process.env.LLMCODE_OUTPUT_PROTOCOL?.trim().toLowerCase() === "line";
}

function parseLlmcodeBatchMixed(
  raw: string,
  expectedCis: number[],
  protocol: "json" | "line"
): Map<number, { label: string; confidence: number | null }[]> {
  if (protocol === "line") {
    const rows = parseLlmcodeAssignmentsProtocol(raw);
    const map = new Map<number, { label: string; confidence: number | null }[]>();
    if (!rows) return map;
    const expectedSet = new Set(expectedCis);
    for (const row of rows) {
      if (!expectedSet.has(row.chunkIndex)) continue;
      const cur = map.get(row.chunkIndex) ?? [];
      cur.push({ label: row.label, confidence: row.confidence });
      map.set(row.chunkIndex, cur);
    }
    return map;
  }
  return parseLlmcodeBatchAssignments(raw, expectedCis);
}

function parseJsonFromModel(raw: string): unknown | null {
  const parsed = parseJsonLooseLogged<unknown>(raw, "llmcode_batch");
  if (!parsed.ok) {
    return null;
  }
  return parsed.value;
}

function parseJsonFromRaw(raw: string): unknown | null {
  const parsed = parseJsonLooseLogged<unknown>(raw, "llmcode_batch");
  if (!parsed.ok) {
    return null;
  }
  return parsed.value;
}

async function repairLlmcodeBatchJson(params: {
  raw: string;
  expectedCis: number[];
  allowedLabels: string[];
  /** strict: only map to allowed; hybrid/free: preserve labels from malformed output when plausible */
  adherence: "strict" | "hybrid" | "free";
  openaiClient: unknown | null;
  googleApiKey: string | undefined;
  linkSignal?: AbortSignal;
}): Promise<string | null> {
  const raw = params.raw.trim();
  if (!raw) return null;
  const repairModel = resolveLlmModelForTask("json_repair");
  if (!isWorkflowLlmConfigured(params.openaiClient, params.googleApiKey, repairModel)) {
    return null;
  }
  const b = budgetForTask("json_repair");
  const sys =
    "You repair malformed JSON and output ONLY valid JSON. No markdown fences, no explanation.";
  const strictUser = [
    "Repair the following malformed LLMCode batch JSON output.",
    "Keep the same intended structure and labels where possible.",
    `Allowed labels (do not invent new labels): ${params.allowedLabels.join(", ") || "(none)"}`,
    `Expected chunkIndex values: ${params.expectedCis.join(", ")}`,
    "",
    "Target output shape:",
    '{ "results": [ { "chunkIndex": <number>, "codes": [ { "label": "<allowed>", "confidence": 0.0-1.0 } ] } ] }',
    "",
    "Malformed JSON:",
    raw.slice(0, 24_000)
  ].join("\n");
  const openUser = [
    "Repair the following malformed LLMCode batch JSON output.",
    "Preserve chunkIndex and code assignments from the malformed text when possible.",
    "Keep labels that already appear in the malformed JSON as plausible qualitative codes.",
    `Existing labels (prefer mapping obvious near-miss typos to these): ${params.allowedLabels.join(", ") || "(none)"}`,
    `Expected chunkIndex values: ${params.expectedCis.join(", ")}`,
    "",
    "Target output shape:",
    '{ "results": [ { "chunkIndex": <number>, "codes": [ { "label": "<string>", "confidence": 0.0-1.0 } ] } ] }',
    "Labels may be existing ones or new concise phrases from the malformed output — do not invent codes that were not already implied.",
    "",
    "Malformed JSON:",
    raw.slice(0, 24_000)
  ].join("\n");
  const user = params.adherence === "strict" ? strictUser : openUser;

  try {
    return await runWithLlmTimeout(
      llmcodeLlmTimeoutMs(),
      "LLMCode JSON repair",
      signal =>
        chatCompletionWorkflow({
          openaiClient: params.openaiClient,
          googleApiKey: params.googleApiKey,
          model: repairModel,
          system: sys,
          user,
          maxTokens: b.maxTokens,
          temperature: b.temperature,
          signal,
          responseFormatJsonObject: true,
          jobType: "llmcode_json_repair",
          step: "repair"
        }),
      params.linkSignal ? { linkSignal: params.linkSignal } : undefined
    );
  } catch (e) {
    console.warn("[llmcode] json repair failed", e);
    return null;
  }
}

export type LlmcodeCodebookAdherence = "strict" | "hybrid" | "free";

export type LlmcodeNodeData = {
  codebookId?: string;
  /** How strictly the LLM must reuse existing codebook codes (default: strict for legacy graphs). */
  codebookAdherence?: LlmcodeCodebookAdherence;
  codebook?: { id?: string; label: string; description?: string }[];
  /** Legacy / workbench alias; normalized to codebook before use */
  codes?: { id?: string; label: string; description?: string }[];
  /** Workflow LLM for segmentation + per-chunk coding (same stack as cluster themes). */
  modelId?: string;
  label?: string;
};

function normalizeLlmcodeAdherence(data: LlmcodeNodeData): LlmcodeCodebookAdherence {
  const v = data.codebookAdherence;
  if (v === "hybrid" || v === "free" || v === "strict") return v;
  return "strict";
}

export type LlmcodeChunkPreviewItem = {
  index: number;
  text: string;
  codes: { label: string; confidence: number | null }[];
  assignmentRaw?: string;
};

export type LlmcodeRunPreview = {
  modelId: string;
  codebookAdherence?: LlmcodeCodebookAdherence;
  segmentation:
    | "example-guided-llm"
    | "paragraphs"
    | "example-guided-fallback"
    | "example-sized"
    | "segment-aware"
    | "thought-bounded"
    | "multi-session";
  chunks: LlmcodeChunkPreviewItem[];
};

const LLMCODE_SYNTHETIC_INTERVIEW_TITLE = "[LLMCode] Non-interview context";

/**
 * Split merged session evidence from `input.sessions` (`## Session <interviewId>` headings)
 * so LLMCode can persist chunks under the correct interview.
 */
function parseLlmcodeSessionBlocks(
  text: string,
  fallbackInterviewIds: string[]
): { interviewId: string; body: string }[] {
  const re = /^## Session (.+)$/gm;
  const matches = Array.from(text.matchAll(re)) as RegExpMatchArray[];
  const allowed = new Set(fallbackInterviewIds.filter(Boolean));
  if (matches.length === 0) {
    return [];
  }
  const out: { interviewId: string; body: string }[] = [];
  for (let i = 0; i < matches.length; i++) {
    const m = matches[i]!;
    const idRaw = (m[1] ?? "").trim();
    const idx = m.index ?? 0;
    const start = idx + m[0].length;
    const end =
      i + 1 < matches.length ? (matches[i + 1]!.index ?? text.length) : text.length;
    const body = text.slice(start, end).trim();
    if (!idRaw || !body) continue;
    if (allowed.size > 0 && !allowed.has(idRaw)) continue;
    out.push({ interviewId: idRaw, body });
  }
  return out;
}

const DEFAULT_CODEBOOK: { label: string; description?: string }[] = [
  {
    label: "Needs review",
    description:
      "Fallback label used only when the model returns no valid codes (LLMCode should usually create specific codes instead)."
  }
];

function normalizeCodebook(data: LlmcodeNodeData): { label: string; description?: string }[] {
  const raw = Array.isArray(data.codebook)
    ? data.codebook
    : Array.isArray(data.codes)
      ? data.codes
      : [];
  const cleaned = raw
    .map(c => ({
      label: typeof c?.label === "string" ? c.label.trim() : "",
      description: typeof c?.description === "string" ? c.description : undefined
    }))
    .filter(c => c.label.length > 0);
  return cleaned.length > 0 ? cleaned : DEFAULT_CODEBOOK;
}

function isGeneralLabel(label: string): boolean {
  return label.trim().toLowerCase() === "general";
}

/**
 * Last-resort label when hybrid/free recovery cannot parse the model (still must assign a code).
 * Short, chunk-specific, analyst-renamable — not "General".
 */
function proactiveFallbackCodeLabel(chunkText: string, chunkOrdinal: number): string {
  const words = chunkText.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const head = words.slice(0, 8).join(" ");
  const suffix = ` · #${chunkOrdinal}`;
  const maxCore = Math.max(12, 240 - suffix.length);
  if (head.length >= 8) {
    const core =
      head.length <= maxCore ? head : `${head.slice(0, Math.max(8, maxCore - 1))}…`;
    return `${core}${suffix}`.slice(0, 240);
  }
  return `Open coding tag${suffix}`.slice(0, 240);
}

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n));
}

function renderExampleChunks(
  examples: {
    text: string;
    codes: { label: string; confidence?: number | null }[];
    notes?: string | null;
  }[]
): string {
  if (examples.length === 0) return "";
  let out =
    "Reference examples from the selected codebook (match their length, boundaries, and coding style):\n";
  for (const ex of examples.slice(0, 24)) {
    const body = ex.text.length > 4000 ? `${ex.text.slice(0, 4000)}…` : ex.text;
    out += `\n- example:\n${body}\n`;
    if (ex.codes.length > 0) {
      out += `  mapped_codes:\n`;
      for (const c of ex.codes) {
        const conf =
          typeof c.confidence === "number" && Number.isFinite(c.confidence)
            ? ` (confidence ${clamp01(c.confidence).toFixed(2)})`
            : "";
        out += `    - ${c.label}${conf}\n`;
      }
    }
    if (ex.notes) {
      const n = ex.notes.length > 600 ? `${ex.notes.slice(0, 600)}…` : ex.notes;
      out += `  notes: ${n}\n`;
    }
  }
  return out.trim();
}

/** Accepts legacy string[] or { label | code, confidence? }[] from the model */
function normalizeModelCodeEntries(raw: unknown): { label: string; confidence: number | null }[] {
  if (!Array.isArray(raw)) return [];
  const out: { label: string; confidence: number | null }[] = [];
  for (const item of raw) {
    if (typeof item === "string") {
      const label = item.trim();
      if (label) out.push({ label, confidence: null });
      continue;
    }
    if (item && typeof item === "object") {
      const o = item as { label?: unknown; code?: unknown; confidence?: unknown };
      const rawLab = o.label ?? o.code;
      if (typeof rawLab !== "string") continue;
      const label = rawLab.trim();
      if (!label) continue;
      const cfRaw = o.confidence;
      const confidence =
        typeof cfRaw === "number" && Number.isFinite(cfRaw) ? clamp01(cfRaw) : null;
      out.push({ label, confidence });
    }
  }
  return out;
}

function normalizeCodesField(codes: unknown): { label: string; confidence: number | null }[] {
  if (codes == null) return [];
  if (Array.isArray(codes)) return normalizeModelCodeEntries(codes);
  if (typeof codes === "object") {
    const o = codes as Record<string, unknown>;
    if (typeof o.label === "string" || typeof o.code === "string") {
      return normalizeModelCodeEntries([codes]);
    }
    if (Array.isArray(o.codes)) return normalizeModelCodeEntries(o.codes);
  }
  return [];
}

function parseChunkIndexField(v: unknown): number | undefined {
  if (typeof v === "number" && Number.isFinite(v)) return Math.trunc(v);
  if (typeof v === "string" && v.trim()) {
    const n = parseInt(v.trim(), 10);
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

function extractLlmcodeBatchResultsArray(parsed: unknown): unknown[] | null {
  if (Array.isArray(parsed)) return parsed;
  if (!parsed || typeof parsed !== "object") return null;
  const o = parsed as Record<string, unknown>;
  for (const key of ["results", "assignments", "chunks", "items", "data"] as const) {
    if (Array.isArray(o[key])) return o[key] as unknown[];
  }
  if (o.chunkIndex != null || o.chunk_index != null || o.i != null) {
    if (
      o.codes != null ||
      o.assignments != null ||
      Array.isArray(o.codes) ||
      Array.isArray(o.assignments)
    ) {
      return [parsed];
    }
  }
  return null;
}

/** Map model label string to code id: exact CI match on map keys (already lowercased). */
function resolveCodeIdForLabel(
  lab: string,
  codeIdByLabel: Map<string, string>
): string | undefined {
  const t = lab.trim().toLowerCase();
  if (!t) return undefined;
  const direct = codeIdByLabel.get(t);
  if (direct) return direct;
  const collapsed = t.replace(/\s+/g, " ");
  for (const [k, id] of codeIdByLabel) {
    if (k.replace(/\s+/g, " ") === collapsed) return id;
  }
  const alnum = (s: string) =>
    s
      .toLowerCase()
      .replace(/[\u2013\u2014\-_/.,;:!?'"]+/g, "")
      .replace(/\s+/g, " ")
      .trim();
  const nt = alnum(lab);
  if (nt.length < 2) return undefined;
  for (const [k, id] of codeIdByLabel) {
    if (alnum(k) === nt) return id;
  }
  return undefined;
}

function normalizeChunkTextForDedup(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/** Above this many codes in the palette, reuse is emphasized; below it, inventing new codes is emphasized (hybrid/free). */
const LLMCODE_MANY_CODES_THRESHOLD = 15;

/**
 * When the palette is just a seed (e.g. 1–3 substantive codes), free/hybrid should actively expand it.
 * Keep this aligned with similar small-vocabulary guidance in `packages/ai/src/llmcode-protocol-parser.ts`.
 */
const LLMCODE_SMALL_SEED_THRESHOLD = 3;

function smallSeedOpenCodingBlock(paletteN: number): string {
  return [
    `SEED CODEBOOK MODE (${paletteN} substantive codes): the list is a starting point, not a closed set.`,
    `- Do not collapse everything into the same seed label out of caution.`,
    `- When a chunk expresses a distinct theme not adequately captured by the seed, output a new concise thematic label (2–6 words).`,
    `- Avoid catch-all labels like "General" — create a specific code label instead.`
  ].join("\n");
}

/** Guidance appended to hybrid/free prompts so the model knows how to name codes. */
function llmcodeGoodCodeGuidanceBlock(): string {
  return [
    "What makes a strong qualitative code:",
    "- Short thematic labels (about 2–6 words): concise noun phrases — not transcript sentences or quotes.",
    "- Analyst-facing and thematic: specific enough to distinguish ideas; avoid vague catch-alls unless unavoidable.",
    "- One main theme per label; split genuinely distinct ideas into separate codes (do not overload one label).",
    "- When an existing code fits, copy its text exactly (character-for-character). When nothing fits, output a new label string in JSON — new labels are saved automatically.",
    "- Do not use a cosmetic synonym of an existing code; reuse the canonical existing string instead."
  ].join("\n");
}

function hybridStrategyBlurb(codeCount: number): string {
  const small = codeCount < LLMCODE_MANY_CODES_THRESHOLD;
  if (small) {
    return (
      `STRATEGY — Small vocabulary (${codeCount} codes): invent new labels whenever the passage expresses a substantive theme not adequately captured by the list (exact reuse only when a listed code clearly fits).\n` +
      `Growing the codebook is expected; do not force-fit an ill-matching existing label.`
    );
  }
  return (
    `STRATEGY — Large vocabulary (${codeCount} codes): treat the list as the primary palette — reuse an existing label whenever it reasonably fits the passage (exact string).\n` +
    `Introduce a new label only when the theme is genuinely distinct from every listed code.`
  );
}

function freeStrategyBlurb(codeCount: number): string {
  const small = codeCount < LLMCODE_MANY_CODES_THRESHOLD;
  if (small) {
    return (
      `STRATEGY — Few starter codes (${codeCount}): proactively add well-named new codes when evidence introduces themes missing from the list.\n` +
      `Reuse a listed label only when it is clearly the best fit (exact match).`
    );
  }
  return (
    `STRATEGY — Many codes (${codeCount}): prefer listed codes when any reasonably describes the chunk — most themes should map to the palette (exact string).\n` +
    `You may still output a new label when the passage requires a distinct theme that no listed code captures.`
  );
}

async function ensureLlmcodeLabelsExistAsCodes(params: {
  prisma: PrismaClient;
  projectId: string;
  codebookId: string | null;
  jobId: string;
  labels: Iterable<string>;
  codeIdByLabel: Map<string, string>;
  dedupedCodeRows: { id: string; label: string }[];
}): Promise<void> {
  const seen = new Set<string>();
  for (const raw of params.labels) {
    const lab = raw.trim();
    if (!lab || lab.length > 240) continue;
    if (resolveCodeIdForLabel(lab, params.codeIdByLabel)) continue;
    const k = lab.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);

    const existing = await params.prisma.code.findFirst({
      where: {
        projectId: params.projectId,
        codebookId: params.codebookId,
        label: { equals: lab, mode: "insensitive" }
      },
      select: { id: true, label: true }
    });
    if (existing) {
      params.codeIdByLabel.set(existing.label.toLowerCase(), existing.id);
      if (!params.dedupedCodeRows.some(r => r.id === existing.id)) {
        params.dedupedCodeRows.push({ id: existing.id, label: existing.label });
      }
      continue;
    }

    const maxSort = await params.prisma.code.aggregate({
      where: { projectId: params.projectId, codebookId: params.codebookId },
      _max: { sortOrder: true }
    });
    const sortOrder = (maxSort._max.sortOrder ?? -1) + 1;

    const row = await params.prisma.code.create({
      data: {
        projectId: params.projectId,
        codebookId: params.codebookId,
        label: lab,
        description: null,
        sortOrder,
        sourceSynthesisJobId: params.jobId
      },
      select: { id: true, label: true }
    });
    params.codeIdByLabel.set(row.label.toLowerCase(), row.id);
    params.dedupedCodeRows.push({ id: row.id, label: row.label });
  }
}

function buildLlmcodeCodingSystemPrompt(params: {
  adherence: LlmcodeCodebookAdherence;
  dedupedCodeRows: { id: string; label: string }[];
  languageRule: string;
  useLine: boolean;
}): string {
  const allowedList = params.dedupedCodeRows.map(c => `"${c.label}"`).join(", ");
  const labelLines = params.dedupedCodeRows.map(r => r.label);
  const n = params.dedupedCodeRows.length;
  const paletteRows = params.dedupedCodeRows.filter(r => !isGeneralLabel(r.label));
  const paletteN = paletteRows.length;
  const { adherence, languageRule, useLine } = params;
  const seedMode =
    adherence !== "strict" && paletteN > 0 && paletteN <= LLMCODE_SMALL_SEED_THRESHOLD;
  const seedBlock = seedMode ? smallSeedOpenCodingBlock(paletteN) : "";

  if (useLine) {
    const intro =
      adherence === "strict"
        ? [
            `Allowed code labels (character-for-character): ${allowedList}`,
            `Never output the label "General" (reserved for human coding).`
          ]
        : adherence === "hybrid"
          ? [
              `Existing labels (reuse exact strings when they fit): ${allowedList}`,
              llmcodeGoodCodeGuidanceBlock(),
              hybridStrategyBlurb(paletteN),
              ...(seedBlock ? [seedBlock] : []),
              `Never output the label "General" (reserved for human coding).`,
              "When no listed label fits, output a new concise label text after chunk= — new labels are persisted."
            ]
          : [
              `Reference labels (${n}): ${allowedList}`,
              llmcodeGoodCodeGuidanceBlock(),
              freeStrategyBlurb(paletteN),
              ...(seedBlock ? [seedBlock] : []),
              `Never output the label "General" (reserved for human coding).`,
              "When you output a label not in the list, write it literally — it will be saved as a new code."
            ];
    return [
      "You assign qualitative codes to transcript chunks.",
      ...intro,
      languageRule,
      buildLlmcodeLineProtocolInstructions(labelLines, adherence),
      "Each output line is one assignment. chunk= must match === chunkIndex=N === in the user message (same integer N)."
    ].join("\n\n");
  }

  if (adherence === "strict") {
    return (
      `You assign qualitative codes to several transcript chunks in one JSON response.\n` +
      `Allowed code labels (use these strings exactly, character-for-character): ${allowedList}\n` +
      `Never output the label "General" (reserved for human coding).\n` +
      `${languageRule}\n` +
      `Reply with ONLY JSON. Either:\n` +
      `{ "results": [ { "chunkIndex": <number>, "codes": [ { "label": "<allowed>", "confidence": 0.0-1.0 } ] } ] }\n` +
      `or a JSON array of those same objects.\n` +
      `Include exactly one entry per chunk below. chunkIndex must match === chunkIndex=N === from the user message (same integer N).\n` +
      `You may use "code" instead of "label" for each code. codes may be a string[] of allowed labels (no confidence).\n` +
      `Do not invent labels; only use the allowed list above.`
    );
  }

  if (adherence === "hybrid") {
    return (
      `You assign qualitative codes to several transcript chunks in one JSON response.\n` +
      `Existing labels (copy exactly when they fit): ${allowedList}\n` +
      `${llmcodeGoodCodeGuidanceBlock()}\n` +
      `${hybridStrategyBlurb(paletteN)}\n` +
      `${seedBlock ? `${seedBlock}\n` : ""}` +
      `Never output the label "General" (reserved for human coding).\n` +
      `${languageRule}\n` +
      `Reply with ONLY JSON. Either:\n` +
      `{ "results": [ { "chunkIndex": <number>, "codes": [ { "label": "<string>", "confidence": 0.0-1.0 } ] } ] }\n` +
      `or a JSON array of those same objects.\n` +
      `Include exactly one entry per chunk below. chunkIndex must match === chunkIndex=N === from the user message (same integer N).\n` +
      `You may use "code" instead of "label". codes may be a string[].\n` +
      `Each "label"/"code" value must be either (1) an exact copy of a listed label or (2) a genuinely new thematic label when nothing listed fits — output the new text explicitly; the pipeline registers new labels.\n` +
      `Do not avoid new labels out of caution when the substance is not covered by the list (especially when the vocabulary is small).`
    );
  }

  return (
    `You assign qualitative codes to several transcript chunks in one JSON response.\n` +
    `Reference palette (${n} codes): ${allowedList}\n` +
    `${llmcodeGoodCodeGuidanceBlock()}\n` +
    `${freeStrategyBlurb(paletteN)}\n` +
    `${seedBlock ? `${seedBlock}\n` : ""}` +
    `Never output the label "General" (reserved for human coding).\n` +
    `${languageRule}\n` +
    `Reply with ONLY JSON. Either:\n` +
    `{ "results": [ { "chunkIndex": <number>, "codes": [ { "label": "<string>", "confidence": 0.0-1.0 } ] } ] }\n` +
    `or a JSON array of those same objects.\n` +
    `Include exactly one entry per chunk below. chunkIndex must match === chunkIndex=N === from the user message (same integer N).\n` +
    `Each "label"/"code" must be either an exact listed string or a new label you deliberately invent for the theme — write new labels verbatim so they can be saved.\n` +
    `With few codes, bias toward adding distinct new labels when themes demand it; with many codes, bias toward reuse, but still add new labels when no listed code fits.`
  );
}

const SEGMENTATION_MAX_EVIDENCE_CHARS = 26_000;

/** When the codebook has no sample chunks: target ~2 sentences per chunk. */
const LLMCODE_NO_SAMPLE_CHUNK_STATS = {
  medianLen: 230,
  minLen: 100,
  maxLen: 420,
  count: 0
};

/**
 * Pack several chunks per coding call; spacing between Gemini calls (~4.3s) targets ~15 RPM.
 * When there are many chunks, allow up to 20 per batch (if char budget fits) to cut round trips.
 */
const LLMCODE_BATCH_MAX_CHUNKS = 20;
const LLMCODE_BATCH_PREFERRED_MAX_CHUNKS = 14;
const LLMCODE_BATCH_MAX_TEXT_CHARS = 10_000;
const LLMCODE_PER_CHUNK_IN_BATCH_MAX = 4_500;

type LlmcodePreparedChunk = {
  ci: number;
  chunkText: string;
  chunkRowId: string;
  chunkCandidate: {
    text: string;
    startCharIndex: number | null;
    endCharIndex: number | null;
  };
};

function buildLlmcodeCodingBatches(prepared: LlmcodePreparedChunk[]): LlmcodePreparedChunk[][] {
  const chunkCap =
    prepared.length > LLMCODE_BATCH_PREFERRED_MAX_CHUNKS
      ? LLMCODE_BATCH_MAX_CHUNKS
      : LLMCODE_BATCH_PREFERRED_MAX_CHUNKS;
  const batches: LlmcodePreparedChunk[][] = [];
  let cur: LlmcodePreparedChunk[] = [];
  let sum = 0;
  for (const p of prepared) {
    const len = Math.min(p.chunkText.length, LLMCODE_PER_CHUNK_IN_BATCH_MAX);
    const wouldExceedChunks = cur.length >= chunkCap;
    const wouldExceedChars = cur.length > 0 && sum + len > LLMCODE_BATCH_MAX_TEXT_CHARS;
    if (wouldExceedChunks || wouldExceedChars) {
      batches.push(cur);
      cur = [];
      sum = 0;
    }
    cur.push(p);
    sum += len;
  }
  if (cur.length > 0) batches.push(cur);
  return batches;
}

function parseLlmcodeBatchAssignments(
  raw: string,
  expectedCis: number[]
): Map<number, { label: string; confidence: number | null }[]> {
  const map = new Map<number, { label: string; confidence: number | null }[]>();
  const parsed =
    parseJsonFromModel(raw) ?? parseJsonFromRaw(raw);
  const arr = extractLlmcodeBatchResultsArray(parsed);
  if (!arr || arr.length === 0) return map;

  const expectedSet = new Set(expectedCis);
  for (let j = 0; j < arr.length; j++) {
    const row = arr[j];
    if (!row || typeof row !== "object") continue;
    const o = row as Record<string, unknown>;
    let ci =
      parseChunkIndexField(o.chunkIndex) ??
      parseChunkIndexField(o.chunk_index) ??
      parseChunkIndexField(o.i) ??
      parseChunkIndexField(o.chunk) ??
      parseChunkIndexField(o.index);
    if (ci === undefined || !expectedSet.has(ci)) {
      ci = j < expectedCis.length ? expectedCis[j] : undefined;
    }
    if (ci === undefined || !expectedSet.has(ci)) continue;

    const codes = normalizeCodesField(o.codes ?? o.assignments ?? o.tags);
    map.set(ci, codes);
  }
  return map;
}

function buildLlmcodeBatchUserPrompt(
  batch: LlmcodePreparedChunk[],
  examplesBlock: string,
  includeFullExamples: boolean,
  opts?: {
    adherence: LlmcodeCodebookAdherence;
    paletteN: number;
    seedLabelsForUserPrompt: string[];
  }
): string {
  const ex =
    includeFullExamples && examplesBlock
      ? examplesBlock
      : codebookExamplesBriefForContinuation(examplesBlock);
  const seedMode =
    !!opts &&
    opts.adherence !== "strict" &&
    opts.paletteN > 0 &&
    opts.paletteN <= LLMCODE_SMALL_SEED_THRESHOLD &&
    opts.seedLabelsForUserPrompt.length > 0;
  const seedHeader = seedMode
    ? [
        `Seed labels (non-exhaustive): ${opts!.seedLabelsForUserPrompt.join(", ")}`,
        "If the chunk expresses a distinct theme not covered by the seed, create a new concise label."
      ].join("\n")
    : "";
  let body = "";
  for (const p of batch) {
    const t =
      p.chunkText.length > LLMCODE_PER_CHUNK_IN_BATCH_MAX
        ? `${p.chunkText.slice(0, LLMCODE_PER_CHUNK_IN_BATCH_MAX)}…`
        : p.chunkText;
    body += `\n=== chunkIndex=${p.ci} ===\n${t}\n`;
  }
  const hint =
    includeFullExamples || !examplesBlock
      ? ""
      : "\nUse the same coding style as the codebook sample chunks (abbreviated above). ";
  const prefix = ex ? `${ex}${hint}\n\n` : "";
  const seedPrefix = seedHeader ? `${seedHeader}\n\n` : "";
  return `${prefix}${seedPrefix}CHUNKS (assign codes per chunkIndex):${body}`;
}

function codebookExamplesBriefForContinuation(fullBlock: string): string {
  if (!fullBlock.trim()) return "";
  const max = 2800;
  if (fullBlock.length <= max) return fullBlock;
  return `${fullBlock.slice(0, max)}…\n(Examples truncated; keep the same style.)`;
}

function exampleChunkCharStats(examples: { text: string }[]): {
  medianLen: number;
  minLen: number;
  maxLen: number;
  count: number;
} {
  const lens = examples
    .map(e => e.text.trim().length)
    .filter(n => n > 0)
    .sort((a, b) => a - b);
  if (lens.length === 0) {
    return {
      medianLen: LLMCODE_NO_SAMPLE_CHUNK_STATS.medianLen,
      minLen: LLMCODE_NO_SAMPLE_CHUNK_STATS.minLen,
      maxLen: LLMCODE_NO_SAMPLE_CHUNK_STATS.maxLen,
      count: 0
    };
  }
  const mid = Math.floor(lens.length / 2);
  const medianLen =
    lens.length % 2 === 1 ? lens[mid]! : Math.round((lens[mid - 1]! + lens[mid]!) / 2);
  return {
    medianLen,
    minLen: lens[0]!,
    maxLen: lens[lens.length - 1]!,
    count: lens.length
  };
}

/**
 * Reject LLM segmentation that ignores sample scale (e.g. one giant chunk for a long transcript).
 */
function chunkingMatchesExampleScale(
  evidenceCharLen: number,
  pieceLengths: number[],
  medianExampleLen: number
): boolean {
  const med = Math.max(1, medianExampleLen);
  const n = pieceLengths.length;
  const maxPiece = n > 0 ? Math.max(...pieceLengths) : 0;
  if (evidenceCharLen > med * 2.5 && n < 2) return false;
  if (evidenceCharLen > med * 4 && maxPiece > med * 5) {
    const minExpected = Math.max(2, Math.floor(evidenceCharLen / (med * 6)));
    if (n < minExpected) return false;
  }
  return true;
}

type ThoughtChunkTargets = {
  softMin: number;
  softMax: number;
  widenMax: number;
  hardMax: number;
};

/** Derive soft/hard window sizes from codebook sample stats (median / min / max length). */
function exampleGuidedChunkTargets(stats: {
  medianLen: number;
  minLen: number;
  maxLen: number;
}): ThoughtChunkTargets {
  const med = Math.max(120, Math.min(4500, stats.medianLen));
  const buf = Math.max(48, Math.floor(med * 0.28));
  const softMin = Math.max(80, med - buf);
  const softMax = med + buf;
  const widenMax = softMax + buf + 50;
  const hardMax = Math.min(
    8200,
    Math.max(widenMax + 180, Math.min(med * 6, stats.maxLen * 2.5 + 200))
  );
  return { softMin, softMax, widenMax, hardMax };
}

const THOUGHT_END_SEPS = [
  "\n\n",
  "\n",
  ". ",
  "? ",
  "! ",
  "... ",
  "… ",
  "…\n",
  "; ",
  " — ",
  "— ",
  ".\n",
  "?\n",
  "!\n"
];
const WEAKER_SEPS = [", ", ": ", " – ", "– "];

/**
 * Split plain text at sentence / thought boundaries; never prefers mid-word cuts.
 * `targets` usually come from {@link exampleGuidedChunkTargets}.
 */
function chunkEvidenceByScanningBreakpointsWithTargets(
  text: string,
  targets: ThoughtChunkTargets
): Array<{ text: string; startCharIndex: number; endCharIndex: number }> {
  const { softMin, softMax, widenMax, hardMax } = targets;

  function bestEndInRange(
    start: number,
    minEnd: number,
    maxEnd: number,
    seps: string[]
  ): number {
    const nlen = text.length;
    const lo = Math.min(minEnd, nlen);
    const hi = Math.min(maxEnd, nlen);
    if (lo > hi || start >= nlen) return -1;
    let best = -1;
    for (const sep of seps) {
      let from = start;
      while (from < hi) {
        const idx = text.indexOf(sep, from);
        if (idx < 0 || idx >= hi) break;
        const endPos = idx + sep.length;
        if (endPos >= lo && endPos <= hi) {
          if (endPos > best) best = endPos;
        }
        from = idx + 1;
      }
    }
    return best;
  }

  const n = text.length;
  if (n === 0) return [];
  const ranges: { start: number; end: number }[] = [];
  let start = 0;

  while (start < n) {
    const rest = n - start;
    if (rest <= softMax) {
      ranges.push({ start, end: n });
      break;
    }

    const minEnd = start + softMin;
    const maxEndSoft = start + softMax;
    const maxEndWide = start + widenMax;
    const maxEndHard = start + hardMax;

    let cut = bestEndInRange(start, minEnd, maxEndSoft, THOUGHT_END_SEPS);
    if (cut < 0) {
      cut = bestEndInRange(start, minEnd, maxEndWide, THOUGHT_END_SEPS);
    }
    if (cut < 0) {
      cut = bestEndInRange(start, minEnd, maxEndWide, WEAKER_SEPS);
    }
    if (cut < 0) {
      cut = bestEndInRange(start, start + 40, maxEndWide, THOUGHT_END_SEPS);
    }
    if (cut < 0) {
      cut = bestEndInRange(start, start + 40, maxEndHard, WEAKER_SEPS);
    }
    if (cut < 0) {
      cut = Math.min(n, maxEndHard);
    }
    if (cut <= start) {
      cut = Math.min(n, start + Math.max(40, softMin));
    }

    ranges.push({ start, end: cut });
    start = cut;
  }

  return ranges
    .map(({ start: s, end: e }) => ({
      text: text.slice(s, e),
      startCharIndex: s,
      endCharIndex: e
    }))
    .filter(r => r.text.trim().length > 0);
}

function chunkEvidenceByScanningBreakpoints(
  text: string,
  targets?: ThoughtChunkTargets
): Array<{ text: string; startCharIndex: number; endCharIndex: number }> {
  const t =
    targets ??
    exampleGuidedChunkTargets({
      medianLen: LLMCODE_NO_SAMPLE_CHUNK_STATS.medianLen,
      minLen: LLMCODE_NO_SAMPLE_CHUNK_STATS.minLen,
      maxLen: LLMCODE_NO_SAMPLE_CHUNK_STATS.maxLen
    });
  return chunkEvidenceByScanningBreakpointsWithTargets(text, t);
}

function buildSegmentCells(
  evidence: string,
  bodyRanges: { start: number; end: number }[]
): { start: number; end: number }[] {
  const L = evidence.length;
  if (bodyRanges.length === 0) {
    return L > 0 ? [{ start: 0, end: L }] : [];
  }
  const sorted = [...bodyRanges].sort((a, b) => a.start - b.start);
  const cells: { start: number; end: number }[] = [];
  let cursor = 0;
  for (const br of sorted) {
    const s = Math.max(0, Math.min(br.start, L));
    const e = Math.max(s, Math.min(br.end, L));
    if (cursor < s) {
      cells.push({ start: cursor, end: s });
    }
    if (e > s) {
      cells.push({ start: s, end: e });
    }
    cursor = Math.max(cursor, e);
  }
  if (cursor < L) {
    cells.push({ start: cursor, end: L });
  }
  return cells.filter(c => c.end > c.start);
}

function splitRangeAtThoughtBoundaries(
  evidence: string,
  rangeStart: number,
  rangeEnd: number,
  targets: ThoughtChunkTargets
): Array<{ text: string; startCharIndex: number; endCharIndex: number }> {
  const sub = evidence.slice(rangeStart, rangeEnd);
  const parts = chunkEvidenceByScanningBreakpointsWithTargets(sub, targets);
  return parts.map(p => ({
    text: p.text,
    startCharIndex: rangeStart + p.startCharIndex,
    endCharIndex: rangeStart + p.endCharIndex
  }));
}

/**
 * Group transcript segment cells without splitting inside a segment body; target size from examples.
 */
function chunkEvidenceBySegmentCells(
  evidence: string,
  bodyRanges: { start: number; end: number }[],
  targets: ThoughtChunkTargets
): Array<{ text: string; startCharIndex: number; endCharIndex: number }> {
  const cells = buildSegmentCells(evidence, bodyRanges);
  const out: Array<{ text: string; startCharIndex: number; endCharIndex: number }> = [];
  let i = 0;
  while (i < cells.length) {
    let j = i;
    let chunkStart = cells[i]!.start;
    let chunkEnd = cells[i]!.end;
    let len = chunkEnd - chunkStart;

    while (j + 1 < cells.length) {
      const next = cells[j + 1]!;
      const nextLen = next.end - next.start;
      if (len + nextLen > targets.softMax && len >= targets.softMin) break;
      chunkEnd = next.end;
      len += nextLen;
      j++;
      if (len >= targets.softMax) break;
    }

    if (len > targets.hardMax) {
      out.push(...splitRangeAtThoughtBoundaries(evidence, chunkStart, chunkEnd, targets));
      i = j + 1;
      continue;
    }

    out.push({
      text: evidence.slice(chunkStart, chunkEnd),
      startCharIndex: chunkStart,
      endCharIndex: chunkEnd
    });
    i = j + 1;
  }

  return out.filter(r => r.text.trim().length > 0);
}

function isMidWordBoundary(evidence: string, b: number): boolean {
  if (b <= 0 || b >= evidence.length) return false;
  const before = evidence[b - 1]!;
  const after = evidence[b]!;
  return /[\p{L}\p{N}]/u.test(before) && /[\p{L}\p{N}]/u.test(after);
}

/** Merge adjacent LLM chunks when the join cuts a word; re-split with thought-first rules. */
function repairLlmChunkBoundaries(
  evidence: string,
  pieces: Array<{ text: string; startCharIndex: number; endCharIndex: number }>,
  targets: ThoughtChunkTargets
): Array<{ text: string; startCharIndex: number; endCharIndex: number }> {
  type R = { s: number; e: number };
  let ranges: R[] = pieces.map(p => ({ s: p.startCharIndex, e: p.endCharIndex }));
  let guard = 0;
  while (guard++ < pieces.length * 4) {
    let changed = false;
    for (let i = 0; i < ranges.length - 1; i++) {
      const b = ranges[i]!.e;
      if (b !== ranges[i + 1]!.s) {
        return pieces;
      }
      if (!isMidWordBoundary(evidence, b)) continue;
      const mergedStart = ranges[i]!.s;
      const mergedEnd = ranges[i + 1]!.e;
      const sub = evidence.slice(mergedStart, mergedEnd);
      const inner = chunkEvidenceByScanningBreakpointsWithTargets(sub, targets);
      if (inner.length <= 1) {
        const mid = Math.floor(sub.length / 2);
        let sp = sub.lastIndexOf(" ", mid + 80);
        if (sp < Math.max(20, mid - 120)) {
          sp = sub.indexOf(" ", mid);
        }
        if (sp <= 0 || sp >= sub.length - 1) {
          continue;
        }
        const cut = mergedStart + sp + 1;
        const left = { s: mergedStart, e: cut };
        const right = { s: cut, e: mergedEnd };
        ranges.splice(i, 2, left, right);
        changed = true;
        break;
      }
      const nextRanges: R[] = inner.map(p => ({
        s: mergedStart + p.startCharIndex,
        e: mergedStart + p.endCharIndex
      }));
      ranges.splice(i, 2, ...nextRanges);
      changed = true;
      break;
    }
    if (!changed) break;
  }
  return ranges.map(r => ({
    text: evidence.slice(r.s, r.e),
    startCharIndex: r.s,
    endCharIndex: r.e
  }));
}

function chunkEvidenceParagraphsWithOffsets(
  text: string
): Array<{ text: string; startCharIndex: number | null; endCharIndex: number | null }> {
  const paras = text.split(/\n\s*\n/).map(p => p.trim()).filter(Boolean);
  const parts = paras.length > 0 ? paras : text.trim() ? [text.trim()] : [];
  const out: Array<{
    text: string;
    startCharIndex: number | null;
    endCharIndex: number | null;
  }> = [];
  let cursor = 0;
  for (const ch of parts) {
    const idx = text.indexOf(ch, cursor);
    if (idx >= 0) {
      out.push({
        text: ch,
        startCharIndex: idx,
        endCharIndex: idx + ch.length
      });
      cursor = idx + ch.length;
    } else {
      out.push({ text: ch, startCharIndex: null, endCharIndex: null });
    }
  }
  return out;
}

/**
 * Consume model-produced chunk strings in order; extend trailing tail with paragraph splits if needed.
 */
function locateOrderedChunksInEvidence(
  evidence: string,
  chunkTexts: string[]
): Array<{ text: string; startCharIndex: number | null; endCharIndex: number | null }> | null {
  let cursor = 0;
  const out: Array<{
    text: string;
    startCharIndex: number | null;
    endCharIndex: number | null;
  }> = [];
  for (const raw of chunkTexts) {
    const t = raw.trim();
    if (!t) continue;
    const idx = evidence.indexOf(t, cursor);
    if (idx < 0) return null;
    if (idx > cursor) {
      const between = evidence.slice(cursor, idx);
      if (between.trim()) return null;
    }
    out.push({
      text: t,
      startCharIndex: idx,
      endCharIndex: idx + t.length
    });
    cursor = idx + t.length;
  }
  if (cursor < evidence.length) {
    const tail = evidence.slice(cursor);
    if (tail.trim()) {
      out.push(...chunkEvidenceParagraphsWithOffsets(tail).map(p => {
        if (p.startCharIndex != null && p.endCharIndex != null) {
          return {
            text: p.text,
            startCharIndex: cursor + p.startCharIndex,
            endCharIndex: cursor + p.endCharIndex
          };
        }
        return p;
      }));
    }
  }
  return out;
}

async function segmentEvidenceWithExampleGuidedLlm(params: {
  evidence: string;
  examples: { text: string }[];
  stats: { medianLen: number; minLen: number; maxLen: number; count: number };
  openaiClient: unknown | null;
  googleApiKey: string | undefined;
  model: string;
  linkSignal?: AbortSignal;
}): Promise<string[] | null> {
  const { evidence, examples, stats, openaiClient, googleApiKey, model, linkSignal } =
    params;
  if (examples.length === 0 || evidence.length > SEGMENTATION_MAX_EVIDENCE_CHARS) {
    return null;
  }
  if (!isWorkflowLlmConfigured(openaiClient, googleApiKey, model)) return null;
  const exampleBlock = examples
    .map(e => e.text.trim())
    .filter(Boolean)
    .slice(0, 12)
    .map((t, i) => `### Reference chunk ${i + 1}\n${t.length > 3200 ? `${t.slice(0, 3200)}…` : t}`)
    .join("\n\n");
  const L = evidence.length;
  const M = stats.medianLen;
  const approxChunks = Math.max(2, Math.min(120, Math.ceil(L / Math.max(M * 1.1, 80))));
  const system = "You output ONLY valid JSON, no markdown fences.";
  const lb = budgetForTask("llmcode_batch");
  const user = `You split qualitative evidence into coding chunks. The REFERENCE CHUNKS are real examples: match their *scale* (typical chunk length), but never sacrifice complete thoughts or sentences.

CODEBOOK_SAMPLE_STATS (characters, from the same reference chunks):
- count: ${stats.count}
- median length: ${M} (shortest sample: ${stats.minLen}, longest: ${stats.maxLen})
- this evidence length: ${L}
- aim for on the order of ${approxChunks} chunks (ballpark L ÷ median sample length), NOT one giant string, unless L is within ~2× of the median sample length — but chunk count is secondary to clean boundaries.

${exampleBlock}

EVIDENCE (split only this text):

${evidence}

Return ONLY JSON of the form:
{ "chunks": string[] }

Rules (priority order):
1) COHESION (highest): Each chunk must be a complete thought or complete sentence(s). Never break mid-sentence or mid-word. End chunks after sentence-ending punctuation (. ? ! …), after a full speaker line / paragraph break (\\n\\n or line breaks in dialogue), or after a clear clause boundary (; —) when the next part is a new idea. If respecting this makes a chunk longer or shorter than the reference median, that is correct.
2) COVERAGE: Every element must be copied verbatim from EVIDENCE (exact contiguous substring). Chunks in order, covering all of EVIDENCE with no gaps and no skipped non-whitespace.
3) SCALE: Where compatible with (1), prefer lengths in the same ballpark as the reference chunks (order of magnitude of median ${M} chars; stay within roughly ${stats.minLen}–${stats.maxLen} when a natural boundary exists nearby).`;
  let raw = "";
  try {
    raw = await runWithLlmTimeout(
      llmcodeLlmTimeoutMs(),
      "LLMCode segmentation",
      signal =>
        chatCompletionWorkflow({
          openaiClient,
          googleApiKey,
          model,
          system,
          user,
          maxTokens: Math.max(lb.maxTokens, 4096),
          temperature: Math.min(lb.temperature, 0.12),
          signal
        }),
      linkSignal ? { linkSignal } : undefined
    );
  } catch {
    return null;
  }
  const parsed = parseJsonFromModel(raw) as { chunks?: unknown } | null;
  if (!parsed || !Array.isArray(parsed.chunks)) return null;
  const texts = parsed.chunks.filter((x): x is string => typeof x === "string" && x.trim().length > 0);
  return texts.length > 0 ? texts : null;
}

function normalizeTranscriptNewlines(s: string): string {
  return s.replace(/\r\n/g, "\n");
}

/**
 * Map each segment body to [start,end) offsets in reconstructed transcript `full`
 * (same rules as web `segmentBodyRangesInFull`).
 */
function segmentBodyRangesInFull(
  segments: { speakerLabel: string | null; redactedText: string }[],
  full: string
): { start: number; end: number }[] {
  const ranges: { start: number; end: number }[] = [];
  let i = 0;
  const normFull = normalizeTranscriptNewlines(full);
  for (let j = 0; j < segments.length; j++) {
    const seg = segments[j]!;
    const prefix = seg.speakerLabel ? `${seg.speakerLabel}: ` : "";
    if (prefix) {
      if (!normFull.startsWith(prefix, i)) {
        return [];
      }
      i += prefix.length;
    }
    const body = normalizeTranscriptNewlines(seg.redactedText);
    if (!normFull.startsWith(body, i)) {
      return [];
    }
    ranges.push({ start: i, end: i + body.length });
    i += body.length;
    if (j < segments.length - 1) {
      if (normFull[i] === "\n") {
        i += 1;
      } else {
        return [];
      }
    }
  }
  if (i !== normFull.length) {
    return [];
  }
  return ranges;
}

function resolveChunkSpeakerMeta(
  bodyRanges: { start: number; end: number }[],
  segmentRows: { id: string; speakerLabel: string | null }[],
  chunkStart: number | null,
  chunkEnd: number | null
): { transcriptSegmentId: string | null; speakerSummary: string | null } {
  if (
    chunkStart == null ||
    chunkEnd == null ||
    chunkStart >= chunkEnd ||
    bodyRanges.length !== segmentRows.length ||
    bodyRanges.length === 0
  ) {
    return { transcriptSegmentId: null, speakerSummary: null };
  }
  const overlappingIndices: number[] = [];
  for (let i = 0; i < bodyRanges.length; i++) {
    const br = bodyRanges[i]!;
    if (chunkEnd > br.start && chunkStart < br.end) {
      overlappingIndices.push(i);
    }
  }
  if (overlappingIndices.length === 0) {
    return { transcriptSegmentId: null, speakerSummary: null };
  }
  const labelsOrdered: string[] = [];
  const seen = new Set<string>();
  for (const idx of overlappingIndices) {
    const lab = segmentRows[idx]!.speakerLabel?.trim();
    if (lab) {
      if (!seen.has(lab)) {
        seen.add(lab);
        labelsOrdered.push(lab);
      }
    }
  }
  const unlabeled = overlappingIndices.some(
    i => !segmentRows[i]!.speakerLabel?.trim()
  );
  let speakerSummary: string | null = null;
  if (labelsOrdered.length > 0) {
    speakerSummary = labelsOrdered.join(" · ");
  } else if (unlabeled) {
    speakerSummary = "Unlabeled";
  }
  let transcriptSegmentId: string | null = null;
  if (overlappingIndices.length === 1) {
    const i = overlappingIndices[0]!;
    const br = bodyRanges[i]!;
    if (chunkStart >= br.start && chunkEnd <= br.end) {
      transcriptSegmentId = segmentRows[i]!.id;
    }
  }
  return { transcriptSegmentId, speakerSummary };
}

async function loadTranscriptAlignmentForInterview(
  prisma: PrismaClient,
  interviewId: string
): Promise<{
  fullText: string;
  bodyRanges: { start: number; end: number }[];
  segments: { id: string; speakerLabel: string | null }[];
} | null> {
  const row = await prisma.interview.findUnique({
    where: { id: interviewId },
    include: {
      transcripts: {
        orderBy: { createdAt: "desc" },
        take: 1,
        include: {
          segments: { orderBy: { sequenceIndex: "asc" } }
        }
      }
    }
  });
  const t = row?.transcripts[0];
  const segs = t?.segments ?? [];
  if (!t || segs.length === 0) return null;
  const fullText = normalizeTranscriptNewlines(t.redactedText);
  const bodyRanges = segmentBodyRangesInFull(
    segs.map(s => ({
      speakerLabel: s.speakerLabel,
      redactedText: normalizeTranscriptNewlines(s.redactedText)
    })),
    fullText
  );
  if (bodyRanges.length !== segs.length) return null;
  return {
    fullText,
    bodyRanges,
    segments: segs.map(s => ({ id: s.id, speakerLabel: s.speakerLabel }))
  };
}

function detectChunkLanguage(text: string): "hu" | "en" {
  const t = text.toLowerCase();
  if (!t.trim()) return "en";
  if (/[áéíóöőúüű]/.test(t)) return "hu";
  const huWords = new Set([
    "és",
    "vagy",
    "hogy",
    "nem",
    "igen",
    "mert",
    "volt",
    "van",
    "egy",
    "aki",
    "ami",
    "mint",
    "ez",
    "az",
    "de",
    "ha",
    "akkor"
  ]);
  const enWords = new Set([
    "the",
    "and",
    "or",
    "that",
    "not",
    "yes",
    "because",
    "was",
    "is",
    "a",
    "an",
    "who",
    "which",
    "as",
    "this",
    "but",
    "if",
    "then"
  ]);
  const tokens = t.match(/\b[a-z]{2,}\b/g) ?? [];
  let huHits = 0;
  let enHits = 0;
  for (const tok of tokens) {
    if (huWords.has(tok)) huHits++;
    if (enWords.has(tok)) enHits++;
  }
  if (huHits >= 5 && huHits >= enHits * 2) return "hu";
  return "en";
}

/**
 * LLMCode-style: per-chunk code assignment; persist AnalysisChunk, Code, ChunkCodeAssignment.
 */
export async function runLlmcodeProcessor(params: {
  prisma: PrismaClient;
  openaiClient: unknown | null;
  googleApiKey: string | undefined;
  model: string;
  projectId: string;
  jobId: string;
  workflowNodeId: string;
  interviewIds: string[];
  evidenceText: string;
  data: LlmcodeNodeData;
  preferredLanguage?: "hu" | "en";
  /** When aborted, in-flight LLMCode HTTP calls stop cooperatively. */
  linkSignal?: AbortSignal;
}): Promise<{
  text: string;
  interviewIds: string[];
  highlightIds?: string[];
  preview?: LlmcodeRunPreview;
}> {
  const {
    prisma,
    openaiClient,
    googleApiKey,
    model,
    projectId,
    jobId,
    workflowNodeId,
    interviewIds,
    evidenceText,
    data,
    preferredLanguage,
    linkSignal
  } = params;

  const evidenceForChunking = normalizeTranscriptNewlines(evidenceText);

  const adherence = normalizeLlmcodeAdherence(data);

  const codebook = normalizeCodebook(data);
  if (!isWorkflowLlmConfigured(openaiClient, googleApiKey, model)) {
    return {
      text: evidenceForChunking + "\n\n(LLMCode: no LLM configured.)",
      interviewIds,
      preview: {
        modelId: model,
        codebookAdherence: adherence,
        segmentation: "paragraphs",
        chunks: []
      }
    };
  }

  let interviewId = interviewIds[0] ?? "";
  if (!interviewId) {
    const existingSynthetic = await prisma.interview.findFirst({
      where: {
        projectId,
        title: LLMCODE_SYNTHETIC_INTERVIEW_TITLE
      },
      select: { id: true },
      orderBy: { createdAt: "desc" }
    });
    if (existingSynthetic?.id) {
      interviewId = existingSynthetic.id;
    } else {
      const createdSynthetic = await prisma.interview.create({
        data: {
          projectId,
          title: LLMCODE_SYNTHETIC_INTERVIEW_TITLE,
          status: "synthetic"
        },
        select: { id: true }
      });
      interviewId = createdSynthetic.id;
    }
  }

  const fallbackInterviewIds =
    interviewIds.length > 0 ? [...new Set(interviewIds)] : [interviewId];

  let sessionBlocks = parseLlmcodeSessionBlocks(evidenceForChunking, fallbackInterviewIds);
  if (sessionBlocks.length === 0) {
    sessionBlocks = [{ interviewId, body: evidenceForChunking.trim() }];
  } else if (interviewIds.length > 1 && sessionBlocks.length === 1) {
    console.warn(
      "[llmcode] Multiple sessions wired but evidence has only one '## Session' section; all chunks use that session."
    );
  }
  const multiSession = sessionBlocks.length > 1;

  let transcriptAlignment: Awaited<
    ReturnType<typeof loadTranscriptAlignmentForInterview>
  > | null = null;
  if (!multiSession && sessionBlocks.length === 1) {
    const only = sessionBlocks[0]!;
    if (
      fallbackInterviewIds.length === 1 &&
      fallbackInterviewIds[0] === only.interviewId
    ) {
      const loaded = await loadTranscriptAlignmentForInterview(prisma, only.interviewId);
      if (loaded && only.body.trimEnd() === loaded.fullText.trimEnd()) {
        transcriptAlignment = loaded;
      }
    }
  }

  const selectedCodebookId =
    typeof data.codebookId === "string" && data.codebookId.trim()
      ? data.codebookId.trim()
      : "";
  let codeRows: { id: string; label: string }[] = [];
  let codebookExamples: {
    text: string;
    codes: { label: string; confidence?: number | null }[];
    notes?: string | null;
  }[] = [];

  if (selectedCodebookId) {
    const cb = await prisma.codebook.findFirst({
      where: { id: selectedCodebookId, projectId },
      include: {
        codes: { orderBy: [{ sortOrder: "asc" }, { label: "asc" }] },
        sampleChunks: {
          orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
          include: {
            codeLinks: {
              include: { code: { select: { label: true } } }
            }
          }
        }
      }
    });
    if (cb) {
      codeRows = cb.codes.map(c => ({ id: c.id, label: c.label }));
      codebookExamples = cb.sampleChunks.map(ex => ({
        text: ex.text,
        notes: ex.notes,
        codes: ex.codeLinks.map(l => ({
          label: l.code.label,
          confidence: l.confidence
        }))
      }));
    }
  }

  const exStatsForTargets =
    codebookExamples.length > 0
      ? exampleChunkCharStats(codebookExamples)
      : {
          medianLen: LLMCODE_NO_SAMPLE_CHUNK_STATS.medianLen,
          minLen: LLMCODE_NO_SAMPLE_CHUNK_STATS.minLen,
          maxLen: LLMCODE_NO_SAMPLE_CHUNK_STATS.maxLen,
          count: 0
        };
  const chunkTargets = exampleGuidedChunkTargets(exStatsForTargets);

  async function segmentEvidenceForBlock(
    blockEvidence: string,
    align: typeof transcriptAlignment
  ): Promise<{
    pieces: Array<{
      text: string;
      startCharIndex: number | null;
      endCharIndex: number | null;
    }>;
    seg: LlmcodeRunPreview["segmentation"];
  }> {
    let rawChunkPieces = chunkEvidenceParagraphsWithOffsets(blockEvidence);
    let seg: LlmcodeRunPreview["segmentation"] = "paragraphs";
    if (align) {
      rawChunkPieces = chunkEvidenceBySegmentCells(
        blockEvidence,
        align.bodyRanges,
        chunkTargets
      );
      seg = "segment-aware";
    } else if (codebookExamples.length > 0) {
      const exStats = exStatsForTargets;
      let usedValidatedLlm = false;
      let attemptedLlm = false;
      const segTexts = await segmentEvidenceWithExampleGuidedLlm({
        evidence: blockEvidence,
        examples: codebookExamples,
        stats: exStats,
        openaiClient,
        googleApiKey,
        model,
        linkSignal
      });
      if (segTexts) {
        attemptedLlm = true;
        const located = locateOrderedChunksInEvidence(blockEvidence, segTexts);
        const allIndexed =
          located &&
          located.length > 0 &&
          located.every(x => x.startCharIndex != null && x.endCharIndex != null);
        const indexedPieces = allIndexed
          ? (located as Array<{
              text: string;
              startCharIndex: number;
              endCharIndex: number;
            }>)
          : null;
        const repaired = indexedPieces
          ? repairLlmChunkBoundaries(blockEvidence, indexedPieces, chunkTargets)
          : null;
        const candidate = repaired ?? located;
        const candidateLengths = (candidate ?? []).map(x => x.text.length);
        if (
          candidate &&
          candidate.length > 0 &&
          chunkingMatchesExampleScale(
            blockEvidence.length,
            candidateLengths,
            exStats.medianLen
          )
        ) {
          rawChunkPieces = candidate;
          seg = "example-guided-llm";
          usedValidatedLlm = true;
        }
      }
      if (!usedValidatedLlm) {
        rawChunkPieces = chunkEvidenceByScanningBreakpoints(blockEvidence, chunkTargets);
        seg = attemptedLlm ? "example-guided-fallback" : "example-sized";
      }
    } else {
      rawChunkPieces = chunkEvidenceByScanningBreakpoints(blockEvidence, chunkTargets);
      seg = "thought-bounded";
    }
    return { pieces: rawChunkPieces, seg };
  }

  const interviewIdsToReset = [...new Set(sessionBlocks.map(b => b.interviewId))];
  await prisma.analysisChunk.deleteMany({
    where: {
      projectId,
      workflowNodeId,
      interviewId: { in: interviewIdsToReset }
    }
  });

  if (codeRows.length === 0) {
    for (let i = 0; i < codebook.length; i++) {
      const c = codebook[i]!;
      const label = typeof c.label === "string" ? c.label.trim() : `code_${i}`;
      const labelNorm = (label || `code_${i}`).trim().toLowerCase();
      const existing = await prisma.code.findFirst({
        where: {
          projectId,
          codebookId: null,
          label: {
            equals: labelNorm,
            mode: "insensitive"
          }
        }
      });
      const row = existing
        ? await prisma.code.update({
            where: { id: existing.id },
            data: {
              description:
                typeof c.description === "string" ? c.description : existing.description,
              sortOrder: i
            }
          })
        : await prisma.code.create({
            data: {
              projectId,
              codebookId: null,
              label: label || `code_${i}`,
              description: typeof c.description === "string" ? c.description : null,
              sortOrder: i,
              sourceSynthesisJobId: jobId
            }
          });
      codeRows.push({ id: row.id, label: row.label });
    }
  }

  // Deduplicate by case-insensitive label in case DB already contains collisions from older runs.
  const dedupedCodeRows: { id: string; label: string }[] = [];
  const seenLabels = new Set<string>();
  for (const row of codeRows) {
    const k = row.label.trim().toLowerCase();
    if (!k || seenLabels.has(k)) continue;
    seenLabels.add(k);
    dedupedCodeRows.push(row);
  }

  const codeIdByLabel = new Map(
    dedupedCodeRows.map(r => [r.label.toLowerCase(), r.id])
  );

  // IMPORTANT: Do not force-create or promote a "General" tag for LLMCode.
  // "General" is reserved for human coders; LLMCode hybrid/free should create specific new codes.
  // If a "General" code exists in the DB, we keep it in the lookup map but it is excluded from the LLM palette below.

  const examplesBlockFull = renderExampleChunks(codebookExamples);
  let segmentation: LlmcodeRunPreview["segmentation"] = multiSession ? "multi-session" : "paragraphs";
  const prepared: LlmcodePreparedChunk[] = [];
  let globalCi = 0;

  for (let sx = 0; sx < sessionBlocks.length; sx++) {
    const sb = sessionBlocks[sx]!;
    const blockInterviewId = sb.interviewId;
    const blockEvidence = normalizeTranscriptNewlines(sb.body);
    const alignThis = !multiSession ? transcriptAlignment : null;
    const { pieces, seg } = await segmentEvidenceForBlock(blockEvidence, alignThis);
    if (!multiSession) {
      segmentation = seg;
    }

    const uniqueChunks: Array<{
      text: string;
      startCharIndex: number | null;
      endCharIndex: number | null;
    }> = [];
    const seenChunkTexts = new Set<string>();
    for (const ch of pieces) {
      const k = normalizeChunkTextForDedup(ch.text);
      if (!k || seenChunkTexts.has(k)) continue;
      seenChunkTexts.add(k);
      uniqueChunks.push(ch);
    }

    for (let i = 0; i < uniqueChunks.length; i++) {
      const chunkCandidate = uniqueChunks[i]!;
      const chunkText = chunkCandidate.text;
      const stableQuoteId = buildStableQuoteId({
        projectId,
        interviewId: blockInterviewId,
        workflowNodeId,
        sequenceIndex: globalCi,
        text: chunkText
      });
      const speakerMeta =
        alignThis &&
        chunkCandidate.startCharIndex != null &&
        chunkCandidate.endCharIndex != null
          ? resolveChunkSpeakerMeta(
              alignThis.bodyRanges,
              alignThis.segments,
              chunkCandidate.startCharIndex,
              chunkCandidate.endCharIndex
            )
          : { transcriptSegmentId: null, speakerSummary: null };
      const existingChunk = await prisma.analysisChunk.findFirst({
        where: {
          projectId,
          interviewId: blockInterviewId,
          text: chunkText
        },
        orderBy: { createdAt: "asc" },
        select: { id: true }
      });
      const chunkRow = existingChunk
        ? await prisma.analysisChunk.update({
            where: { id: existingChunk.id },
            data: {
              sequenceIndex: globalCi,
              stableQuoteId,
              startCharIndex: chunkCandidate.startCharIndex,
              endCharIndex: chunkCandidate.endCharIndex,
              pipelineType: "workflow-llmcode",
              sourceRecordId: blockInterviewId,
              method: "llmcode",
              sourceSynthesisJobId: jobId,
              workflowNodeId,
              transcriptSegmentId: speakerMeta.transcriptSegmentId,
              speakerSummary: speakerMeta.speakerSummary
            },
            select: { id: true }
          })
        : await prisma.analysisChunk.create({
            data: {
              projectId,
              interviewId: blockInterviewId,
              text: chunkText,
              sequenceIndex: globalCi,
              stableQuoteId,
              startCharIndex: chunkCandidate.startCharIndex,
              endCharIndex: chunkCandidate.endCharIndex,
              pipelineType: "workflow-llmcode",
              sourceRecordId: blockInterviewId,
              method: "llmcode",
              sourceSynthesisJobId: jobId,
              workflowNodeId,
              transcriptSegmentId: speakerMeta.transcriptSegmentId,
              speakerSummary: speakerMeta.speakerSummary
            },
            select: { id: true }
          });
      prepared.push({
        ci: globalCi,
        chunkText,
        chunkRowId: chunkRow.id,
        chunkCandidate
      });
      globalCi++;
    }
  }

  const codingBatches = buildLlmcodeCodingBatches(prepared);
  const lb = budgetForTask("llmcode_batch");
  const codeByChunkIndex = new Map<
    number,
    { entries: { label: string; confidence: number | null }[]; assignmentRaw: string }
  >();

  for (let bi = 0; bi < codingBatches.length; bi++) {
    if (bi > 0 && isGeminiModel(effectiveWorkflowModelId(model))) {
      await sleepMs(4300);
    }
    const batch = codingBatches[bi]!;
    console.info(
      `[llmcode] coding batch ${bi + 1}/${codingBatches.length} (chunks in batch=${batch.length} adherence=${adherence})`
    );
    const expectedCis = batch.map(p => p.ci);
    const batchLang = preferredLanguage ?? detectChunkLanguage(batch[0]!.chunkText);
    const languageRule =
      batchLang === "hu"
        ? "Hard requirement: use Hungarian where you explain; keep quoted transcript text exactly as given."
        : "Hard requirement: use English where you explain; keep quoted transcript text exactly as given.";
    const useLine = useLlmcodeLineProtocolOutput();
    const paletteRowsForPrompt = dedupedCodeRows.filter(r => !isGeneralLabel(r.label));
    const seedLabelsForUserPrompt = paletteRowsForPrompt.map(r => r.label);
    const paletteN = paletteRowsForPrompt.length;
    const sys = buildLlmcodeCodingSystemPrompt({
      adherence,
      dedupedCodeRows: paletteRowsForPrompt,
      languageRule,
      useLine
    });
    const user = buildLlmcodeBatchUserPrompt(
      batch,
      examplesBlockFull,
      bi === 0,
      {
        adherence,
        paletteN,
        seedLabelsForUserPrompt: seedLabelsForUserPrompt
      }
    );
    const maxTok = Math.min(Math.max(lb.maxTokens, 1200), 180 + batch.length * 200);
    const codingTemperature = Math.min(
      adherence === "strict"
        ? lb.temperature
        : adherence === "free"
          ? Math.min(0.42, lb.temperature + 0.14)
          : Math.min(0.38, lb.temperature + 0.1),
      0.3
    );
    let raw = "";
    try {
      raw = await runWithLlmTimeout(
        llmcodeLlmTimeoutMs(),
        "LLMCode batch",
        signal =>
          chatCompletionWorkflow({
            openaiClient,
            googleApiKey,
            model,
            system: sys,
            user,
            maxTokens: maxTok,
            temperature: codingTemperature,
            signal,
            ...(useLine
              ? { jobType: "llmcode_batch", step: `batch_${bi}_line` }
              : {
                  outputContract: {
                    kind: "json_schema",
                    schemaName: "LlmcodeBatchOutput",
                    schema: llmcodeBatchJsonSchema
                  },
                  jobType: "llmcode_batch",
                  step: `batch_${bi}_json`
                })
          }),
        linkSignal ? { linkSignal } : undefined
      );
    } catch (e) {
      console.warn("[llmcode] batch failed", e);
      raw = "";
    }
    const lineOrJson: "line" | "json" = useLine ? "line" : "json";
    let byIndex = parseLlmcodeBatchMixed(raw, expectedCis, lineOrJson);
    if (raw.trim().length > 0 && expectedCis.length > 0) {
      let withCodes = 0;
      for (const ci of expectedCis) {
        const e = byIndex.get(ci);
        if (e && e.length > 0) withCodes++;
      }
      if (withCodes === 0) {
        const repaired = await repairLlmcodeBatchJson({
          raw,
          expectedCis,
          allowedLabels: dedupedCodeRows.map(r => r.label),
          adherence,
          openaiClient,
          googleApiKey,
          linkSignal
        });
        if (repaired && repaired.trim()) {
          const repairedMap = parseLlmcodeBatchMixed(repaired, expectedCis, lineOrJson);
          let repairedWithCodes = 0;
          for (const ci of expectedCis) {
            const e = repairedMap.get(ci);
            if (e && e.length > 0) repairedWithCodes++;
          }
          if (repairedWithCodes > 0) {
            raw = repaired;
            byIndex = repairedMap;
            console.info(
              `[llmcode] batch repaired via json_repair model=${resolveLlmModelForTask("json_repair")} chunks=${expectedCis.length}`
            );
          }
        }
      }
    }
    if (raw.trim().length > 0 && expectedCis.length > 0) {
      let withCodes = 0;
      for (const ci of expectedCis) {
        const e = byIndex.get(ci);
        if (e && e.length > 0) withCodes++;
      }
      if (withCodes === 0) {
        console.warn(
          "[llmcode] batch JSON parsed but no codes for any chunk; allowed labels:",
          dedupedCodeRows.map(r => r.label).join(", "),
          "raw head:",
          raw.slice(0, 900)
        );
      }
    }

    const seedModeForRetry =
      adherence !== "strict" &&
      paletteN > 0 &&
      paletteN <= LLMCODE_SMALL_SEED_THRESHOLD &&
      seedLabelsForUserPrompt.length > 0;
    if (seedModeForRetry && expectedCis.length >= 2) {
      const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
      const seedKeys = new Set(seedLabelsForUserPrompt.map(norm));
      let soleSeedLabelKey: string | null = null;
      let collapsed = true;
      for (const ci of expectedCis) {
        const entries = byIndex.get(ci) ?? [];
        if (entries.length !== 1) {
          collapsed = false;
          break;
        }
        const k = norm(entries[0]!.label);
        if (!seedKeys.has(k)) {
          collapsed = false;
          break;
        }
        if (soleSeedLabelKey == null) soleSeedLabelKey = k;
        else if (soleSeedLabelKey !== k) {
          collapsed = false;
          break;
        }
      }

      if (collapsed && soleSeedLabelKey) {
        const soleSeedLabel = seedLabelsForUserPrompt.find(
          l => norm(l) === soleSeedLabelKey
        );
        if (soleSeedLabel) {
          const retryUser =
            `${user}\n\n` +
            `RETRY GUIDANCE: The prior output over-used the seed label "${soleSeedLabel}". ` +
            `Do not collapse all chunks into that label. Reuse it only when it is truly the best fit; ` +
            `otherwise create new concise thematic labels for distinct themes.`;
          try {
            const retryRaw = await runWithLlmTimeout(
              llmcodeLlmTimeoutMs(),
              "LLMCode batch retry (seed collapse)",
              signal =>
                chatCompletionWorkflow({
                  openaiClient,
                  googleApiKey,
                  model,
                  system: sys,
                  user: retryUser,
                  maxTokens: maxTok,
                  temperature: codingTemperature,
                  signal,
                  ...(useLine
                    ? { jobType: "llmcode_batch", step: `batch_${bi}_line_retry` }
                    : {
                        outputContract: {
                          kind: "json_schema",
                          schemaName: "LlmcodeBatchOutput",
                          schema: llmcodeBatchJsonSchema
                        },
                        jobType: "llmcode_batch",
                        step: `batch_${bi}_json_retry`
                      })
                }),
              linkSignal ? { linkSignal } : undefined
            );

            const retryMap = parseLlmcodeBatchMixed(retryRaw, expectedCis, lineOrJson);
            let retryWithCodes = 0;
            for (const ci of expectedCis) {
              const e = retryMap.get(ci);
              if (e && e.length > 0) retryWithCodes++;
            }
            if (retryWithCodes > 0) {
              raw = retryRaw;
              byIndex = retryMap;
              console.info(
                `[llmcode] seed-collapse retry applied chunks=${expectedCis.length} seed="${soleSeedLabel}"`
              );
            }
          } catch (e) {
            console.warn("[llmcode] seed-collapse retry failed", e);
          }
        }
      }
    }

    const rawSnippet = raw.length > 0 ? raw.slice(0, 2500) : "";
    for (const ci of expectedCis) {
      codeByChunkIndex.set(ci, {
        entries: byIndex.get(ci) ?? [],
        assignmentRaw: rawSnippet
      });
    }
  }

  const prismaCodebookIdForNewCodes = selectedCodebookId ? selectedCodebookId : null;
  if (adherence !== "strict") {
    const labelsFromModel: string[] = [];
    for (const p of prepared) {
      const got = codeByChunkIndex.get(p.ci);
      for (const e of got?.entries ?? []) {
        const t = e.label.trim();
        if (!t) continue;
        if (isGeneralLabel(t)) continue;
        labelsFromModel.push(t);
      }
    }
    await ensureLlmcodeLabelsExistAsCodes({
      prisma,
      projectId,
      codebookId: prismaCodebookIdForNewCodes,
      jobId,
      labels: labelsFromModel,
      codeIdByLabel,
      dedupedCodeRows
    });
  }

  async function recoverMissingCodesForChunk(params: {
    chunkText: string;
    languageRule: string;
    model: string;
    adherence: LlmcodeCodebookAdherence;
    paletteRowsForPrompt: { id: string; label: string }[];
  }): Promise<{ label: string; confidence: number | null }[]> {
    // Only used when the batch output produced no resolvable codes for a chunk.
    // Must use the SAME output contract as the main coding batch (JSON vs line), otherwise
    // parseLlmcodeAssignmentsProtocol sees no BEGIN_ASSIGNMENTS and returns nothing.
    const { chunkText, languageRule, model, adherence, paletteRowsForPrompt } = params;
    const useLineRecover = useLlmcodeLineProtocolOutput();
    const sys = buildLlmcodeCodingSystemPrompt({
      adherence,
      dedupedCodeRows: paletteRowsForPrompt,
      languageRule,
      useLine: useLineRecover
    });
    const retryUser =
      `You MUST output at least one code for chunkIndex=0.\n` +
      `Do NOT output the label "General".\n` +
      `If no listed label fits, invent a new specific thematic label (2–6 words).\n\n` +
      `=== chunkIndex=0 ===\n${chunkText.slice(0, Math.min(chunkText.length, 4200))}\n`;
    try {
      const raw = await runWithLlmTimeout(
        llmcodeLlmTimeoutMs(),
        "LLMCode per-chunk recovery",
        signal =>
          chatCompletionWorkflow({
            openaiClient,
            googleApiKey,
            model,
            system: sys,
            user: retryUser,
            maxTokens: useLineRecover ? 220 : 520,
            temperature:
              adherence === "free" ? 0.42 : adherence === "hybrid" ? 0.36 : 0.2,
            signal,
            ...(useLineRecover
              ? {
                  jobType: "llmcode_recover" as const,
                  step: "recover_line" as const
                }
              : {
                  outputContract: {
                    kind: "json_schema",
                    schemaName: "LlmcodeBatchOutput",
                    schema: llmcodeBatchJsonSchema
                  },
                  jobType: "llmcode_recover" as const,
                  step: "recover_json" as const
                })
          }),
        linkSignal ? { linkSignal } : undefined
      );
      const trimmed = raw.trim();
      const primaryProtocol: "json" | "line" = useLineRecover ? "line" : "json";
      let codes = parseLlmcodeBatchMixed(trimmed, [0], primaryProtocol).get(0) ?? [];
      if (codes.length === 0 && !useLineRecover) {
        codes = parseLlmcodeBatchMixed(trimmed, [0], "line").get(0) ?? [];
      }
      if (codes.length === 0) {
        const parsed = parseJsonFromModel(trimmed);
        const arr = extractLlmcodeBatchResultsArray(parsed);
        for (const row of arr ?? []) {
          if (!row || typeof row !== "object") continue;
          const o = row as Record<string, unknown>;
          const c = normalizeCodesField(o.codes ?? o.assignments ?? o.tags);
          if (c.length > 0) {
            codes = c;
            break;
          }
        }
      }
      const good = codes
        .map(e => ({
          label: e.label.trim(),
          confidence: e.confidence
        }))
        .filter(e => e.label.length > 0 && !isGeneralLabel(e.label));
      return good.slice(0, 4);
    } catch {
      return [];
    }
  }

  let summary = "=== LLMCode assignments ===\n";
  const previewChunks: LlmcodeChunkPreviewItem[] = [];
  for (const p of prepared) {
    const { ci, chunkText, chunkRowId } = p;
    const got = codeByChunkIndex.get(ci);
    let entries = (got?.entries ?? []).filter(e => !isGeneralLabel(e.label));

    const appliedSummary: string[] = [];
    for (const { label: lab, confidence } of entries) {
      const id = resolveCodeIdForLabel(lab, codeIdByLabel);
      if (!id) continue;
      await prisma.chunkCodeAssignment.upsert({
        where: {
          chunkId_codeId: { chunkId: chunkRowId, codeId: id }
        },
        create: {
          chunkId: chunkRowId,
          codeId: id,
          source: "model",
          confidence
        },
        update: { confidence }
      });
      appliedSummary.push(
        confidence != null ? `${lab} (${confidence.toFixed(2)})` : lab
      );
    }

    if (appliedSummary.length === 0) {
      // In hybrid/free, "no codes" should trigger creation of a specific new code, not a "General" fallback.
      // In strict mode, keep a minimal fallback by assigning the first palette code if present.
      if (adherence !== "strict") {
        const batchLang = preferredLanguage ?? detectChunkLanguage(chunkText);
        const languageRule =
          batchLang === "hu"
            ? "Hard requirement: use Hungarian where you explain; keep quoted transcript text exactly as given."
            : "Hard requirement: use English where you explain; keep quoted transcript text exactly as given.";
        const paletteRowsForPrompt = dedupedCodeRows.filter(r => !isGeneralLabel(r.label));
        const recovered = await recoverMissingCodesForChunk({
          chunkText,
          languageRule,
          model,
          adherence,
          paletteRowsForPrompt
        });
        if (recovered.length > 0) {
          // Ensure code exists (hybrid/free only).
          await ensureLlmcodeLabelsExistAsCodes({
            prisma,
            projectId,
            codebookId: prismaCodebookIdForNewCodes,
            jobId,
            labels: recovered.map(r => r.label),
            codeIdByLabel,
            dedupedCodeRows
          });
          entries = recovered;
          for (const { label: lab, confidence } of entries) {
            const id = resolveCodeIdForLabel(lab, codeIdByLabel);
            if (!id) continue;
            await prisma.chunkCodeAssignment.upsert({
              where: {
                chunkId_codeId: { chunkId: chunkRowId, codeId: id }
              },
              create: {
                chunkId: chunkRowId,
                codeId: id,
                source: "model-recover",
                confidence
              },
              update: { confidence, source: "model-recover" }
            });
            appliedSummary.push(
              confidence != null ? `${lab} (${confidence.toFixed(2)})` : lab
            );
          }
        } else {
          // Recovery LLM returned nothing or unparseable output — still assign a concrete new code
          // so hybrid/free never leave chunks empty (analysts can rename/merge in the codebook).
          const synthetic = proactiveFallbackCodeLabel(chunkText, ci + 1);
          if (!isGeneralLabel(synthetic)) {
            await ensureLlmcodeLabelsExistAsCodes({
              prisma,
              projectId,
              codebookId: prismaCodebookIdForNewCodes,
              jobId,
              labels: [synthetic],
              codeIdByLabel,
              dedupedCodeRows
            });
            entries = [{ label: synthetic, confidence: null }];
            for (const { label: lab, confidence } of entries) {
              const id = resolveCodeIdForLabel(lab, codeIdByLabel);
              if (!id) continue;
              await prisma.chunkCodeAssignment.upsert({
                where: {
                  chunkId_codeId: { chunkId: chunkRowId, codeId: id }
                },
                create: {
                  chunkId: chunkRowId,
                  codeId: id,
                  source: "model-recover",
                  confidence
                },
                update: { confidence, source: "model-recover" }
              });
              appliedSummary.push(`${lab} (auto)`);
            }
          }
        }
      }

      if (appliedSummary.length === 0) {
        const paletteFallback = dedupedCodeRows.find(r => !isGeneralLabel(r.label))?.id;
        if (adherence === "strict" && paletteFallback) {
          await prisma.chunkCodeAssignment.upsert({
            where: {
              chunkId_codeId: { chunkId: chunkRowId, codeId: paletteFallback }
            },
            create: {
              chunkId: chunkRowId,
              codeId: paletteFallback,
              source: "fallback",
              confidence: null
            },
            update: { source: "fallback" }
          });
          const lab = dedupedCodeRows.find(r => r.id === paletteFallback)?.label ?? "Needs review";
          appliedSummary.push(`${lab} (fallback)`);
        } else {
          console.warn("[llmcode] chunk left uncoded after recovery", { chunkRowId, adherence });
        }
      }
    }

    let previewCodes = entries
      .filter(e => resolveCodeIdForLabel(e.label, codeIdByLabel) != null)
      .map(e => ({ label: e.label, confidence: e.confidence }));
    const ar = got?.assignmentRaw;
    previewChunks.push({
      index: ci,
      text: chunkText,
      codes: previewCodes,
      assignmentRaw: ar && ar.length > 0 ? ar : undefined
    });

    summary += `\nChunk ${ci + 1}: ${appliedSummary.join(", ")}\n`;
  }

  const { isOpenVikingEnabled, syncProjectEvidenceGraph } = await import("./openviking-client.js");
  if (isOpenVikingEnabled()) {
    void syncProjectEvidenceGraph(prisma, projectId).catch(e =>
      console.warn("[openviking] evidence graph sync after llmcode", e)
    );
  }

  return {
    text: `${evidenceForChunking}\n\n${summary}`,
    interviewIds,
    preview: {
      modelId: model,
      codebookAdherence: adherence,
      segmentation,
      chunks: previewChunks
    }
  };
}
