import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@web/lib/prisma";
import { buildProjectMemoryDigestForChat } from "@db/project-memory-digest";
import { PROJECT_CHAT_MEMORY_OVERVIEW_MAX } from "@db/openviking-memory-caps";
import OpenAI from "openai";
import type { ChatAnswerSegment } from "@domain/research-ai/chat-segments";
import { finalizeChatSegmentsForGlobalCitations } from "@domain/research-ai/global-segment-citations";
import {
  dedupeOpenVikingHitsByCanonicalId,
  formatFindContext,
  isOpenVikingEnabled,
  MAX_CHARS_PER_HIT,
  openVikingEvidenceGraphTargetUri,
  openVikingFindAtTarget,
  openVikingFindScoped,
  openVikingHealth,
  openVikingInterviewTargetUri,
  openVikingMemoryTargetUri,
  openVikingOptsFromRequest,
  openVikingOverviewAtTarget,
  openVikingProjectTargetUri,
  openVikingSynthesisTargetUri
} from "@web/lib/openviking-chat";
import {
  buildEvidenceChainForChunk,
  buildEvidenceChainForObservation,
  buildEvidenceChainForRecommendation,
  parseEvidenceGraphUri
} from "@web/lib/evidence-chain-chat";
import { openViking02ContextHoverDescription } from "@web/lib/openviking-02-context-read";
import {
  DEFAULT_PROJECT_CHAT_MODEL,
  resolveProjectChatModelId
} from "@web/lib/project-chat-models";
import { getGroqChatEnvIfConfigured, getLocalLmChatEnv } from "@ai/chat-completion-env";
import { classifyModelProvider } from "@ai/llm-openai-cascade-utils";
import { chatSourceStableKey } from "@web/lib/chat-source-stable-key";
import type { ProjectChatSource } from "@web/components/project-chat-sources-context";
import { alignProjectSourcesToGlobalGroundingOrder } from "@web/lib/align-citation-project-sources";
import { mergeChatSourcesForCitationResponse } from "@web/lib/chat-sources-citation-order";
import type { ProjectChatLlmResolution } from "@ai/project-chat-llm-routing";
import { resolveProjectChatLlm } from "@ai/project-chat-llm-routing";
import {
  computeLlmModelCatalog,
  projectChatProviderHintFromCatalog,
  resolveModelIdWithReachability
} from "@ai/llm-model-catalog";
import { clampMaxTokensToModelProfile } from "@ai/llm-model-profiles";
import { isSafeLocalModeEnabled } from "@ai/safe-local-mode";
import {
  embedTextsForRag,
  isRagEmbeddingConfigured,
  normalizeEmbeddingForRag
} from "@ai/embeddings-rag";
import { isOpenVikingSupplementalEnabled } from "@ai/openviking-endpoint";
import { RESEARCH_EMBEDDING_DIMENSION, searchSimilarEmbeddings, type SimilarEmbeddingRow } from "@db/rag";
import {
  formatEvidenceRowsForPrompt,
  formatUnifiedRetrievalForPrompt,
  searchUnifiedProjectRetrieval,
  type UnifiedRetrievalRow
} from "@db/unified-project-retrieval";
import { extractTranscriptAndCodeLabelsFromArtifactBlob } from "@web/lib/artifact-source-display";
import { runGroundedChatLayers } from "@web/server/research-ai/chat/orchestrator";
import { hydrateEvidenceSourcesToChunks } from "@web/server/research-ai/hydrate-chat-sources";
import { buildRetrievalEvidenceChatSources } from "@web/server/research-ai/retrieval-evidence-chat-sources";
import { searchChunks } from "@web/server/research-ai/services/chunks";
import {
  groundingSourceToProjectChatSource,
  groundingSourcesToChatSources
} from "@web/server/research-ai/grounding-sources-to-chat";
import { isEvidenceSurfacedChatSourceRow } from "@web/lib/project-chat-evidence-sources";

type RouteParams = {
  params: Promise<{ projectId: string }>;
};

function projectChatLlmRoutingLog(
  routing: ProjectChatLlmResolution
): { llmSource: string; llmBaseUrl: string } {
  if (routing.kind === "google_gemini") {
    return {
      llmSource: "google_gemini",
      llmBaseUrl: "https://generativelanguage.googleapis.com"
    };
  }
  return { llmSource: routing.env.source, llmBaseUrl: routing.env.baseUrl };
}

function shortLabelFromUri(uri: string): string {
  const u = uri.trim();
  if (!u) return "source";
  try {
    if (u.startsWith("http://") || u.startsWith("https://")) {
      const parsed = new URL(u);
      const host = parsed.hostname.replace(/^www\./i, "");
      const base = host.split(".")[0];
      return (base || host).slice(0, 28) || u.slice(0, 24);
    }
  } catch {
    /* fall through */
  }
  const tail = u.split(/[/\\]/).filter(Boolean).pop() ?? u;
  return tail.replace(/\.(md|txt)$/i, "").slice(0, 32) || u.slice(0, 24);
}

