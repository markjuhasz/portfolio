import type { PrismaClient } from "@prisma/client";
import type { Prisma } from "@prisma/client";
import {
  budgetForTask,
  clampMaxTokensToModelProfile,
  completeStructuredJson,
  completeStructuredJsonWithCascade,
  embedTextsForRag,
  getChatCompletionEnv,
  isOpenVikingSupplementalEnabled,
  isRagEmbeddingConfigured,
  parseJsonLooseLogged,
  recommendedMaxTokensForWorkflowTasks,
  resolveGoogleGenerativeLanguageApiKey,
  workflowStructuredSchemasForTask,
  WORKFLOW_OBSERVATION_SYSTEM_CONTRACT,
  WORKFLOW_RECOMMENDATION_SYSTEM_CONTRACT,
  sanitizeWorkflowObservationsPayload,
  sanitizeWorkflowRecommendationsPayload,
  type StructuredJsonResult
} from "@ux-platform/ai";
import {
  collectObservationIdsFromEvidenceUpstream,
  compileToExecutionPlan,
  evidenceUpstreamUsesObservationInput,
  parsePersistedWorkbenchGraph,
  type ExecutionPlanNode,
  type PersistedWorkbenchGraph,
  type WorkflowExecutionPlan
} from "@ux-platform/synthesis-workflow";
import {
  formatUnifiedRetrievalForPrompt,
  searchUnifiedProjectRetrieval
} from "@ux-platform/db/src/unified-project-retrieval";
import {
  augmentPromptWithOpenViking,
  ingestWorkflowWorkbenchResults,
  isOpenVikingEnabled,
  slugifyForResourceSegment,
  type OpenVikingSynthesisTrace
} from "./openviking-client.js";
import { normalizeEmbeddingForStorage } from "./embeddings.js";
import { indexSynthesisWorkflowArtifacts } from "./artifact-retrieval-index.js";
import {
  runWithLlmTimeout,
  workflowLlmTimeoutMs,
  WorkflowCanceledError
} from "./util.js";
import {
  chatCompletionWorkflow,
  isGeminiModel,
  isWorkflowLlmConfigured,
  openAiCascadeForWorkflowModel
} from "./llm-completion.js";
import {
  DEFAULT_TABULAR_MAX_CHARS,
  DEFAULT_TABULAR_MAX_ROWS,
  filterTextByTabularScope,
  rowsFromSurveyInstance,
  serializeSurveyInstancesToEvidence,
  tabularRefsStillInText,
  type TabularRowRef
} from "./tabular-evidence.js";

export type LoadedSynthesisJob = Prisma.SynthesisJobGetPayload<{
  include: { project: true; roleProfile: true };
}>;

type EvidencePayload = {
  kind: "evidence";
  text: string;
  interviewIds: string[];
  /** Highlight row ids included in session evidence (for curate-highlights validation). */
  highlightIds?: string[];
  /** AnalysisChunk row ids when session evidence is chunk-backed (merged upstream for extract-observations). */
  chunkIds?: string[];
  /** Observation row ids from input.observations (merged upstream for recommendation linking). */
  observationIds?: string[];
  /** Tabular survey/CSV rows included in this evidence (for export / OpenViking). */
  tabularRowRefs?: TabularRowRef[];
};

type RolePayload = {
  kind: "role";
  rolePrompt: string;
};

type JsonPayload = {
  kind: "json";
  raw: string;
  parsed: unknown;
};

type NodePayload = EvidencePayload | RolePayload | JsonPayload | { kind: "noop" };

type WorkflowNodeOutputEntry = {
  type: string;
  raw?: string;
  parsed?: unknown;
  persisted?: { kind: string; count?: number; ids?: string[] };
  /** Observations merged into the LLM evidence for this output (when applicable). */
  sourceObservationIds?: string[];
};

function truncateWorkflowNodeOutputsForOpenViking(
  workflowNodeOutputs: Record<string, WorkflowNodeOutputEntry>
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(workflowNodeOutputs)) {
    const raw =
      typeof v.raw === "string" ? v.raw.slice(0, 24_000) : v.raw;
    let parsed = v.parsed;
    if (parsed != null) {
      const s = JSON.stringify(parsed);
      if (s.length > 48_000) {
        parsed = { _truncated: true, preview: s.slice(0, 8000) };
      }
    }
    out[k] = {
      type: v.type,
      raw,
      parsed,
      persisted: v.persisted,
      ...(v.sourceObservationIds && v.sourceObservationIds.length > 0
        ? { sourceObservationIds: v.sourceObservationIds.slice(0, 200) }
        : {})
    };
  }
  return out;
}

function parseWorkflowLlmJson(raw: string): unknown | null {
  const p = parseJsonLooseLogged<unknown>(raw, "synthesis_workflow");
  return p.ok ? p.value : null;
}

type WorkflowTaskInstructionOpts = {
  /** Non-empty when observation rows are in scope for recommendations (per-item linking). */
  recommendationObservationScopeIds?: string[];
};

