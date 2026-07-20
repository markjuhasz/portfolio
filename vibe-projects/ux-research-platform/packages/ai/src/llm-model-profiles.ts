/**
 * Model-aware **completion** (output) token budgets for this app.
 *
 * ## Where do these numbers come from?
 *
 * They are **maintained in this repository**, not fetched live from Google, Ollama, or Groq.
 * Where a vendor publishes an explicit **output token limit** (e.g. Gemini API model tables), the
 * **cap** matches that figure. **Recommended** defaults stay lower and scale by workflow task so
 * typical prompts still leave headroom for system text, JSON schema overhead, and tokenizer mismatch.
 *
 * **Gemini (Developer API):** e.g. **Gemini 3.1** model pages on [Google AI for Developers](https://ai.google.dev/gemini-api/docs/models/gemini)
 * list **input** and **output** token limits per model (e.g. 1,048,576 in / 65,536 out for
 * `gemini-3.1-flash-lite`). We align **caps** to those published maxima where applicable, then
 * scale **recommendations by workflow task** (short JSON vs long narrative).
 *
 * **Gemma 4 (Ollama `gemma4:*`, not `gemma3`):** The `gemma4` tag is Google DeepMind **Gemma 4**
 * on Ollama ([library](https://www.ollama.com/library/gemma4), [overview](https://deepmind.google/models/gemma/gemma-4)).
 * Ollama documents **context length** (128K for E2B/E4B-class builds, 256K for 26B/31B), not a
 * separate max-completion row; we use a high completion **cap** still well below total context.
 *
 * **Qwen 3.5 / 3.6 (Ollama `qwen3.5:*`, `qwen3.6:*`):** Ollama’s library pages list a **256K**
 * context window for these families ([qwen3.5](https://www.ollama.com/library/qwen3.5),
 * [qwen3.6](https://www.ollama.com/library/qwen3.6)). Published cards do not give a separate
 * “max output tokens” API field like Gemini; caps are a practical completion ceiling under that
 * context (smaller variants use lower caps).
 *
 * **Llama 4 (e.g. Scout):** Meta’s model card documents a **10M-token** context window for Scout
 * ([Llama 4 formats & cards](https://llama.meta.com/docs/model-cards-and-prompt-formats/llama4/));
 * we still apply a bounded completion cap suitable for typical OpenAI-compatible callers.
 *
 * When a model id is unknown, we fall back to small safe defaults. Tune profiles here as you
 * add models or as vendor limits change.
 */

export type LlmOutputTokenProfile = {
  /** Baseline suggestion before task-specific scaling (see {@link recommendedMaxTokensForWorkflowTask}). */
  recommended: number;
  /** Hard ceiling for max_tokens / maxOutputTokens / num_predict (see file header for sources). */
  cap: number;
};

const UNKNOWN: LlmOutputTokenProfile = { recommended: 2048, cap: 4096 };

/** Gemini API model tables: "Output token limit" 65,536 (e.g. 2.5 Pro/Flash, 3.x families). */
const GOOGLE_GEMINI_DOC_MAX_OUTPUT_65K = 65_536;

/** Gemini API model tables: "Output token limit" 8,192 (e.g. `gemini-2.0-flash`, `gemini-1.5-*`). */
const GOOGLE_GEMINI_DOC_MAX_OUTPUT_8K = 8192;

/**
 * Maps Workbench `output.*` node types to the internal workflow task id used for token sizing.
 * Keep in sync with worker `outputNodeToTask` in `workflow-synthesis.ts`.
 */
export function workbenchOutputNodeTypeToWorkflowTask(outputType: string): string {
  switch (outputType) {
    case "output.observations":
    case "output.themes":
      return "extract-observations";
    case "output.synthesis":
      return "synthesis-long";
    case "output.journey":
      return "journey-steps";
    case "output.iaTree":
      return "ia-tree";
    case "output.recommendations":
      return "create-recommendations";
    case "output.roadmap":
      return "create-roadmap-items";
    case "output.personas":
      return "create-personas";
    default:
      return "synthesis-long";
  }
}

/** Default tasks used for catalog presets and new `engine.llm` nodes before wiring outputs. */
export const DEFAULT_WORKFLOW_PRESET_TASKS: readonly string[] = [
  "extract-observations",
  "create-recommendations",
  "create-personas",
  "synthesis-long",
  "journey-steps",
  "ia-tree",
  "create-roadmap-items"
] as const;