type OpenVikingHitLike = {
  uri?: string;
  path?: string;
  score?: number;
  snippet?: string;
  text?: string;
  content?: string;
  summary?: string;
  title?: string;
  name?: string;
  abstract?: string;
  [key: string]: unknown;
};

/** Keep full hit titles/abstracts for the sources drawer (no 200-char cut mid-word). */
function titleFromHit(hit: OpenVikingHitLike, label: string): string | null {
  const cap = 12_000;
  const t = hit.title;
  if (typeof t === "string" && t.trim()) return t.trim().slice(0, cap);
  const n = hit.name;
  if (typeof n === "string" && n.trim()) return n.trim().slice(0, cap);
  const a = hit.abstract;
  if (typeof a === "string" && a.trim()) return a.trim().slice(0, cap);
  return label.length > 0 ? label : null;
}

const MessageSchema = z.object({
  role: z.enum(["user", "assistant", "system"]).optional(),
  content: z.string().optional(),
  parts: z
    .array(
      z.object({
        type: z.string(),
        text: z.string().optional()
      })
    )
    .optional()
});

/**
 * POST body:
 * - model: optional chat model id
 * - messages: turns; last user message is the question (max 4000 chars per message content)
 */
const BodySchema = z.object({
  model: z.string().optional(),
  /** Catalog `providerKind` so the server can route local vs Groq vs Gemini in one deployment. */
  modelProvider: z.string().optional(),
  messages: z.array(MessageSchema).default([])
});

type ChatSourceRow = {
  uri: string;
  label: string;
  title: string | null;
  score: number | null;
  snippet: string;
  previewSnippet: string;
  chain?: { kind: string; id: string; title: string; quoteId?: string }[];
  chainPromptQuote?: string;
  links?: { chunkPath?: string; interviewPath?: string; recommendationPath?: string };
  fetchUri?: string;
  sourceMeta?: ProjectChatSource["sourceMeta"];
};

function composePerplexityStyleAnswer(
  answer: string,
  segments: ChatAnswerSegment[]
): string {
  const supporting = segments
    .filter(seg => seg.type === "text" || seg.type === "quote" || seg.type === "bullets")
    .map(seg => seg.content.trim())
    .filter(Boolean);
  if (supporting.length > 0) {
    return supporting.join("\n\n");
  }
  return answer.trim();
}


function dedupeChatSourcesPreserveOrder(sources: ChatSourceRow[]): ChatSourceRow[] {
  const byKey = new Map<string, ChatSourceRow>();
  const order: string[] = [];
  for (const s of sources) {
    const key = chatSourceStableKey(s.uri, s.fetchUri);
    if (!byKey.has(key)) {
      order.push(key);
      byKey.set(key, s);
      continue;
    }
    const prev = byKey.get(key)!;
    const sc = s.score ?? -1;
    const psc = prev.score ?? -1;
    if (sc > psc) byKey.set(key, s);
  }
  return order.map(k => byKey.get(k)!);
}

type NormalizedMessage = { role: "user" | "assistant" | "system"; content: string };

function normalizeMessages(raw: z.infer<typeof MessageSchema>[]): NormalizedMessage[] {
  return raw
    .map(m => {
      const role: NormalizedMessage["role"] =
        m.role === "assistant" || m.role === "system" ? m.role : "user";
      const fromContent = (m.content ?? "").trim();
      const fromParts = (m.parts ?? [])
        .filter(p => p.type === "text" && typeof p.text === "string")
        .map(p => p.text ?? "")
        .join("")
        .trim();
      const content = (fromContent || fromParts).slice(0, 4000);
      return { role, content };
    })
    .filter(m => m.content.length > 0);
}

function lastUserQuestion(messages: NormalizedMessage[]): string {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const m = messages[i];
    if (m.role === "user" && m.content.trim()) {
      return m.content.trim().slice(0, 4000);
    }
  }
  return "";
}

function projectChatDebugEnabled(): boolean {
  const a = process.env.PROJECT_CHAT_DEBUG?.toLowerCase().trim();
  const b = process.env.NEXT_PUBLIC_PROJECT_CHAT_DEBUG?.toLowerCase().trim();
  return a === "1" || a === "true" || b === "1" || b === "true";
}

/** Cap system prompt for local `num_ctx`; full prompt is still measured for debug stats. */
const MAX_PROJECT_CHAT_SYSTEM_CHARS = 24_000;