function deriveExecutiveDocumentTitle(markdown: string, fallback: string): string {
  const t = markdown.trim();
  if (!t) return fallback;
  const h1 = t.match(/^#\s+(.+)$/m);
  if (h1?.[1]) {
    const line = h1[1].trim();
    return line.length <= 120 ? line : `${line.slice(0, 117)}…`;
  }
  const firstLine =
    t.split(/\r?\n/).find(l => l.trim().length > 0)?.trim() ?? "";
  if (firstLine && !firstLine.startsWith("```")) {
    return firstLine.length <= 120 ? firstLine : `${firstLine.slice(0, 117)}…`;
  }
  return fallback;
}

function taskInstructionForWorkflowTask(
  task: string,
  opts?: WorkflowTaskInstructionOpts
): string {
  const languageRule =
    `Language rule: detect the dominant language of the provided evidence and write all generated fields (title, statement, whyItMatters, rationale, action, surface, goal, uncertainty) in that same language. ` +
    `Do not translate or paraphrase quoted evidence text when referencing it. Keep highlight IDs and any quoted snippets exactly as they appear in the evidence.`;
  if (task === "extract-observations" || task === "extract-themes") {
    return (
      `Return ONLY valid JSON with top-level key "observations" as an array. Each observation MUST include: ` +
      `"id" (short stable string), ` +
      `"title" (8–140 chars, concise), ` +
      `"statement" (40–420 chars: interpretation of the pattern—NOT a quote recap and NOT solutioning), ` +
      `"kind" (one of: behavior, friction, need, expectation, mental_model, pattern), ` +
      `"whyItMatters" (20–240 chars: practical implication distinct from statement), ` +
      `"confidence" ("low"|"medium"|"high"), ` +
      `"evidenceStrength" ("weak"|"moderate"|"strong"), ` +
      `optional "uncertainty" (max 200 chars when evidence is thin or mixed), ` +
      `optional "themeIds" (existing Theme row ids), optional "codes" (codebook labels), ` +
      `"chunkIds" and/or "highlightIds" (non-empty: only ids that appear in this prompt as bracketed evidence lines). ` +
      `Also include top-level "evidenceSuggestions": [ { "itemId": "<same as observation.id>", "chunkIds": string[], "highlightIds": string[] } ] (omit empty arrays). ` +
      `Items with no resolvable chunk or highlight are discarded. ` +
      `Anti-patterns: quote summaries ("Users said…"), hidden fixes ("Add a button…"), vague platitudes, overclaiming from one quote. ` +
      `Prefer phrasing like "Participants hesitate when…", "The evidence suggests…". ` +
      `${languageRule} Return ONLY valid JSON, no markdown fences.`
    );
  }
  if (task === "summarize-findings") {
    return `Write a concise narrative summary of the most important findings as plain text (no JSON). ${languageRule}`;
  }
  if (task === "synthesis-long") {
    return (
      `Write an executive-style research memo in GitHub-flavored markdown. Use this structure (use clear ## headings, in the same language as the evidence per the language rule): ` +
      `## TL;DR and decision ask — 2–4 sentences on what leaders need to decide; ` +
      `## Key findings — numbered or bulleted, evidence-grounded; ` +
      `## User needs and opportunities — jobs, pains, unmet needs; ` +
      `## Risks, gaps, and open questions — what we still do not know; ` +
      `## Recommended next steps — concrete, prioritized actions. ` +
      `Keep tone concise and decision-ready (no JSON). ${languageRule}`
    );
  }
  if (task === "journey-steps") {
    return `Return ONLY valid JSON with key "journey" as an array of objects with id, stage, userGoal, touchpoints, painPoints, opportunities. Base on evidence. ${languageRule}`;
  }
  if (task === "create-recommendations") {
    const scope = opts?.recommendationObservationScopeIds ?? [];
    const shape =
      `Return ONLY valid JSON with key "recommendations" as an array of objects. Each MUST include: ` +
      `"title" (8–140 chars), ` +
      `"action" (20–240 chars: what should change, with a clear change verb), ` +
      `"surface" (3–120 chars: specific workflow, screen, or control area—not just "the app"), ` +
      `"goal" (12–200 chars: user or business outcome, not a restatement of action), ` +
      `"rationale" (20–280 chars: why this follows from the linked observations), ` +
      `optional "id", optional "status", optional "confidence"|"priority"|"effort" as "low"|"medium"|"high". ` +
      `Optional "observationIds": non-empty array of observation CUIDs from bracketed lines in the evidence when those lines are present. ` +
      `Do not restate observations as recommendations; each item must add concrete action + surface + goal. ` +
      `(Legacy key "roadmapItems" is also accepted.)`;
    if (scope.length > 0) {
      return (
        `${shape} ` +
        `The evidence includes project observations as lines starting with a bracketed Observation row id, e.g. "[cl…] Name: summary". ` +
        `For EACH recommendation you MUST set "observationIds" to a non-empty array of those exact ids—only observations that directly support that recommendation; do not copy the full list onto every item. ` +
        `${languageRule} Return ONLY valid JSON, no markdown fences.`
      );
    }
    return `${shape} ${languageRule} Return ONLY valid JSON, no markdown fences.`;
  }
  if (task === "create-roadmap-items") {
    return `Return ONLY valid JSON with key "roadmapItems" as an array of objects: { id?, title, description, status? }. These are strategic roadmap commitments (themes, bets, milestones)—not one-off research recommendations. ${languageRule}`;
  }
  if (task === "ia-tree") {
    return `Return ONLY valid JSON: { "tree": { "label": string, "children"?: same[] } } describing an IA hierarchy from the evidence. ${languageRule}`;
  }
  if (task === "create-personas") {
    return (
      `Return ONLY valid JSON with key "personas" as an array of objects. Each object MUST include "name" (string). ` +
      `Optional fields: "id" (short stable string), "demographics" (string), "behaviors" (string), ` +
      `"goals" (string[]), "painPoints" (string[]), "quoteHints" (string[] of short attitude lines / memorable quotes to ground the persona). ` +
      `Base every persona on patterns in the evidence; avoid irrelevant detail that would not affect design decisions. ` +
      `${languageRule} Return ONLY valid JSON, no markdown fences.`
    );
  }
  return `Respond helpfully based on the evidence. ${languageRule}`;
}

function detectDominantEvidenceLanguage(evidenceText: string): "hu" | "en" {
  const t = evidenceText.toLowerCase();
  if (!t.trim()) return "en";

  // Hungarian diacritics are a strong signal; keep this fast-path.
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

  // Prefer English by default; switch to Hungarian only with clear dominance.
  if (huHits >= 8 && huHits >= enHits * 2) return "hu";
  return "en";
}

function strictLanguageSystemRule(lang: "hu" | "en"): string {
  if (lang === "hu") {
    return (
      "Hard requirement: write generated output text in Hungarian only. " +
      "Never translate Hungarian evidence/quotes into English. Keep quoted evidence text exactly as in source."
    );
  }
  return (
    "Hard requirement: write generated output text in English only. " +
    "Do not translate or alter quoted evidence text; keep it exactly as in source."
  );
}

function normalizeLanguagePref(v: unknown): "hu" | "en" | null {
  if (typeof v !== "string") return null;
  const s = v.trim().toLowerCase();
  if (s === "hu") return "hu";
  if (s === "en") return "en";
  return null;
}

function resolvePreferredLanguageForNode(params: {
  graph: PersistedWorkbenchGraph;
  plan: WorkflowExecutionPlan;
  nodeId: string;
}): "hu" | "en" | null {
  const { graph, plan, nodeId } = params;
  const incomingByTarget = new Map<string, string[]>();
  for (const e of graph.edges) {
    const arr = incomingByTarget.get(e.target) ?? [];
    arr.push(e.source);
    incomingByTarget.set(e.target, arr);
  }
  const seen = new Set<string>();
  const stack = [...(incomingByTarget.get(nodeId) ?? [])];
  let hu = 0;
  let en = 0;
  while (stack.length > 0) {
    const id = stack.pop()!;
    if (seen.has(id)) continue;
    seen.add(id);
    const n = plan.nodes[id];
    if (!n) continue;
    if (n.type.startsWith("input.")) {
      const pref = normalizeLanguagePref((n.data as Record<string, unknown>)?.language);
      if (pref === "hu") hu++;
      else en++; // default input-node language is English when not explicitly set
      continue;
    }
    for (const src of incomingByTarget.get(id) ?? []) stack.push(src);
  }
  if (hu === 0 && en === 0) return null;
  return hu > en ? "hu" : "en";
}

function outputNodeToTask(outputType: string): { task: string; json: boolean } {
  switch (outputType) {
    case "output.observations":
    case "output.themes":
      return { task: "extract-observations", json: true };
    case "output.synthesis":
      return { task: "synthesis-long", json: false };
    case "output.journey":
      return { task: "journey-steps", json: true };
    case "output.iaTree":
      return { task: "ia-tree", json: true };
    case "output.recommendations":
      return { task: "create-recommendations", json: true };
    case "output.roadmap":
      return { task: "create-roadmap-items", json: true };
    case "output.personas":
      return { task: "create-personas", json: true };
    default:
      return { task: "synthesis-long", json: false };
  }
}

function filterRecommendationRowObservationIds(
  row: Record<string, unknown>,
  scope: string[]
): string[] {
  const scopeSet = new Set(scope.filter(Boolean));
  if (scopeSet.size === 0) return [];
  const raw = row.observationIds ?? row.sourceObservationIds;
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const x of raw) {
    if (typeof x !== "string" || !x.trim()) continue;
    const t = x.trim();
    if (scopeSet.has(t) && !out.includes(t)) out.push(t);
  }
  return out;
}

function mergeEvidencePayloads(parts: EvidencePayload[]): EvidencePayload {
  const interviewIds = new Set<string>();
  const highlightIds = new Set<string>();
  const chunkIds = new Set<string>();
  const observationIds = new Set<string>();
  const tabularRowRefs: TabularRowRef[] = [];
  const texts: string[] = [];
  for (const p of parts) {
    texts.push(p.text);
    for (const id of p.interviewIds) interviewIds.add(id);
    for (const id of p.highlightIds ?? []) {
      if (id) highlightIds.add(id);
    }
    for (const id of p.chunkIds ?? []) {
      if (id) chunkIds.add(id);
    }
    for (const id of p.observationIds ?? []) {
      if (id) observationIds.add(id);
    }
    for (const ref of p.tabularRowRefs ?? []) {
      tabularRowRefs.push(ref);
    }
  }
  return {
    kind: "evidence",
    text: texts.filter(Boolean).join("\n\n---\n\n"),
    interviewIds: [...interviewIds],
    ...(highlightIds.size > 0 ? { highlightIds: [...highlightIds] } : {}),
    ...(chunkIds.size > 0 ? { chunkIds: [...chunkIds] } : {}),
    ...(observationIds.size > 0 ? { observationIds: [...observationIds] } : {}),
    ...(tabularRowRefs.length > 0 ? { tabularRowRefs } : {})
  };
}

/** Outputs whose session evidence must be chunk-backed (not raw transcript). */
const OUTPUT_TYPES_REQUIRING_SESSION_CHUNKS = new Set<string>([
  "output.observations",
  "output.themes",
  "output.recommendations",
  "output.roadmap"
]);

/**
 * `engine.llm` nodes reachable from this session input on a path that never enters
 * `process.llmcode` (LLMCode consumes transcript and creates chunks itself).
 */
function collectEngineLlmReachableWithoutLlmcode(
  graph: PersistedWorkbenchGraph,
  startNodeId: string
): string[] {
  const engines: string[] = [];
  const visited = new Set<string>();
  function dfs(nodeId: string, passedLlmcode: boolean) {
    const key = `${nodeId}:${passedLlmcode ? "1" : "0"}`;
    if (visited.has(key)) return;
    visited.add(key);
    const node = graph.nodes.find(n => n.id === nodeId);
    if (!node?.type) return;
    if (node.type === "engine.llm" && !passedLlmcode) {
      engines.push(nodeId);
    }
    const nextPassed = passedLlmcode || node.type === "process.llmcode";
    for (const e of graph.edges) {
      if (e.source === nodeId) dfs(e.target, nextPassed);
    }
  }
  dfs(startNodeId, false);
  return engines;
}

function engineFeedsChunkBackedSessionConsumer(
  graph: PersistedWorkbenchGraph,
  engineNodeId: string
): boolean {
  const visited = new Set<string>();
  let found = false;
  function dfs(nodeId: string) {
    if (found || visited.has(nodeId)) return;
    visited.add(nodeId);
    const node = graph.nodes.find(n => n.id === nodeId);
    const t = node?.type ?? "";
    if (OUTPUT_TYPES_REQUIRING_SESSION_CHUNKS.has(t)) {
      found = true;
      return;
    }
    for (const e of graph.edges) {
      if (e.source === nodeId) dfs(e.target);
    }
  }
  dfs(engineNodeId);
  return found;
}