type TaskTier = "compact_structured" | "large_structured" | "narrative";

function workflowTaskToTier(task: string): TaskTier {
  const t = task.trim().toLowerCase();
  if (t === "synthesis-long" || t === "summarize-findings") return "narrative";
  if (t === "ia-tree" || t === "journey-steps") return "compact_structured";
  return "large_structured";
}

function tieredRecommended(profile: LlmOutputTokenProfile, tier: TaskTier): number {
  const cap = profile.cap;
  const base = profile.recommended;
  let mult = 0.75;
  if (tier === "compact_structured") mult = 0.5;
  else if (tier === "large_structured") mult = 0.85;
  else if (tier === "narrative") mult = 1.35;
  const raw = Math.floor(base * mult);
  const floor = tier === "compact_structured" ? 512 : tier === "narrative" ? 2048 : 1024;
  return Math.min(cap, Math.max(floor, raw));
}

/** Exact ids after {@link normalizeModelIdForProfile} (lowercase, no `models/` prefix). */
const EXACT_PROFILES: Record<string, LlmOutputTokenProfile> = {
  // Gemma 4 on Ollama (gemma4:*). Context: 128K E2B/E4B, 256K 26B/31B per ollama.com/library/gemma4 — not Gemma 3 (gemma3:*).
  "gemma4:e4b": { recommended: 8192, cap: 65_536 },
  "gemma4:26b-a4b-it-q4_k_m": { recommended: 12_288, cap: 65_536 },
  "qwen3.5:2b": { recommended: 4096, cap: 65_536 },
  "qwen3.5:2": { recommended: 4096, cap: 65_536 },
  "llama-4-scout-17b-16e-instruct": { recommended: 8192, cap: 65_536 },
  // Gemini 3.1: Output token limit 65,536 per ai.google.dev model tables (e.g. gemini-3.1-pro-preview, gemini-3.1-flash-lite).
  "gemini-3.1-pro-preview": { recommended: 16_384, cap: GOOGLE_GEMINI_DOC_MAX_OUTPUT_65K },
  "gemini-3.1-flash-lite": { recommended: 8192, cap: GOOGLE_GEMINI_DOC_MAX_OUTPUT_65K },
  "gemini-3.1-flash-lite-preview": { recommended: 8192, cap: GOOGLE_GEMINI_DOC_MAX_OUTPUT_65K }
};

type Rule = { test: (id: string) => boolean; profile: LlmOutputTokenProfile };

const RULES: Rule[] = [
  // --- Gemini (Google AI): match "Output token limit" on each model’s doc page ---
  {
    test: id => /^gemini-1\.5-/i.test(id),
    profile: { recommended: 4096, cap: GOOGLE_GEMINI_DOC_MAX_OUTPUT_8K }
  },
  {
    test: id => /^gemini-2\.0-/i.test(id),
    profile: { recommended: 4096, cap: GOOGLE_GEMINI_DOC_MAX_OUTPUT_8K }
  },
  {
    test: id => /^gemini-2\.5-/i.test(id),
    profile: { recommended: 8192, cap: GOOGLE_GEMINI_DOC_MAX_OUTPUT_65K }
  },
  {
    test: id => /^gemini-3/i.test(id),
    profile: { recommended: 8192, cap: GOOGLE_GEMINI_DOC_MAX_OUTPUT_65K }
  },
  {
    test: id => id.startsWith("gemini-"),
    profile: { recommended: 4096, cap: GOOGLE_GEMINI_DOC_MAX_OUTPUT_8K }
  },
  // --- Qwen on Ollama: 256K context per library; tiered completion caps (no separate published max-out row). ---
  {
    test: id => /^qwen3\.6:/i.test(id),
    profile: { recommended: 8192, cap: 65_536 }
  },
  {
    test: id => /^qwen3\.5:0\.8b\b/i.test(id),
    profile: { recommended: 2048, cap: 8192 }
  },
  {
    test: id => /^qwen3\.5:2b\b/i.test(id) || /^qwen3\.5:2\b/i.test(id),
    profile: { recommended: 4096, cap: 65_536 }
  },
  {
    test: id => /^qwen3\.5:/i.test(id),
    profile: { recommended: 6144, cap: 65_536 }
  },
  {
    // Google DeepMind Gemma 4 weights served as Ollama `gemma4:*` (distinct from `gemma3:*`).
    test: id => /^gemma4:/i.test(id),
    profile: { recommended: 8192, cap: 65_536 }
  },
  {
    test: id => /llama-4/i.test(id) || /scout/i.test(id),
    profile: { recommended: 8192, cap: 65_536 }
  },
  {
    test: id => /^meta-llama\//i.test(id) || /^llama-/i.test(id),
    profile: { recommended: 4096, cap: 8192 }
  }
];