function capSystemPromptForLlm(fullSystem: string): { text: string; truncated: boolean } {
  if (fullSystem.length <= MAX_PROJECT_CHAT_SYSTEM_CHARS) {
    return { text: fullSystem, truncated: false };
  }
  return {
    text: `${fullSystem.slice(0, MAX_PROJECT_CHAT_SYSTEM_CHARS)}\n\n[SYSTEM_PROMPT_TRUNCATED]`,
    truncated: true
  };
}

function projectChatTimeoutMs(): number {
  const raw = process.env.PROJECT_CHAT_LLM_TIMEOUT_MS?.trim();
  const n = raw ? Number.parseInt(raw, 10) : Number.NaN;
  if (Number.isFinite(n) && n >= 10_000 && n <= 600_000) return n;
  return 240_000;
}

export async function POST(request: Request, { params }: RouteParams) {
  if (isSafeLocalModeEnabled()) {
    return NextResponse.json(
      {
        error:
          "Project chat is disabled in SAFE_LOCAL_MODE. This deployment allows manual-only workflows."
      },
      { status: 403 }
    );
  }
  const { projectId } = await params;
  const ovOpts = openVikingOptsFromRequest(request);
  const json = await request.json().catch(() => ({}));
  const parsed = BodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }
  const normalizedMessages = normalizeMessages(parsed.data.messages);

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: {
      id: true,
      name: true,
      summary: true,
      status: true,
      productArea: true,
      organization: { select: { slug: true } }
    }
  });
  if (!project) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const requestedModelRaw =
    typeof parsed.data.model === "string" ? parsed.data.model.trim() : "";
  const modelIdResolved = resolveProjectChatModelId(
    requestedModelRaw || DEFAULT_PROJECT_CHAT_MODEL,
    {
      allowUnknownModelId: true
    }
  );
  if (requestedModelRaw && modelIdResolved !== requestedModelRaw) {
    return NextResponse.json(
      {
        error: `Unsupported model id: ${requestedModelRaw}`
      },
      { status: 422 }
    );
  }
  const catalog = await computeLlmModelCatalog();
  const reachCtx = {
    hasGroq: Boolean(getGroqChatEnvIfConfigured()),
    hasLocalOpenAi: Boolean(getLocalLmChatEnv()),
    hasGoogleGemini: Boolean(
      process.env.GOOGLE_API_KEY?.trim() || process.env.GOOGLE_AI_API_KEY?.trim()
    )
  };
  const providerFromBody = (parsed.data.modelProvider ?? "").trim().toLowerCase();
  const catalogProviderHint = projectChatProviderHintFromCatalog(
    modelIdResolved,
    catalog
  );
  /** Body wins; catalog supplies plain Groq ids; slash-shaped ids (e.g. meta-llama/…) infer as Groq. */
  const providerHint =
    providerFromBody ||
    catalogProviderHint ||
    (classifyModelProvider(modelIdResolved) === "groq"
      ? "groq"
      : classifyModelProvider(modelIdResolved) === "google"
        ? "google"
        : "");
  const wantsGroq = providerHint === "groq";
  const wantsGoogle = providerHint === "google";

  // Provider hint from the UI must win over heuristic reachability checks.
  // Groq model ids are often plain strings (no `/`), so they would otherwise look “local-shaped”.
  const reach = wantsGroq
    ? reachCtx.hasGroq
      ? { modelId: modelIdResolved }
      : {
          modelId: resolveModelIdWithReachability({
            requestedModelId: DEFAULT_PROJECT_CHAT_MODEL,
            catalog,
            ctx: reachCtx
          }).modelId,
          swapped: {
            from: modelIdResolved,
            to: resolveModelIdWithReachability({
              requestedModelId: DEFAULT_PROJECT_CHAT_MODEL,
              catalog,
              ctx: reachCtx
            }).modelId,
            reason: "model_provider_groq_without_key"
          }
        }
    : wantsGoogle
      ? resolveModelIdWithReachability({
          requestedModelId: modelIdResolved,
          catalog,
          ctx: reachCtx
        })
      : resolveModelIdWithReachability({
          requestedModelId: modelIdResolved,
          catalog,
          ctx: reachCtx
        });

  if (requestedModelRaw && reach.swapped) {
    return NextResponse.json(
      {
        error: `The selected model cannot run in this environment: ${modelIdResolved}. (${reach.swapped.reason})`,
        modelUnavailable: reach.swapped
      },
      { status: 422 }
    );
  }

  const modelId = reach.modelId;
  const smallModelProfile = /qwen3\.5:(?:0\.8b|2b)/i.test(modelId);
  const userQuestion = lastUserQuestion(normalizedMessages);
  if (!userQuestion) {
    return NextResponse.json({ error: "Missing user question" }, { status: 400 });
  }

  const routing = resolveProjectChatLlm(
    modelId,
    providerHint || (parsed.data.modelProvider ?? "").trim().toLowerCase() || undefined
  );
  if (!routing) {
    return NextResponse.json(
      {
        error:
          "Missing LLM config on server: set LM_SERVER_BASE_URL and LM_SERVER_API_KEY for local models, GROQ_API_KEY for Groq, or GOOGLE_API_KEY / GOOGLE_AI_API_KEY for Gemini."
      },
      { status: 503 }
    );
  }
  const { llmSource, llmBaseUrl } = projectChatLlmRoutingLog(routing);

  let retrievalBlock = "";
  let postgresRetrievalBlock = "";
  let overviewBlock = "";
  let retrievalState = "postgres_unified_skipped_no_embedding_env";
  let unifiedHits: UnifiedRetrievalRow[] = [];
  let evidenceEmbeddingHits: SimilarEmbeddingRow[] = [];
  let hitsForUi: Awaited<ReturnType<typeof openVikingFindScoped>> = [];

  try {
    overviewBlock = await buildProjectMemoryDigestForChat(prisma, projectId, {});
  } catch {
    overviewBlock = "(project digest unavailable)";
  }

  if (isRagEmbeddingConfigured()) {
    try {
      const [qvRaw] = await embedTextsForRag([userQuestion.slice(0, 8000)]);
      const qv = normalizeEmbeddingForRag(qvRaw ?? []);
      if (qv.length === RESEARCH_EMBEDDING_DIMENSION) {
        evidenceEmbeddingHits = await searchSimilarEmbeddings(prisma, {
          projectId,
          queryVector: qv,
          limit: 14
        });
        unifiedHits = await searchUnifiedProjectRetrieval(prisma, {
          projectId,
          queryVector: qv,
          queryText: userQuestion,
          limit: smallModelProfile ? 6 : 14
        });
        const verbatimBlock = formatEvidenceRowsForPrompt(evidenceEmbeddingHits, {
          maxTotalChars: 6500,
          maxCharsPerRow: 2200
        });
        const unifiedBlock = formatUnifiedRetrievalForPrompt(unifiedHits, {
          maxTotalChars: 7500,
          maxCharsPerRow: 2000
        });
        postgresRetrievalBlock = [
          verbatimBlock.trim()
            ? `--- Verbatim evidence (transcripts & highlights) ---\n${verbatimBlock}`
            : "",
          unifiedBlock.trim()
            ? `--- Unified retrieval (evidence + deliverables + synthesis digests) ---\n${unifiedBlock}`
            : ""
        ]
          .filter(Boolean)
          .join("\n\n");
        retrievalState = postgresRetrievalBlock.trim()
          ? "postgres_unified_ok"
          : "postgres_unified_empty";
      } else {
        retrievalState = "postgres_unified_bad_embedding_dim";
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.warn("[project-chat] unified retrieval degraded", {
        projectId,
        error: msg
      });
      try {
        const keywordFallback = await searchChunks(prisma, {
          projectId,
          query: userQuestion,
          limit: smallModelProfile ? 4 : 8
        });
        if (keywordFallback.linkedSources.length > 0) {
          postgresRetrievalBlock = keywordFallback.linkedSources
            .map((g, i) => {
              const body =
                g.verbatimText?.trim() ||
                g.previewText?.trim() ||
                g.label.trim();
              return `[fallback:${i + 1}:${g.sourceType}:${g.sourceId}]\n${body.slice(0, 700)}`;
            })
            .join("\n\n");
          retrievalState = "postgres_unified_degraded_keyword_only";
        } else {
          retrievalState = "postgres_unified_degraded_embedding_unavailable";
        }
      } catch {
        retrievalState = "postgres_unified_degraded_embedding_unavailable";
      }
    }
  }

  retrievalBlock = postgresRetrievalBlock;

  if (
    isOpenVikingEnabled() &&
    isOpenVikingSupplementalEnabled() &&
    (await openVikingHealth(ovOpts))
  ) {
    try {
      const [rootHits, graphHits, memoryOverview, synthJobs, interviews] = await Promise.all([
        openVikingFindScoped(projectId, userQuestion, ovOpts),
        openVikingFindAtTarget(
          openVikingEvidenceGraphTargetUri(projectId),
          userQuestion,
          ovOpts
        ).catch(() => []),
        openVikingOverviewAtTarget(openVikingMemoryTargetUri(projectId), ovOpts).catch(() => ""),
        prisma.synthesisJob.findMany({
          where: { projectId },
          orderBy: { createdAt: "desc" },
          take: 8,
          select: { id: true, outputData: true }
        }),
        prisma.interview.findMany({
          where: { projectId },
          orderBy: { createdAt: "desc" },
          take: 8,
          select: { id: true }
        })
      ]);

      let hits = dedupeOpenVikingHitsByCanonicalId([...graphHits, ...rootHits]);
      if (hits.length === 0) {
        const traceTargets = synthJobs
          .map(j => {
            const tr =
              j.outputData &&
              typeof j.outputData === "object" &&
              "openVikingTrace" in j.outputData
                ? (j.outputData as { openVikingTrace?: { targetRoot?: unknown } }).openVikingTrace
                : null;
            return tr && typeof tr.targetRoot === "string" ? tr.targetRoot : "";
          })
          .filter(Boolean);
        const targets = [
          ...traceTargets,
          ...synthJobs.map(j => openVikingSynthesisTargetUri(projectId, j.id)),
          ...interviews.map(i => openVikingInterviewTargetUri(projectId, i.id)),
          openVikingProjectTargetUri(projectId)
        ];
        for (const target of targets) {
          const scoped = await openVikingFindAtTarget(target, userQuestion, ovOpts).catch(
            () => []
          );
          if (scoped.length > 0) {
            hits = dedupeOpenVikingHitsByCanonicalId(scoped);
            break;
          }
        }
      }

      hitsForUi = hits;
      const ovText = formatFindContext(hits, {
        maxCharsPerHit: MAX_CHARS_PER_HIT
      });
      retrievalBlock = [postgresRetrievalBlock, ovText].filter(Boolean).join(
        "\n\n--- OpenViking supplement ---\n\n"
      );
      const memOv = memoryOverview.replace(/\s+/g, " ").trim();
      const memBlock =
        memOv.length > 0
          ? `\n\n--- OpenViking memory subtree (L1 overview, capped) ---\n${memOv.slice(0, PROJECT_CHAT_MEMORY_OVERVIEW_MAX)}`
          : "";
      overviewBlock = `${overviewBlock}${memBlock}`;
      retrievalState = `${retrievalState}|ov_supplement`;
    } catch (e) {
      retrievalState = `${retrievalState}|ov_error:${e instanceof Error ? e.message : String(e)}`;
    }
  }

  const openaiClient =
    routing.kind === "openai_compatible"
      ? new OpenAI({
          apiKey: routing.env.apiKey,
          baseURL: routing.env.baseUrl,
          timeout: projectChatTimeoutMs()
        })
      : null;

  const baseSystem = [
    "You are a project-scoped research assistant for UX teams.",
    "Answer only using the provided project metadata, Postgres retrieval (evidence + deliverables), optional OpenViking supplement, and chat history.",
    "If evidence is weak or missing, say that explicitly and suggest what to analyze next.",
    "Keep responses concise by default (4-8 bullet points or short paragraphs).",
    "Do not invent interviews, participants, dates, or findings.",
    "",
    "PROJECT_METADATA:",
    `name: ${project.name}`,
    `status: ${project.status}`,
    `productArea: ${project.productArea ?? "(none)"}`,
    `summary: ${project.summary ?? "(none)"}`,
    "",
    `RETRIEVAL_STATE: ${retrievalState}`,
    "OPENVIKING_OVERVIEW:",
    overviewBlock || "(none)",
    "",
    "OPENVIKING_FIND_CONTEXT (Postgres: verbatim evidence from transcripts/highlights first, then unified RAG for deliverables and job digests; OpenViking supplement when enabled):",
    retrievalBlock || "(none)"
  ].join("\n");

  const spaceId = project.organization.slug;
  const quoteCap = smallModelProfile ? 900 : 4000;
  const chainLineCap = smallModelProfile ? 500 : 1200;

  const sourcesRaw: ChatSourceRow[] = [];
  const overviewHoverCache = new Map<string, string>();

  const seenSourceUris = new Set<string>();

  const pushEvidenceEmbeddingRow = (row: SimilarEmbeddingRow) => {
    const uri = `evidence://${row.sourceType}/${row.sourceId}`;
    if (seenSourceUris.has(uri)) return;
    seenSourceUris.add(uri);
    const snippet = row.content.replace(/\s+/g, " ").trim();
    const label = shortLabelFromUri(uri);
    sourcesRaw.push({
      uri,
      label,
      title: `${row.sourceType.replace(/_/g, " ")} · ${row.sourceId.slice(0, 14)}…`,
      score: typeof row.distance === "number" ? 1 - row.distance : null,
      snippet: snippet.slice(0, smallModelProfile ? 140 : 220),
      previewSnippet: snippet.slice(0, smallModelProfile ? 90 : 120),
      fetchUri: `/api/v1/projects/${projectId}/research-embedding-source?sourceType=${encodeURIComponent(row.sourceType)}&sourceId=${encodeURIComponent(row.sourceId)}`
    });
  };

  for (const row of evidenceEmbeddingHits.slice(0, smallModelProfile ? 5 : 8)) {
    pushEvidenceEmbeddingRow(row);
  }

  for (const u of unifiedHits.slice(0, smallModelProfile ? 10 : 18)) {
    const uri =
      u.layer === "evidence"
        ? `evidence://${u.sourceType}/${u.sourceId}`
        : `artifact://${u.sourceType}/${u.sourceId}#c${u.chunkIndex}`;
    if (seenSourceUris.has(uri)) continue;
    seenSourceUris.add(uri);
    const displayBody =
      u.layer === "artifact"
        ? extractTranscriptAndCodeLabelsFromArtifactBlob(u.content).transcript ||
          u.content
        : u.content;
    const snippet = displayBody.replace(/\s+/g, " ").trim();
    const label = shortLabelFromUri(uri);
    const utitle =
      u.layer === "artifact"
        ? [u.title?.trim(), `chunk ${u.chunkIndex + 1}`].filter(Boolean).join(" · ") ||
          shortLabelFromUri(uri)
        : shortLabelFromUri(uri);
    sourcesRaw.push({
      uri,
      label,
      title: utitle,
      score: typeof u.distance === "number" ? 1 - u.distance : null,
      snippet: snippet.slice(0, smallModelProfile ? 140 : 220),
      previewSnippet: snippet.slice(0, smallModelProfile ? 90 : 120),
      ...(u.layer === "evidence"
        ? {
            fetchUri: `/api/v1/projects/${projectId}/research-embedding-source?sourceType=${encodeURIComponent(u.sourceType)}&sourceId=${encodeURIComponent(u.sourceId)}`
          }
        : {
            fetchUri: `/api/v1/projects/${projectId}/artifact-source?sourceKind=${encodeURIComponent(u.sourceType)}&sourceId=${encodeURIComponent(u.sourceId)}&ragChunkId=${encodeURIComponent(u.id)}`
          })
    });
  }

  for (const hit of (hitsForUi as OpenVikingHitLike[]).slice(
    0,
    smallModelProfile ? 3 : 8
  )) {
    const uri =
      typeof hit.uri === "string"
        ? hit.uri
        : typeof hit.path === "string"
          ? hit.path
          : "";
    if (!uri) continue;
    const rawSnippet =
      (typeof hit.snippet === "string" && hit.snippet) ||
      (typeof hit.text === "string" && hit.text) ||
      (typeof hit.content === "string" && hit.content) ||
      (typeof hit.summary === "string" && hit.summary) ||
      "";
    let snippet = rawSnippet.replace(/\s+/g, " ").trim();
    let snippetCap = smallModelProfile ? 140 : 220;
    let previewCap = smallModelProfile ? 90 : 120;
    const label = shortLabelFromUri(uri);
    const title = titleFromHit(hit, label);
    const parsed = parseEvidenceGraphUri(uri);
    let chain: { kind: string; id: string; title: string }[] | undefined;
    let fullTextForPrompt = "";
    let links: { chunkPath?: string; interviewPath?: string } | undefined;
    let fetchUri: string | undefined;
    if (parsed?.kind === "chunk") {
      const b = await buildEvidenceChainForChunk(prisma, projectId, parsed.id, spaceId);
      chain = b.chain;
      fullTextForPrompt = b.fullText;
      links = b.links;
      fetchUri = `/api/v1/projects/${projectId}/evidence-chain?chunkId=${encodeURIComponent(parsed.id)}`;
    } else if (parsed?.kind === "observation") {
      const b = await buildEvidenceChainForObservation(prisma, projectId, parsed.id, spaceId);
      chain = b.chain;
      fullTextForPrompt = b.fullText;
      links = b.links;
      fetchUri = `/api/v1/projects/${projectId}/evidence-chain?observationId=${encodeURIComponent(parsed.id)}`;
    } else if (parsed?.kind === "recommendation") {
      const b = await buildEvidenceChainForRecommendation(
        prisma,
        projectId,
        parsed.id,
        spaceId
      );
      chain = b.chain;
      fullTextForPrompt = b.fullText;
      links = b.links;
      fetchUri = `/api/v1/projects/${projectId}/evidence-chain?recommendationId=${encodeURIComponent(parsed.id)}`;
    } else if (uri.startsWith("viking://resources/")) {
      fetchUri = `/api/v1/projects/${projectId}/openviking-resource?uri=${encodeURIComponent(uri)}`;
      if (isOpenVikingEnabled() && retrievalState !== "openviking_disabled") {
        const hoverDesc = await openViking02ContextHoverDescription(
          uri,
          overviewHoverCache,
          ovOpts
        );
        if (hoverDesc) {
          snippet = hoverDesc;
          snippetCap = smallModelProfile ? 220 : 2500;
          previewCap = smallModelProfile ? 160 : 2500;
        }
      }
    }
    sourcesRaw.push({
      uri,
      label,
      title,
      score: typeof hit.score === "number" ? hit.score : null,
      snippet: snippet.slice(0, snippetCap),
      previewSnippet: snippet.slice(0, previewCap),
      ...(chain ? { chain } : {}),
      ...(fullTextForPrompt ? { chainPromptQuote: fullTextForPrompt.slice(0, quoteCap) } : {}),
      ...(links ? { links } : {}),
      ...(fetchUri ? { fetchUri } : {})
    });
  }

  const sources = dedupeChatSourcesPreserveOrder(sourcesRaw);

  const chainBlock =
    sources.filter(s => s.chain && s.chain.length > 0).length > 0
      ? [
          "",
          "EVIDENCE_CHAINS (chunk → observation → recommendation where linked in the project):",
          ...sources
            .filter(s => s.chain && s.chain.length > 0)
            .map((s, i) => {
              const line = (s.chain ?? [])
                .map(c => `${c.kind}:${c.title}`)
                .join(" → ");
              return `${i + 1}. ${line}\n   Full quote (truncated): ${(s.chainPromptQuote ?? s.snippet).slice(0, chainLineCap)}`;
            })
        ].join("\n")
      : "";

  const citationBlock =
    sources.length > 0
      ? [
          "",
          "CITATION_RULES:",
          "SOURCES_LIST below is numbered 1 to N. When a sentence or bullet uses information from a source, add inline markers using ONLY those numbers in square brackets, e.g. [1] or [2][3].",
          "Place markers at the end of the clause or bullet they support (before the line break).",
          "You may group multiple sources as [1][2]. Do not invent numbers. If nothing applies, omit brackets.",
          "",
          "SOURCES_LIST:",
          ...sources.map(
            (s, i) =>
              `${i + 1}. ${s.label} | ${s.uri}\n   Excerpt: ${s.snippet || "(none)"}`
          )
        ].join("\n")
      : "";

  const system = baseSystem + chainBlock + citationBlock;

  const historyBlock = normalizedMessages
    .slice(smallModelProfile ? -3 : -8)
    .map(m => `${m.role.toUpperCase()}: ${m.content.slice(0, 1000)}`)
    .join("\n");

  const fullSystem =
    system + "\n\nRECENT_CHAT_HISTORY:\n" + (historyBlock || "(none)");
  const capped = capSystemPromptForLlm(fullSystem);
  const longCtx = capped.text.length > 12_000;
  /** Grounded JSON + prose; higher cap allows fuller answers (still clamped per model in {@link clampMaxTokensToModelProfile}). */
  const maxTokensOutRaw = smallModelProfile ? (longCtx ? 1024 : 640) : 2048;
  const maxTokensOut = clampMaxTokensToModelProfile(modelId, maxTokensOutRaw);

  try {
    console.info("[project-chat] using standard LLM path", {
      projectId,
      modelId,
      llmKind: routing.kind,
      systemChars: fullSystem.length,
      systemSentChars: capped.text.length,
      truncated: capped.truncated,
      maxTokensOut
    });

    /** MCP-style grounding: registry-driven segments + Postgres-backed sources. */
    const systemGround =
      baseSystem +
      chainBlock +
      "\n\nRECENT_CHAT_HISTORY:\n" +
      (historyBlock || "(none)");
    const cappedGround = capSystemPromptForLlm(systemGround);

    const grounded = await runGroundedChatLayers({
      prisma,
      projectId,
      userQuestion,
      modelId,
      routing,
      systemPrompt: cappedGround.text,
      maxTokensOut,
      temperature: 0.2,
      openaiClient: routing.kind === "openai_compatible" ? openaiClient : null,
      routingEnv:
        routing.kind === "openai_compatible"
          ? { baseUrl: routing.env.baseUrl, apiKey: routing.env.apiKey }
          : undefined,
      chatTransportEnv:
        routing.kind === "openai_compatible" ? routing.env : null
    });

    const answer = grounded.answer.trim();
    if (!answer) {
      console.warn("[project-chat] empty grounded response", {
        projectId,
        modelId,
        retrievalState,
        structuredOk: grounded.structuredOk
      });
      return NextResponse.json(
        {
          error:
            "LLM returned an empty response. For local models, check Ollama and OpenAI-compatible /v1/chat/completions.",
          debug: {
            model: modelId,
            retrievalState,
            llmSource,
            llmBaseUrl
          }
        },
        { status: 502 }
      );
    }

    const retrievalEvidenceRows: ChatSourceRow[] =
      await buildRetrievalEvidenceChatSources(prisma, {
        projectId,
        spaceId,
        embeddingHits: evidenceEmbeddingHits,
        unifiedHits,
        maxRows: smallModelProfile ? 12 : 24
      });

    const segmentsForResponse = finalizeChatSegmentsForGlobalCitations(
      grounded.segments
    );
    const legacyRows = sources.map(({ chainPromptQuote: _omit, ...rest }) => rest);
    const legacyHydrated = await hydrateEvidenceSourcesToChunks(
      prisma,
      projectId,
      spaceId,
      legacyRows
    );
    const groundedRows: ChatSourceRow[] = grounded.chatSources.map(s => ({
      uri: s.uri,
      label: s.label,
      title: s.title,
      score: s.score,
      snippet: s.snippet,
      previewSnippet: s.previewSnippet ?? s.snippet,
      chain: s.chain,
      links: s.links,
      fetchUri: s.fetchUri,
      ...(s.sourceMeta ? { sourceMeta: s.sourceMeta } : {})
    }));
    let mergedPool = dedupeChatSourcesPreserveOrder([
      ...retrievalEvidenceRows,
      ...groundedRows,
      ...legacyHydrated
    ]);
    mergedPool = mergedPool.filter(isEvidenceSurfacedChatSourceRow);
    if (mergedPool.length === 0) {
      const chunkFallback = await searchChunks(prisma, {
        projectId,
        query: userQuestion,
        limit: smallModelProfile ? 4 : 8
      });
      const fallbackRows: ChatSourceRow[] = groundingSourcesToChatSources(
        projectId,
        chunkFallback.linkedSources
      ).map(s => ({
        uri: s.uri,
        label: s.label,
        title: s.title,
        score: s.score,
        snippet: s.snippet,
        previewSnippet: s.previewSnippet ?? s.snippet,
        chain: s.chain,
        links: s.links,
        fetchUri: s.fetchUri,
        ...(s.sourceMeta ? { sourceMeta: s.sourceMeta } : {})
      }));
      mergedPool = dedupeChatSourcesPreserveOrder(fallbackRows).filter(
        isEvidenceSurfacedChatSourceRow
      );
    }
    let mergedSources = mergeChatSourcesForCitationResponse(
      segmentsForResponse,
      mergedPool
    );
    const alignedSources = alignProjectSourcesToGlobalGroundingOrder(
      segmentsForResponse,
      mergedSources.length > 0 ? mergedSources : undefined,
      g => groundingSourceToProjectChatSource(projectId, g)
    );
    mergedSources = alignedSources.map(s => ({
      uri: s.uri,
      label: s.label,
      title: s.title,
      score: s.score,
      snippet: s.snippet,
      previewSnippet: (s.previewSnippet ?? s.snippet).slice(0, 2000),
      ...(s.chain && s.chain.length > 0 ? { chain: s.chain } : {}),
      ...(s.links ? { links: s.links } : {}),
      ...(s.fetchUri ? { fetchUri: s.fetchUri } : {}),
      ...(s.sourceMeta ? { sourceMeta: s.sourceMeta } : {})
    }));
    console.info("[project-chat] response sources", {
      projectId,
      mergedCount: mergedSources.length,
      mergedPoolCount: mergedPool.length,
      segmentCount: segmentsForResponse.length,
      structuredOk: grounded.structuredOk,
      emptyEvidenceFallback: grounded.emptyEvidenceFallback ?? false,
      uris: mergedSources.slice(0, 8).map(s => s.uri)
    });
    if (!grounded.structuredOk) {
      console.warn("[project-chat] structured grounding incomplete", {
        projectId,
        modelId,
        retrievalState
      });
    }
    if (mergedSources.length === 0 && !grounded.emptyEvidenceFallback) {
      console.warn("[project-chat] no surfaced sources after merge", {
        projectId,
        modelId,
        retrievalState
      });
    }

    const renderedAnswer = composePerplexityStyleAnswer(
      answer,
      segmentsForResponse
    );

    return NextResponse.json({
      answer: renderedAnswer,
      segments: segmentsForResponse,
      grounded: {
        strategy: grounded.retrieval.strategy,
        toolCalls: grounded.retrieval.toolCalls,
        structuredOk: grounded.structuredOk,
        emptyEvidenceFallback: grounded.emptyEvidenceFallback ?? false
      },
      retrievalState: `${retrievalState}|grounded_segments`,
      model: modelId,
      sources: mergedSources
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[project-chat] LLM call failed", {
      projectId,
      modelId,
      retrievalState,
      llmSource,
      llmBaseUrl,
      error: msg
    });
    return NextResponse.json(
      {
        error: `LLM call failed: ${msg}`,
        debug: {
          model: modelId,
          retrievalState,
          llmSource,
          llmBaseUrl
        },
        ...(projectChatDebugEnabled()
          ? {
              llmDebug: {
                model: modelId,
                display: "rejected_empty" as const,
                rawContent: "",
                rejectReason: msg,
                systemChars: fullSystem.length,
                systemSentChars: capped.text.length,
                userChars: userQuestion.length,
                hitCount: sources.length,
                truncated: capped.truncated,
                finishReason: null
              }
            }
          : {})
      },
      { status: 502 }
    );
  }
}