/**
 * Session → transcript is OK for LLMCode (and other non-LLM synthesis). Require
 * pre-existing analysis chunks only when sessions feed `engine.llm` without going
 * through `process.llmcode` and the LLM produces observations/recommendations/etc.
 */
function sessionInputRequiresPreexistingChunks(
  graph: PersistedWorkbenchGraph,
  sessionsNodeId: string
): boolean {
  const engines = [...new Set(collectEngineLlmReachableWithoutLlmcode(graph, sessionsNodeId))];
  for (const eid of engines) {
    if (engineFeedsChunkBackedSessionConsumer(graph, eid)) return true;
  }
  return false;
}

function attachOpenVikingTrace(
  outputData: object,
  trace: OpenVikingSynthesisTrace | null
): object {
  if (!trace) return outputData;
  return { ...outputData, openVikingTrace: trace };
}

function columnOrderFromMapping(raw: unknown): string[] | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const co = o.columnOrder;
  if (!Array.isArray(co)) return null;
  const filtered = co.filter((x): x is string => typeof x === "string");
  return filtered.length > 0 ? filtered : null;
}

async function linkObservationsToRecommendation(
  prisma: PrismaClient,
  projectId: string,
  recommendationId: string,
  observationIds: string[]
): Promise<void> {
  const unique = [...new Set(observationIds.filter(Boolean))];
  for (const obsId of unique) {
    const obs = await prisma.observation.findFirst({
      where: { id: obsId, projectId },
      select: { id: true }
    });
    if (!obs) continue;
    const exists = await prisma.evidenceLink.findFirst({
      where: {
        projectId,
        fromEntityType: "observation",
        fromEntityId: obsId,
        toEntityType: "recommendation",
        toEntityId: recommendationId
      }
    });
    if (exists) continue;
    await prisma.evidenceLink.create({
      data: {
        projectId,
        fromEntityType: "observation",
        fromEntityId: obsId,
        toEntityType: "recommendation",
        toEntityId: recommendationId,
        relationshipType: "supports",
        sourceMethod: "workflow",
        polarity: "PROVES",
        weight: 1
      }
    });
  }
}

/** Merge per-item highlightIds / chunkIds into evidenceSuggestions for apply-observations. */
function enrichEvidenceSuggestions(
  parsed: Record<string, unknown>,
  itemsKey: "observations" | "themes"
): void {
  const items = parsed[itemsKey];
  if (!Array.isArray(items)) return;
  const byItemHl = new Map<string, string[]>();
  const byItemCh = new Map<string, string[]>();
  type SugRow = {
    itemId?: string;
    highlightIds?: string[];
    chunkIds?: string[];
  };
  const existing = Array.isArray(parsed.evidenceSuggestions)
    ? (parsed.evidenceSuggestions as SugRow[])
    : [];
  for (const row of existing) {
    if (!row?.itemId) continue;
    const iid = String(row.itemId);
    if (Array.isArray(row.highlightIds)) {
      byItemHl.set(iid, [...row.highlightIds]);
    }
    if (Array.isArray(row.chunkIds)) {
      byItemCh.set(iid, [...row.chunkIds]);
    }
  }
  const prefix = "obs";
  for (const [i, item] of items.entries()) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const id =
      typeof obj.id === "string" && obj.id.trim()
        ? obj.id.trim()
        : `${prefix}_${i}`;
    const hl: string[] = [];
    for (const arr of [obj.highlightIds, obj.evidenceHighlightIds]) {
      if (!Array.isArray(arr)) continue;
      for (const x of arr) {
        if (typeof x === "string" && x.trim()) hl.push(x.trim());
      }
    }
    const ch: string[] = [];
    for (const arr of [obj.chunkIds, obj.evidenceChunkIds]) {
      if (!Array.isArray(arr)) continue;
      for (const x of arr) {
        if (typeof x === "string" && x.trim()) ch.push(x.trim());
      }
    }
    if (hl.length > 0) {
      const cur = byItemHl.get(id) ?? [];
      for (const h of hl) {
        if (!cur.includes(h)) cur.push(h);
      }
      byItemHl.set(id, cur);
    }
    if (ch.length > 0) {
      const cur = byItemCh.get(id) ?? [];
      for (const c of ch) {
        if (!cur.includes(c)) cur.push(c);
      }
      byItemCh.set(id, cur);
    }
  }
  const allIds = new Set<string>([...byItemHl.keys(), ...byItemCh.keys()]);
  parsed.evidenceSuggestions = [...allIds].map(itemId => ({
    itemId,
    highlightIds: byItemHl.get(itemId) ?? [],
    chunkIds: byItemCh.get(itemId) ?? []
  }));
}

function personaPromptFromData(
  roleNodeData: Record<string, unknown> | undefined
): string {
  const persona =
    typeof roleNodeData?.persona === "string"
      ? roleNodeData.persona
      : "ux_researcher";
  const map: Record<string, string> = {
    ux_researcher:
      "You are a UX research analyst synthesizing qualitative evidence into clear findings.",
    designer:
      "You are a product designer focusing on usability, flows, and experience quality.",
    pm: "You are a product manager prioritizing problems, impact, and roadmap bets.",
    stakeholder:
      "You are an executive stakeholder who wants concise, decision-ready synthesis."
  };
  return map[persona] ?? map.ux_researcher;
}

async function resolveRolePromptFromNodeData(
  prisma: PrismaClient,
  roleNodeData: Record<string, unknown> | undefined
): Promise<string> {
  const rid =
    typeof roleNodeData?.roleProfileId === "string"
      ? roleNodeData.roleProfileId.trim()
      : "";
  if (rid) {
    const prof = await prisma.synthesisRoleProfile.findUnique({
      where: { id: rid },
      select: { prompt: true }
    });
    if (prof?.prompt?.trim()) return prof.prompt.trim();
  }
  return personaPromptFromData(roleNodeData);
}

function wfAsStringArray(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return v.filter((x): x is string => typeof x === "string");
}

function assignStableIdsForTask(task: string, parsed: Record<string, unknown>): void {
  const obsArr =
    Array.isArray(parsed.observations) ? parsed.observations : Array.isArray(parsed.themes)
      ? parsed.themes
      : null;
  if (
    (task === "extract-observations" || task === "extract-themes") &&
    obsArr
  ) {
    const next = (obsArr as any[]).map((t: any, i: number) => ({
      ...t,
      id:
        typeof t?.id === "string" && t.id.trim()
          ? t.id.trim()
          : `obs_${i}`
    }));
    parsed.observations = next;
    parsed.themes = next;
  }
  if (task === "journey-steps" && Array.isArray(parsed.journey)) {
    parsed.journey = (parsed.journey as any[]).map((t: any, i: number) => ({
      ...t,
      id:
        typeof t?.id === "string" && t.id.trim()
          ? t.id.trim()
          : `journey_${i}`
    }));
  }
  const recList =
    task === "create-recommendations"
      ? Array.isArray(parsed.recommendations)
        ? parsed.recommendations
        : Array.isArray(parsed.roadmapItems)
          ? parsed.roadmapItems
          : null
      : null;
  if (recList) {
    const next = (recList as any[]).map((t: any, i: number) => ({
      ...t,
      id:
        typeof t?.id === "string" && t.id.trim()
          ? t.id.trim()
          : `rec_${i}`
    }));
    parsed.recommendations = next;
  }
  if (task === "create-roadmap-items" && Array.isArray(parsed.roadmapItems)) {
    parsed.roadmapItems = (parsed.roadmapItems as any[]).map((t: any, i: number) => ({
      ...t,
      id:
        typeof t?.id === "string" && t.id.trim()
          ? t.id.trim()
          : `roadmap_${i}`
    }));
  }
  if (task === "create-personas" && Array.isArray(parsed.personas)) {
    parsed.personas = (parsed.personas as any[]).map((t: any, i: number) => ({
      ...t,
      id:
        typeof t?.id === "string" && t.id.trim()
          ? t.id.trim()
          : `persona_${i}`
    }));
  }
}