export function normalizeModelIdForProfile(modelId: string): string {
  let t = (modelId ?? "").trim().toLowerCase();
  if (!t) return "";
  if (/^models\//i.test(t)) {
    t = t.replace(/^models\//i, "").trim();
  }
  return t;
}

export function getLlmOutputTokenProfile(modelId: string): LlmOutputTokenProfile {
  const id = normalizeModelIdForProfile(modelId);
  if (!id) return UNKNOWN;
  const exact = EXACT_PROFILES[id];
  if (exact) return exact;
  for (const r of RULES) {
    if (r.test(id)) return r.profile;
  }
  return UNKNOWN;
}

/** Baseline recommended completion tokens (no task context); prefer {@link recommendedMaxTokensForWorkflowTask} in workflows. */
export function recommendedMaxTokens(modelId: string): number {
  const p = getLlmOutputTokenProfile(modelId);
  return Math.min(p.recommended, p.cap);
}

export function maxAllowedMaxTokens(modelId: string): number {
  return getLlmOutputTokenProfile(modelId).cap;
}

/**
 * Task-aware recommended max completion tokens for a Workbench workflow engine step.
 * Larger / more open-ended tasks (e.g. narrative synthesis) get higher suggestions when `cap` allows.
 */
export function recommendedMaxTokensForWorkflowTask(
  modelId: string,
  workflowTask: string
): number {
  const p = getLlmOutputTokenProfile(modelId);
  const tier = workflowTaskToTier(workflowTask);
  return Math.min(p.cap, tieredRecommended(p, tier));
}

/** When one engine feeds multiple outputs, use the largest per-task recommendation (still ≤ cap). */
export function recommendedMaxTokensForWorkflowTasks(
  modelId: string,
  workflowTasks: readonly string[]
): number {
  const tasks =
    workflowTasks.length > 0 ? workflowTasks : [...DEFAULT_WORKFLOW_PRESET_TASKS];
  let best = 0;
  for (const t of tasks) {
    best = Math.max(best, recommendedMaxTokensForWorkflowTask(modelId, t));
  }
  return Math.min(maxAllowedMaxTokens(modelId), Math.max(1, best));
}

/**
 * Preset max-token values for the Workbench UI (dropdown + custom input).
 * Includes round steps and every task-specific recommendation present.
 */
export function workflowEngineMaxTokenPresetOptions(
  modelId: string,
  workflowTasks?: readonly string[]
): number[] {
  const cap = maxAllowedMaxTokens(modelId);
  const seeds = new Set<number>();
  const stepCandidates = [
    256, 512, 768, 1024, 1536, 2048, 3072, 4096, 6144, 8192, 12288, 16384, 24576, 32768, 40960,
    49152, 57344, 65536
  ];
  for (const n of stepCandidates) {
    if (n <= cap) seeds.add(n);
  }
  const tasks =
    workflowTasks && workflowTasks.length > 0
      ? workflowTasks
      : [...DEFAULT_WORKFLOW_PRESET_TASKS];
  for (const t of tasks) {
    seeds.add(recommendedMaxTokensForWorkflowTask(modelId, t));
  }
  seeds.add(recommendedMaxTokens(modelId));
  seeds.add(cap);
  return [...seeds].filter(n => n >= 1 && n <= cap).sort((a, b) => a - b);
}

/**
 * Clamp a requested completion budget to the model profile cap.
 * Ensures at least 1 token for valid API calls.
 */
export function clampMaxTokensToModelProfile(
  modelId: string,
  requested: number
): number {
  const cap = maxAllowedMaxTokens(modelId);
  const n = Number.isFinite(requested) ? Math.floor(requested) : cap;
  const clamped = Math.min(Math.max(1, n), cap);
  return clamped;
}