export async function runWorkflowSynthesisJob(
  prisma: PrismaClient,
  openaiClient: unknown | null,
  defaultLlmModel: string,
  job: LoadedSynthesisJob,
  analyzeInterview: (interviewId: string) => Promise<void>,
  _rerunHighlightExtraction?: (interviewId: string) => Promise<void>,
  analyzeInterviewForThemeFocus?: (
    interviewId: string,
    themesFocusText: string
  ) => Promise<void>
): Promise<void> {
  await prisma.synthesisJob.update({
    where: { id: job.id },
    data: { status: "running", statusDetail: "workflow" }
  });

  const graph = parsePersistedWorkbenchGraph(job.workflow);
  if (!graph) {
    await prisma.synthesisJob.update({
      where: { id: job.id },
      data: {
        status: "failed",
        statusDetail: "Invalid workflow JSON (schema)"
      }
    });
    return;
  }

  const compiled = compileToExecutionPlan(graph);
  if (!compiled.ok) {
    await prisma.synthesisJob.update({
      where: { id: job.id },
      data: {
        status: "failed",
        statusDetail: compiled.errors.join("; ")
      }
    });
    return;
  }

  const plan = compiled.plan;
  const outputs = new Map<string, NodePayload>();
  const workflowNodeOutputs: Record<string, WorkflowNodeOutputEntry> = {};
  const workflowLlmOpenVikingByNodeId: Record<string, OpenVikingSynthesisTrace> =
    {};
  let workflowOpenVikingAggregate: OpenVikingSynthesisTrace | null = null;

  const cancelAc = new AbortController();
  const syncCancelFromDb = async () => {
    const row = await prisma.synthesisJob.findUnique({
      where: { id: job.id },
      select: { cancelRequestedAt: true }
    });
    if (row?.cancelRequestedAt) cancelAc.abort();
  };

  let pollHandle: ReturnType<typeof setInterval> | undefined;
  try {
    pollHandle = setInterval(() => {
      void syncCancelFromDb();
    }, 1500);

    for (const nodeId of plan.orderedNodeIds) {
      const n = plan.nodes[nodeId]!;
      const data = n.data ?? {};

      await syncCancelFromDb();
      if (cancelAc.signal.aborted) {
        await prisma.synthesisJob.update({
          where: { id: job.id },
          data: {
            status: "canceled",
            completedAt: new Date(),
            statusDetail: "canceled-by-user",
            outputData: {
              outputType: "workflow",
              workflowSummary: {
                templateId: job.templateId ?? null,
                canceled: true,
                canceledBeforeNodeId: nodeId
              },
              workflowNodeOutputs
            } as object
          }
        });
        return;
      }

      console.info("[workflow] node start", "synthesisJobId=", job.id, "nodeId=", nodeId, "type=", n.type);

      switch (n.type) {
        case "input.sessions": {
          const interviewIds = Array.isArray(data.interviewIds)
            ? (data.interviewIds as unknown[]).filter((x): x is string => typeof x === "string")
            : [];
          if (interviewIds.length === 0) {
            outputs.set(nodeId, {
              kind: "evidence",
              text: "(No session evidence selected.)",
              interviewIds: []
            });
            break;
          }
          for (const iid of interviewIds) {
            try {
              await analyzeInterview(iid);
            } catch (e) {
              console.warn("[workflow] analyzeInterview", iid, e);
            }
          }

          const requireChunkEvidence = sessionInputRequiresPreexistingChunks(graph, nodeId);

          if (!requireChunkEvidence) {
            const interviews =
              interviewIds.length > 0
                ? await prisma.interview.findMany({
                    where: { id: { in: interviewIds } },
                    include: { transcripts: true }
                  })
                : [];
            const interviewById = new Map(interviews.map(iv => [iv.id, iv]));
            const highlights = await prisma.highlight.findMany({
              where: {
                projectId: job.projectId,
                interviewId: { in: interviewIds }
              },
              take: 200
            });
            let text = "=== Session evidence (verbatim excerpts; used for chunking / non-LLM synthesis) ===\n";
            for (const iid of interviewIds) {
              const iv = interviewById.get(iid);
              text += `\n## Session ${iid}\n`;
              const tr = iv?.transcripts[0];
              if (tr?.redactedText) {
                text += tr.redactedText.slice(0, 12_000);
                if (tr.redactedText.length > 12_000) text += "\n…";
                text += "\n";
              }
            }
            if (highlights.length) {
              text += "\n=== Highlights ===\n";
              for (const h of highlights) {
                text += `\n[${h.id}] "${h.quoteText}"\n`;
              }
            }
            const out: EvidencePayload = {
              kind: "evidence",
              text: text.trim() || "(No transcript text for selected sessions.)",
              interviewIds,
              ...(highlights.length > 0
                ? { highlightIds: highlights.map(h => h.id) }
                : {})
            };
            outputs.set(nodeId, out);
            break;
          }

          const chunks = await prisma.analysisChunk.findMany({
            where: { projectId: job.projectId, interviewId: { in: interviewIds } },
            select: {
              id: true,
              interviewId: true,
              text: true,
              stableQuoteId: true,
              sequenceIndex: true,
              createdAt: true
            },
            orderBy: [{ interviewId: "asc" }, { sequenceIndex: "asc" }, { createdAt: "asc" }]
          });
          const byInterview = new Map<string, typeof chunks>();
          for (const c of chunks) {
            if (!c.interviewId) continue;
            const arr = byInterview.get(c.interviewId) ?? [];
            arr.push(c);
            byInterview.set(c.interviewId, arr);
          }
          const missingSessions = interviewIds.filter(
            iid => (byInterview.get(iid) ?? []).length === 0
          );
          if (missingSessions.length > 0) {
            const meta = await prisma.interview.findMany({
              where: { id: { in: missingSessions } },
              select: { id: true, title: true }
            });
            const label = meta
              .map(m => (m.title?.trim() ? m.title.trim() : m.id))
              .join(", ");
            throw new Error(
              "This workflow uses sessions as evidence for observations or recommendations, which must be backed by at least one analysis chunk per session (not the full transcript). " +
                `No chunks found for: ${label}. Create chunks from these sessions under Collecting → Evidence (chunks), then run the workflow again.`
            );
          }
          let text = "=== Session evidence (analysis chunks; cite bracketed chunk ids only) ===\n";
          for (const iid of interviewIds) {
            const list = byInterview.get(iid) ?? [];
            text += `\n## Session ${iid}\n`;
            for (const ch of list) {
              const quoteTag = ch.stableQuoteId ? ` quote ${ch.stableQuoteId}` : "";
              const cap = 6000;
              const body = ch.text.slice(0, cap);
              const clipped = ch.text.length > cap;
              text += `\n[${ch.id}]${quoteTag}\n${body}${clipped ? "\n…" : ""}\n`;
            }
          }
          const chunkIds = chunks.map(c => c.id);
          outputs.set(nodeId, {
            kind: "evidence",
            text: text.trim(),
            interviewIds,
            chunkIds
          });
          break;
        }
        case "input.observations": {
          const observationIds = Array.isArray(data.observationIds)
            ? (data.observationIds as unknown[]).filter((x): x is string => typeof x === "string")
            : [];
          if (observationIds.length === 0) {
            outputs.set(nodeId, {
              kind: "evidence",
              text: "(No observations selected.)",
              interviewIds: []
            });
            break;
          }
          const obs = await prisma.observation.findMany({
            where: { projectId: job.projectId, id: { in: observationIds } }
          });
          let text = "=== Existing observations ===\n";
          for (const o of obs) {
            text += `\n- [${o.id}] ${o.name}: ${o.summary ?? ""}\n`;
          }
          outputs.set(nodeId, {
            kind: "evidence",
            text: text.trim() || "(No observations matched project.)",
            interviewIds: [],
            observationIds
          });
          break;
        }
        case "input.chunks": {
          const chunkIds = Array.isArray(data.chunkIds)
            ? (data.chunkIds as unknown[]).filter((x): x is string => typeof x === "string")
            : [];
          if (chunkIds.length === 0) {
            outputs.set(nodeId, {
              kind: "evidence",
              text: "(No chunk evidence selected.)",
              interviewIds: []
            });
            break;
          }
          const chunks = await prisma.analysisChunk.findMany({
            where: { projectId: job.projectId, id: { in: chunkIds } },
            select: {
              id: true,
              interviewId: true,
              feedbackItemId: true,
              text: true,
              stableQuoteId: true,
              sequenceIndex: true,
              createdAt: true
            },
            orderBy: [
              { interviewId: "asc" },
              { feedbackItemId: "asc" },
              { sequenceIndex: "asc" },
              { createdAt: "asc" }
            ]
          });
          const chunkGroupKey = (c: (typeof chunks)[number]): string => {
            if (c.interviewId) return `i:${c.interviewId}`;
            if (c.feedbackItemId) return `f:${c.feedbackItemId}`;
            return "u:orphan";
          };
          const byGroup = new Map<string, typeof chunks>();
          const groupKeys = new Set<string>();
          for (const c of chunks) {
            const k = chunkGroupKey(c);
            groupKeys.add(k);
            const arr = byGroup.get(k) ?? [];
            arr.push(c);
            byGroup.set(k, arr);
          }
          let text = "=== Analysis chunks (cite bracketed chunk ids only) ===\n";
          for (const gk of [...groupKeys].sort()) {
            const list = byGroup.get(gk) ?? [];
            const heading =
              gk.startsWith("i:") ? `Session ${gk.slice(2)}` : gk.startsWith("f:") ? `Feedback ${gk.slice(2)}` : "Unassigned";
            text += `\n## ${heading}\n`;
            for (const ch of list) {
              const quoteTag = ch.stableQuoteId ? ` quote ${ch.stableQuoteId}` : "";
              const cap = 6000;
              const body = ch.text.slice(0, cap);
              const clipped = ch.text.length > cap;
              text += `\n[${ch.id}]${quoteTag}\n${body}${clipped ? "\n…" : ""}\n`;
            }
          }
          const resolvedChunkIds = chunks.map(c => c.id);
          const sessionInterviewIds = [
            ...new Set(
              chunks.map(c => c.interviewId).filter((id): id is string => id != null)
            )
          ];
          outputs.set(nodeId, {
            kind: "evidence",
            text: text.trim() || "(No chunk rows matched project.)",
            interviewIds: sessionInterviewIds,
            chunkIds: resolvedChunkIds
          });
          break;
        }
        case "input.feedback": {
          const items = await prisma.feedbackItem.findMany({
            where: { projectId: job.projectId },
            take: 80,
            orderBy: { createdAt: "desc" }
          });
          let text = "=== Feedback ===\n";
          for (const f of items) {
            text += `\n- ${f.title ?? "Item"}: ${f.redactedBodyText.slice(0, 500)}\n`;
          }
          outputs.set(nodeId, {
            kind: "evidence",
            text: text.trim() || "(No feedback for project.)",
            interviewIds: []
          });
          break;
        }
        case "input.people": {
          const people = await prisma.participant.findMany({
            where: { projectId: job.projectId },
            take: 100
          });
          let text = "=== People / participants ===\n";
          for (const p of people) {
            text += `\n- ${p.displayName ?? p.email ?? p.id}\n`;
          }
          outputs.set(nodeId, {
            kind: "evidence",
            text: text.trim() || "(No participants.)",
            interviewIds: []
          });
          break;
        }
        case "input.documents": {
          const documentIds = Array.isArray(data.documentIds)
            ? (data.documentIds as unknown[]).filter((x): x is string => typeof x === "string")
            : [];
          if (documentIds.length === 0) {
            outputs.set(nodeId, {
              kind: "evidence",
              text: "(No documents selected.)",
              interviewIds: []
            });
            break;
          }
          const docs = await prisma.projectDocument.findMany({
            where: { projectId: job.projectId, id: { in: documentIds } }
          });
          let text = "=== Documents ===\n";
          for (const d of docs) {
            const md = d.contentMarkdown?.slice(0, 2000) ?? "";
            text += `\n## ${d.title} (${d.kind})\n${md}\n`;
          }
          outputs.set(nodeId, {
            kind: "evidence",
            text: text.trim() || "(No documents matched project.)",
            interviewIds: []
          });
          break;
        }
        case "input.surveys": {
          const surveyInstanceIds = Array.isArray(data.surveyInstanceIds)
            ? (data.surveyInstanceIds as unknown[]).filter(
                (x): x is string => typeof x === "string"
              )
            : [];
          const surveys = await prisma.surveyInstance.findMany({
            where: {
              projectId: job.projectId,
              ...(surveyInstanceIds.length > 0
                ? { id: { in: surveyInstanceIds } }
                : {})
            },
            include: {
              template: {
                select: { id: true, name: true, questions: true }
              }
            },
            take: 100,
            orderBy: { updatedAt: "desc" }
          });
          if (!surveys.length) {
            outputs.set(nodeId, {
              kind: "evidence",
              text: "(No survey / tabular instances found for this project.)",
              interviewIds: []
            });
            break;
          }
          const maxRows =
            typeof data.maxTabularRows === "number" &&
            Number.isFinite(data.maxTabularRows) &&
            data.maxTabularRows > 0
              ? Math.min(5000, Math.floor(data.maxTabularRows))
              : DEFAULT_TABULAR_MAX_ROWS;
          const maxTotalChars =
            typeof data.maxTabularChars === "number" &&
            Number.isFinite(data.maxTabularChars) &&
            data.maxTabularChars > 10_000
              ? Math.min(500_000, Math.floor(data.maxTabularChars))
              : DEFAULT_TABULAR_MAX_CHARS;
          const nodeGlobalColumnOrder = Array.isArray(data.columnOrder)
            ? (data.columnOrder as unknown[]).filter(
                (x): x is string => typeof x === "string"
              )
            : [];
          const rowsById = new Map<string, Record<string, string>[]>();
          for (const s of surveys) {
            rowsById.set(s.id, rowsFromSurveyInstance(s));
          }
          const serialized = serializeSurveyInstancesToEvidence(
            surveys.map(s => ({
              id: s.id,
              name: s.name,
              sourceFileName: s.sourceFileName,
              template: s.template ? { name: s.template.name } : null,
              columnOrder:
                nodeGlobalColumnOrder.length > 0
                  ? nodeGlobalColumnOrder
                  : columnOrderFromMapping(s.columnMapping)
            })),
            rowsById,
            {
              maxRows,
              maxTotalChars,
              includeColumnKeys: null
            }
          );
          outputs.set(nodeId, {
            kind: "evidence",
            text:
              serialized.text ||
              "(Survey instances had no parseable rows; upload CSV or add responses.)",
            interviewIds: [],
            ...(serialized.tabularRowRefs.length > 0
              ? { tabularRowRefs: serialized.tabularRowRefs }
              : {})
          });
          break;
        }
        case "process.filter": {
          const inc = n.incoming;
          const evs: EvidencePayload[] = [];
          for (const r of inc) {
            const p = outputs.get(r.sourceId);
            if (p?.kind === "evidence") evs.push(p);
          }
          const merged =
            evs.length > 0
              ? mergeEvidencePayloads(evs)
              : ({
                  kind: "evidence" as const,
                  text: "",
                  interviewIds: []
                } satisfies EvidencePayload);
          const keyword =
            typeof data.keyword === "string" ? data.keyword.trim() : "";
          const filterInterviewIds = Array.isArray(data.interviewIds)
            ? (data.interviewIds as unknown[]).filter(
                (x): x is string => typeof x === "string"
              )
            : [];
          const filterSurveyInstanceIds = Array.isArray(data.surveyInstanceIds)
            ? (data.surveyInstanceIds as unknown[]).filter(
                (x): x is string => typeof x === "string"
              )
            : [];
          const tabularRowIndexMin =
            typeof data.tabularRowIndexMin === "number" &&
            Number.isFinite(data.tabularRowIndexMin)
              ? Math.floor(data.tabularRowIndexMin)
              : undefined;
          const tabularRowIndexMax =
            typeof data.tabularRowIndexMax === "number" &&
            Number.isFinite(data.tabularRowIndexMax)
              ? Math.floor(data.tabularRowIndexMax)
              : undefined;

          let scopedText = filterTextByTabularScope(merged.text, {
            surveyInstanceIds: filterSurveyInstanceIds,
            tabularRowIndexMin,
            tabularRowIndexMax
          });

          let lines = scopedText.split("\n");
          if (keyword) {
            const low = keyword.toLowerCase();
            lines = lines.filter(l => l.toLowerCase().includes(low));
          }
          if (filterInterviewIds.length) {
            lines = lines.filter(l =>
              filterInterviewIds.some(id => l.includes(id))
            );
          }
          let outText = lines.join("\n");
          const maxItems =
            typeof data.maxItems === "number" ? data.maxItems : undefined;
          let charCapApplied = false;
          if (maxItems && maxItems > 0 && outText) {
            outText = outText.slice(0, maxItems * 400);
            charCapApplied = true;
          }
          const trimmed = outText.trim();
          const tabularRowRefs = tabularRefsStillInText(
            merged.tabularRowRefs,
            trimmed,
            charCapApplied
          );
          outputs.set(nodeId, {
            kind: "evidence",
            text:
              trimmed ||
              "(Filter removed all lines — relax keyword or interview filter.)",
            interviewIds: merged.interviewIds,
            ...(merged.highlightIds && merged.highlightIds.length > 0
              ? { highlightIds: merged.highlightIds }
              : {}),
            ...(merged.chunkIds && merged.chunkIds.length > 0
              ? { chunkIds: merged.chunkIds }
              : {}),
            ...(merged.observationIds && merged.observationIds.length > 0
              ? { observationIds: merged.observationIds }
              : {}),
            ...(tabularRowRefs ? { tabularRowRefs } : {})
          });
          break;
        }
        case "process.llmcode": {
          const inc = n.incoming;
          const evs: EvidencePayload[] = [];
          for (const r of inc) {
            const p = outputs.get(r.sourceId);
            if (p?.kind === "evidence") evs.push(p);
          }
          const merged =
            evs.length > 0
              ? mergeEvidencePayloads(evs)
              : ({
                  kind: "evidence" as const,
                  text: "",
                  interviewIds: []
                } satisfies EvidencePayload);
          const llmcodeData = data as import("./llmcode-processor.js").LlmcodeNodeData;
          const llmcodeModel =
            typeof llmcodeData.modelId === "string" && llmcodeData.modelId.trim()
              ? llmcodeData.modelId.trim()
              : job.model || defaultLlmModel;
          const { runLlmcodeProcessor } = await import("./llmcode-processor.js");
          const out = await runLlmcodeProcessor({
            prisma,
            openaiClient,
            googleApiKey: resolveGoogleGenerativeLanguageApiKey(),
            model: llmcodeModel,
            projectId: job.projectId,
            jobId: job.id,
            workflowNodeId: nodeId,
            interviewIds: merged.interviewIds,
            evidenceText: merged.text,
            data: llmcodeData,
            preferredLanguage:
              resolvePreferredLanguageForNode({ graph, plan, nodeId }) ?? undefined,
            linkSignal: cancelAc.signal
          });
          outputs.set(nodeId, {
            kind: "evidence",
            text: out.text,
            interviewIds: out.interviewIds,
            ...(out.highlightIds && out.highlightIds.length > 0
              ? { highlightIds: out.highlightIds }
              : merged.highlightIds && merged.highlightIds.length > 0
                ? { highlightIds: merged.highlightIds }
                : {}),
            ...(merged.chunkIds && merged.chunkIds.length > 0
              ? { chunkIds: merged.chunkIds }
              : {}),
            ...(merged.observationIds && merged.observationIds.length > 0
              ? { observationIds: merged.observationIds }
              : {})
          });
          const llmcodeOutEdges = graph.edges.filter(e => e.source === nodeId);
          for (const e of llmcodeOutEdges) {
            const target = plan.nodes[e.target];
            if (target?.type !== "output.llmcodeChunks" || !out.preview) continue;
            const rawPreview = JSON.stringify(out.preview, null, 2);
            outputs.set(e.target, {
              kind: "json",
              raw: rawPreview,
              parsed: out.preview
            });
            workflowNodeOutputs[e.target] = {
              type: target.type,
              raw: rawPreview,
              parsed: out.preview,
              persisted: {
                kind: "llmcodeChunks",
                count: out.preview.chunks.length
              }
            };
          }
          break;
        }
        case "process.role": {
          const rolePrompt = await resolveRolePromptFromNodeData(prisma, data);
          outputs.set(nodeId, {
            kind: "role",
            rolePrompt
          });
          break;
        }
        case "engine.llm": {
          const evParts: EvidencePayload[] = [];
          let rolePrompt = await resolveRolePromptFromNodeData(prisma, undefined);
          for (const r of n.incoming) {
            const p = outputs.get(r.sourceId);
            if (r.targetHandle === "role") {
              if (p?.kind === "role") rolePrompt = p.rolePrompt;
              continue;
            }
            if (p?.kind === "evidence") evParts.push(p);
          }
          const mergedEvidence =
            evParts.length > 0 ? mergeEvidencePayloads(evParts) : null;
          const evidenceText =
            mergedEvidence?.text ?? "(No evidence wired.)";
          const scopeInterviewIds = mergedEvidence?.interviewIds ?? [];
          const scopeChunkIds = mergedEvidence?.chunkIds ?? [];
          const upstreamObservationIds =
            collectObservationIdsFromEvidenceUpstream(plan, nodeId);
          const scopeObservationIds = [
            ...new Set([
              ...(mergedEvidence?.observationIds ?? []),
              ...upstreamObservationIds
            ])
          ];

          const modelFromNode =
            typeof (data as Record<string, unknown>).modelId === "string"
              ? String((data as Record<string, unknown>).modelId).trim()
              : "";
          const modelToUse = modelFromNode || job.model || defaultLlmModel;

          const outEdges = graph.edges.filter(e => e.source === nodeId);
          const outputTargets = outEdges
            .map(e => plan.nodes[e.target])
            .filter(
              (t): t is ExecutionPlanNode =>
                !!t && t.type.startsWith("output.")
            );
          const tasksForTokens = [
            ...new Set(
              outputTargets.map(t => outputNodeToTask(t.type).task)
            )
          ];
          const rawMaxTok =
            typeof data.maxTokens === "number" &&
            Number.isFinite(data.maxTokens) &&
            data.maxTokens > 0
              ? data.maxTokens
              : recommendedMaxTokensForWorkflowTasks(
                  modelToUse,
                  tasksForTokens.length > 0 ? tasksForTokens : ["synthesis-long"]
                );
          const workflowOutputCap = clampMaxTokensToModelProfile(
            modelToUse,
            rawMaxTok
          );
          const emitRecommendations = outputTargets.some(
            t => outputNodeToTask(t.type).task === "create-recommendations"
          );
          if (
            emitRecommendations &&
            evidenceUpstreamUsesObservationInput(plan, nodeId) &&
            scopeObservationIds.length === 0
          ) {
            throw new Error(
              "This workflow uses observation inputs for recommendations but no observation ids were found on the wired evidence path. Select at least one observation on the input node and re-run."
            );
          }

          const temp =
            typeof data.temperature === "number" ? data.temperature : 0.3;

          if (
            !isWorkflowLlmConfigured(
              openaiClient,
              resolveGoogleGenerativeLanguageApiKey(),
              modelToUse
            )
          ) {
            for (const e of outEdges) {
              const target = plan.nodes[e.target];
              if (
                !target ||
                !target.type.startsWith("output.")
              ) {
                continue;
              }
              outputs.set(e.target, {
                kind: "json",
                raw: "stub",
                parsed: null
              });
              workflowNodeOutputs[e.target] = {
                type: target.type,
                raw: "(stub — no LLM configured)",
                ...(scopeObservationIds.length > 0
                  ? { sourceObservationIds: scopeObservationIds }
                  : {})
              };
            }
            break;
          }

          const taskBundle = outputTargets
            .map(t => outputNodeToTask(t.type).task)
            .join(", ");

          let evidenceForPrompt = evidenceText;
          const forcedLang =
            resolvePreferredLanguageForNode({ graph, plan, nodeId }) ?? null;
          const lang = forcedLang ?? detectDominantEvidenceLanguage(evidenceText);

          if (isRagEmbeddingConfigured()) {
            try {
              const qVecText = [
                job.project?.name ?? "",
                `Workflow outputs: ${taskBundle || "synthesis"}`,
                evidenceText.slice(0, 4000)
              ].join("\n");
              const [qv] = await embedTextsForRag([qVecText.slice(0, 8000)]);
              if (qv?.length) {
                const rows = await searchUnifiedProjectRetrieval(prisma, {
                  projectId: job.projectId,
                  queryVector: normalizeEmbeddingForStorage(qv),
                  queryText: qVecText,
                  limit: 8
                });
                const block = formatUnifiedRetrievalForPrompt(rows, {
                  maxTotalChars: 6000
                });
                if (block.trim()) {
                  evidenceForPrompt = `=== Postgres retrieval (local RAG) ===\n${block}\n\n${evidenceText}`;
                }
              }
            } catch (e) {
              console.warn("[workflow] unified retrieval augment failed", e);
            }
          }

          if (isOpenVikingEnabled() && isOpenVikingSupplementalEnabled()) {
            console.info(
              "[workflow] OpenViking augment (engine.llm)",
              "nodeId=",
              nodeId,
              "synthesisJobId=",
              job.id
            );
            const qText = [
              job.project?.name ?? "",
              `Workflow outputs: ${taskBundle || "synthesis"}`,
              evidenceText.slice(0, 2500)
            ].join("\n");
            const aug = await augmentPromptWithOpenViking({
              projectId: job.projectId,
              jobId: job.id,
              queryText: qText,
              promptContext: evidenceText,
              rolePrompt,
              taskInstruction: taskBundle || "Workflow synthesis",
              resourceSubpath: `llm-${slugifyForResourceSegment(nodeId)}/`
            });
            workflowLlmOpenVikingByNodeId[nodeId] = aug.trace;
            workflowOpenVikingAggregate = {
              ...aug.trace,
              workflowLlmByNodeId: { ...workflowLlmOpenVikingByNodeId }
            };
            if (aug.prefix.trim()) {
              evidenceForPrompt = `${aug.prefix}\n\n${evidenceForPrompt}`;
            }
          }

          for (const e of outEdges) {
            const target = plan.nodes[e.target];
            if (!target) continue;
            if (!target.type.startsWith("output.")) continue;
            const { task, json } = outputNodeToTask(target.type);
            const taskInstruction =
              task === "create-recommendations" && scopeObservationIds.length > 0
                ? taskInstructionForWorkflowTask(task, {
                    recommendationObservationScopeIds: scopeObservationIds
                  })
                : taskInstructionForWorkflowTask(task);
            const userContentFull = `${evidenceForPrompt}\n\n=== Task ===\n${taskInstruction}`;
            if (userContentFull.length > 30000) {
              console.warn(
                `[workflow] engine.llm user message truncated: ${userContentFull.length} chars (cap 30000; task=${task})`
              );
            }
            const userContent = userContentFull.slice(0, 30000);
            const layerContract =
              task === "extract-observations" || task === "extract-themes"
                ? WORKFLOW_OBSERVATION_SYSTEM_CONTRACT
                : task === "create-recommendations"
                  ? WORKFLOW_RECOMMENDATION_SYSTEM_CONTRACT
                  : "";
            const systemCombined = `${strictLanguageSystemRule(lang)}${
              layerContract ? `\n\n${layerContract}` : ""
            }\n\n${rolePrompt}\n\nYour task: ${taskInstruction}`;
            const wfBudget = budgetForTask("synthesis_workflow");
            const structuredSpec = json ? workflowStructuredSchemasForTask(task) : null;
            const doCall = async () =>
              runWithLlmTimeout(
                workflowLlmTimeoutMs(),
                "Workflow LLM completion",
                signal =>
                  chatCompletionWorkflow({
                    openaiClient,
                    googleApiKey: resolveGoogleGenerativeLanguageApiKey(),
                    model: modelToUse,
                    system: systemCombined,
                    user: userContent,
                    maxTokens: workflowOutputCap,
                    temperature: temp,
                    signal,
                    responseFormatJsonObject: json,
                    jobType: "workflow_synthesis",
                    step: `engine_llm_${task}`
                  }),
                { linkSignal: cancelAc.signal }
              );
            let raw = "";
            let parsed: unknown = null;

            if (json && structuredSpec && !isGeminiModel(modelToUse)) {
              const cascade = openAiCascadeForWorkflowModel(modelToUse);
              const tempClamped = Math.min(temp, wfBudget.temperature);
              const structuredParams = {
                model: modelToUse,
                system: systemCombined,
                user: userContent,
                maxTokens: workflowOutputCap,
                temperature: tempClamped,
                jobType: "workflow_synthesis" as const,
                step: `engine_llm_${task}`,
                schema: structuredSpec.schema,
                jsonSchema: structuredSpec.jsonSchema,
                schemaName: structuredSpec.schemaName,
                taskLabel: `workflow_${task}`,
                strictJsonSchema: true
              };

              const structRes = (await runWithLlmTimeout(
                workflowLlmTimeoutMs(),
                "Workflow structured JSON",
                signal => {
                  if (cascade.length > 0) {
                    return completeStructuredJsonWithCascade(cascade, {
                      ...structuredParams,
                      signal
                    });
                  }
                  const env = getChatCompletionEnv();
                  if (!openaiClient || !env?.baseUrl) {
                    return Promise.resolve({
                      ok: false as const,
                      raw: "",
                      error: "no_lm_target",
                      path: "none"
                    });
                  }
                  return completeStructuredJson(openaiClient, {
                    ...structuredParams,
                    baseUrl: env.baseUrl,
                    apiKey: env.apiKey,
                    signal
                  });
                },
                { linkSignal: cancelAc.signal }
              )) as StructuredJsonResult<Record<string, unknown>>;

              if (structRes.ok) {
                raw = structRes.raw;
                parsed = structRes.data;
              } else {
                console.warn(
                  `[workflow] structured JSON failed task=${task} path=${structRes.path} err=${String(structRes.error).slice(0, 240)}; falling back to json_object`
                );
                raw = await doCall();
                parsed = parseWorkflowLlmJson(raw);
                if (!parsed) {
                  raw = await doCall();
                  parsed = parseWorkflowLlmJson(raw);
                }
              }
            } else {
              raw = await doCall();
              if (json) {
                parsed = parseWorkflowLlmJson(raw);
                if (!parsed) {
                  raw = await doCall();
                  parsed = parseWorkflowLlmJson(raw);
                }
              }
            }
            if (json) {
              if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
                const po = parsed as Record<string, unknown>;
                assignStableIdsForTask(task, po);
                if (target.type === "output.observations" || target.type === "output.themes") {
                  sanitizeWorkflowObservationsPayload(po, {});
                  enrichEvidenceSuggestions(po, "observations");
                  const { ensureWorkflowObservationsEvidence } = await import(
                    "./synthesis-impl.js"
                  );
                  await ensureWorkflowObservationsEvidence({
                    prisma,
                    openaiClient,
                    modelToUse,
                    projectId: job.projectId,
                    interviewIds: scopeInterviewIds,
                    scopeChunkIds,
                    parsed: po,
                    extractHighlightsForThemeFocus: analyzeInterviewForThemeFocus
                  });
                } else if (target.type === "output.recommendations") {
                  sanitizeWorkflowRecommendationsPayload(po, {});
                }
              }
            }
            outputs.set(e.target, { kind: "json", raw, parsed });
            workflowNodeOutputs[e.target] = {
              type: target.type,
              raw: typeof raw === "string" ? raw.slice(0, 120000) : "",
              ...(json && parsed !== undefined ? { parsed } : {}),
              ...(scopeObservationIds.length > 0
                ? { sourceObservationIds: scopeObservationIds }
                : {})
            };
          }
          outputs.set(nodeId, { kind: "noop" });
          break;
        }
        case "output.observations":
        case "output.themes":
        case "output.llmcodeChunks":
          break;
        case "output.journey":
        case "output.synthesis":
        case "output.iaTree":
        case "output.recommendations":
        case "output.roadmap":
        case "output.personas": {
          const pay = outputs.get(nodeId);
          const baseOut = workflowNodeOutputs[nodeId] ?? { type: n.type };
          if (n.type === "output.journey" && pay?.kind === "json" && pay.parsed) {
            const p = pay.parsed as { journey?: any[] };
            const steps = Array.isArray(p.journey) ? p.journey : [];
            let order = 0;
            const createdIds: string[] = [];
            for (const s of steps) {
              const row = await prisma.journeyStep.create({
                data: {
                  projectId: job.projectId,
                  stage: String(s.stage ?? "Stage").slice(0, 500),
                  userGoal: s.userGoal ? String(s.userGoal) : null,
                  touchpoints: s.touchpoints ? String(s.touchpoints) : null,
                  painPoints: s.painPoints ? String(s.painPoints) : null,
                  opportunities: s.opportunities ? String(s.opportunities) : null,
                  sortOrder: order++,
                  sourceSynthesisJobId: job.id
                }
              });
              createdIds.push(row.id);
            }
            workflowNodeOutputs[nodeId] = {
              ...baseOut,
              persisted: {
                kind: "journey",
                count: createdIds.length,
                ids: createdIds
              }
            };
          } else if (
            n.type === "output.personas" &&
            pay?.kind === "json" &&
            pay.parsed &&
            typeof pay.parsed === "object"
          ) {
            const parsedPersonas = pay.parsed as { personas?: unknown[] };
            const items = Array.isArray(parsedPersonas.personas)
              ? parsedPersonas.personas
              : [];
            const createdIds: string[] = [];
            let order = 0;
            for (const raw of items) {
              if (!raw || typeof raw !== "object") continue;
              const p = raw as Record<string, unknown>;
              const name =
                typeof p.name === "string" && p.name.trim()
                  ? p.name.trim().slice(0, 500)
                  : "";
              if (!name) continue;
              const row = await prisma.persona.create({
                data: {
                  projectId: job.projectId,
                  name,
                  demographics:
                    typeof p.demographics === "string" ? p.demographics : null,
                  behaviors: typeof p.behaviors === "string" ? p.behaviors : null,
                  goals: wfAsStringArray(p.goals) as Prisma.InputJsonValue,
                  painPoints: wfAsStringArray(p.painPoints) as Prisma.InputJsonValue,
                  quoteHints: wfAsStringArray(p.quoteHints) as Prisma.InputJsonValue,
                  sortOrder: order++,
                  sourceSynthesisJobId: job.id
                }
              });
              createdIds.push(row.id);
            }
            workflowNodeOutputs[nodeId] = {
              ...baseOut,
              persisted: {
                kind: "personas",
                count: createdIds.length,
                ids: createdIds
              }
            };
          } else if (n.type === "output.synthesis" && pay) {
            const rawText =
              pay.kind === "json"
                ? typeof pay.raw === "string"
                  ? pay.raw
                  : JSON.stringify(pay.parsed)
                : "";
            const docTitle = deriveExecutiveDocumentTitle(rawText, "Executive synthesis");
            const doc = await prisma.projectDocument.create({
              data: {
                projectId: job.projectId,
                title: docTitle,
                kind: "synthesis-pro-long",
                status: "completed",
                origin: "pro_workbench",
                contentMarkdown: rawText || "(empty)",
                contentJson:
                  pay.kind === "json" && pay.parsed && typeof pay.parsed === "object"
                    ? (pay.parsed as object)
                    : undefined,
                sourceSynthesisJobId: job.id
              }
            });
            workflowNodeOutputs[nodeId] = {
              ...baseOut,
              persisted: {
                kind: "document",
                count: 1,
                ids: [doc.id]
              }
            };
          } else if (n.type === "output.iaTree" && pay?.kind === "json" && pay.parsed) {
            const p = pay.parsed as { tree?: { label: string; children?: any[] } };
            const root = p.tree;
            if (root?.label) {
              const tree = await prisma.iaTree.create({
                data: {
                  projectId: job.projectId,
                  title: String(root.label).slice(0, 500),
                  sourceSynthesisJobId: job.id
                }
              });
              async function walk(
                node: { label: string; children?: any[] },
                parentId: string | null,
                ord: number
              ): Promise<void> {
                const row = await prisma.iaTreeNode.create({
                  data: {
                    treeId: tree.id,
                    parentId,
                    label: String(node.label).slice(0, 500),
                    sortOrder: ord
                  }
                });
                const kids = Array.isArray(node.children) ? node.children : [];
                let i = 0;
                for (const c of kids) {
                  if (c && typeof c === "object" && c.label) {
                    await walk(c, row.id, i++);
                  }
                }
              }
              await walk(root, null, 0);
              workflowNodeOutputs[nodeId] = {
                ...baseOut,
                persisted: {
                  kind: "iaTree",
                  count: 1,
                  ids: [tree.id]
                }
              };
            }
          } else if (
            n.type === "output.recommendations" &&
            pay?.kind === "json" &&
            pay.parsed &&
            typeof pay.parsed === "object"
          ) {
            const parsed = pay.parsed as { roadmapItems?: unknown[]; recommendations?: unknown[] };
            const items = Array.isArray(parsed.recommendations)
              ? parsed.recommendations
              : Array.isArray(parsed.roadmapItems)
                ? parsed.roadmapItems
                : [];
            const srcObs =
              baseOut.sourceObservationIds?.filter(Boolean) ?? [];
            const createdIds: string[] = [];
            for (const raw of items) {
              if (!raw || typeof raw !== "object") continue;
              const row = raw as {
                title?: unknown;
                name?: unknown;
                description?: unknown;
                rationale?: unknown;
                summary?: unknown;
                status?: unknown;
                priority?: unknown;
                effort?: unknown;
              };
              const title =
                typeof row.title === "string"
                  ? row.title.trim().slice(0, 500)
                  : typeof row.name === "string"
                    ? row.name.trim().slice(0, 500)
                    : "";
              const description =
                typeof row.description === "string"
                  ? row.description.trim().slice(0, 8000)
                  : typeof row.rationale === "string"
                    ? row.rationale.trim().slice(0, 8000)
                    : typeof row.summary === "string"
                      ? row.summary.trim().slice(0, 8000)
                      : "";
              if (!title && !description) continue;
              const priority =
                typeof row.priority === "string" && row.priority.trim()
                  ? row.priority.trim().slice(0, 50)
                  : null;
              const effort =
                typeof row.effort === "string" && row.effort.trim()
                  ? row.effort.trim().slice(0, 50)
                  : null;
              const rowRecord = row as Record<string, unknown>;
              const obsForRow =
                srcObs.length > 0
                  ? filterRecommendationRowObservationIds(rowRecord, srcObs)
                  : [];
              if (srcObs.length > 0 && obsForRow.length === 0) continue;
              const created = await prisma.recommendation.create({
                data: {
                  projectId: job.projectId,
                  title: title || "Recommendation",
                  description: description || null,
                  status:
                    typeof row.status === "string" && row.status.trim()
                      ? row.status.trim().slice(0, 50)
                      : "backlog",
                  priority,
                  effort,
                  sourceObservationIds: obsForRow,
                  sourceSynthesisJobId: job.id
                }
              });
              createdIds.push(created.id);
              if (obsForRow.length > 0) {
                await linkObservationsToRecommendation(
                  prisma,
                  job.projectId,
                  created.id,
                  obsForRow
                );
              }
            }
            workflowNodeOutputs[nodeId] = {
              ...baseOut,
              persisted: {
                kind: "recommendations",
                count: createdIds.length,
                ids: createdIds
              }
            };
          } else if (
            n.type === "output.roadmap" &&
            pay?.kind === "json" &&
            pay.parsed &&
            typeof pay.parsed === "object"
          ) {
            const parsed = pay.parsed as { roadmapItems?: unknown[] };
            const items = Array.isArray(parsed.roadmapItems) ? parsed.roadmapItems : [];
            const createdIds: string[] = [];
            for (const raw of items) {
              if (!raw || typeof raw !== "object") continue;
              const row = raw as {
                title?: unknown;
                description?: unknown;
                status?: unknown;
              };
              const title =
                typeof row.title === "string" ? row.title.trim().slice(0, 500) : "";
              const description =
                typeof row.description === "string"
                  ? row.description.trim().slice(0, 8000)
                  : "";
              if (!title && !description) continue;
              const created = await prisma.roadmapItem.create({
                data: {
                  projectId: job.projectId,
                  title: title || "Roadmap item",
                  description: description || null,
                  status:
                    typeof row.status === "string" && row.status.trim()
                      ? row.status.trim().slice(0, 50)
                      : "backlog"
                }
              });
              createdIds.push(created.id);
            }
            workflowNodeOutputs[nodeId] = {
              ...baseOut,
              persisted: {
                kind: "roadmap",
                count: createdIds.length,
                ids: createdIds
              }
            };
          }
          break;
        }
        default:
          outputs.set(nodeId, { kind: "noop" });
      }
    }

    let lastRaw = "";
    for (const e of graph.edges) {
      const p = outputs.get(e.target);
      if (p?.kind === "json" && typeof p.raw === "string") lastRaw = p.raw;
    }

    const summary = {
      templateId: job.templateId ?? null,
      nodeCount: graph.nodes.length,
      edgeCount: graph.edges.length
    };

    const workflowTabularEvidenceByNode: Record<string, TabularRowRef[]> = {};
    for (const [nid, p] of outputs.entries()) {
      if (p.kind === "evidence" && p.tabularRowRefs && p.tabularRowRefs.length > 0) {
        workflowTabularEvidenceByNode[nid] = p.tabularRowRefs;
      }
    }

    let openVikingTraceForJob: OpenVikingSynthesisTrace | null =
      workflowOpenVikingAggregate;
    if (isOpenVikingEnabled()) {
      const outputTypes = [
        ...new Set(Object.values(workflowNodeOutputs).map(o => o.type))
      ].join(", ");
      const tabularRowTotal = Object.values(workflowTabularEvidenceByNode).reduce(
        (a, r) => a + r.length,
        0
      );
      console.info(
        "[workflow] OpenViking final ingest (workbench results); detailed phases: grep workbench-ingest",
        "synthesisJobId=",
        job.id
      );
      const wrTrace = await ingestWorkflowWorkbenchResults({
        projectId: job.projectId,
        jobId: job.id,
        queryText: [
          job.project?.name ?? "",
          "Pro workbench workflow completed; node output types:",
          outputTypes,
          tabularRowTotal > 0
            ? `Tabular survey rows referenced in evidence: ${tabularRowTotal} (for RAG grounding).`
            : ""
        ]
          .filter(Boolean)
          .join("\n"),
        workflowSummaryJson: JSON.stringify(summary, null, 2),
        nodeOutputsJson: JSON.stringify(
          truncateWorkflowNodeOutputsForOpenViking(workflowNodeOutputs),
          null,
          2
        )
      });
      openVikingTraceForJob = openVikingTraceForJob
        ? { ...openVikingTraceForJob, workbenchResults: wrTrace }
        : wrTrace;
    }

    try {
      await indexSynthesisWorkflowArtifacts(prisma, {
        projectId: job.projectId,
        jobId: job.id,
        workflowNodeOutputs
      });
    } catch (e) {
      console.warn("[workflow] artifact retrieval index failed", e);
    }

    await prisma.synthesisJob.update({
      where: { id: job.id },
      data: {
        status: "completed",
        completedAt: new Date(),
        statusDetail: "workflow-ok",
        rawOutput: lastRaw.slice(0, 120000),
        outputData: attachOpenVikingTrace(
          {
            workflowSummary: summary,
            outputType: "workflow",
            workflowNodeOutputs,
            ...(Object.keys(workflowTabularEvidenceByNode).length > 0
              ? { workflowTabularEvidenceByNode }
              : {})
          },
          openVikingTraceForJob
        ) as object,
        outputType: "workflow"
      }
    });
  } catch (err) {
    if (err instanceof WorkflowCanceledError || cancelAc.signal.aborted) {
      await prisma.synthesisJob.update({
        where: { id: job.id },
        data: {
          status: "canceled",
          completedAt: new Date(),
          statusDetail: "canceled-by-user",
          outputData: {
            outputType: "workflow",
            workflowSummary: {
              templateId: job.templateId ?? null,
              canceled: true
            },
            workflowNodeOutputs
          } as object
        }
      });
    } else {
      console.error("[workflow] failed", err);
      await prisma.synthesisJob.update({
        where: { id: job.id },
        data: {
          status: "failed",
          statusDetail: err instanceof Error ? err.message : String(err)
        }
      });
    }
  } finally {
    if (pollHandle) clearInterval(pollHandle);
  }
}
