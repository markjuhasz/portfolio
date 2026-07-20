"use client";

import {
  type FormEvent,
  type KeyboardEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState
} from "react";
import { AlertTriangle, MoreHorizontal, Pencil, Trash2, X } from "lucide-react";
import {
  CURATED_SHARED_LLM_MODEL_IDS,
  DEFAULT_PROJECT_CHAT_MODEL,
  PROJECT_CHAT_MODELS,
  type ProjectChatModelId
} from "@web/lib/project-chat-models";
import { classifyModelProvider } from "@ai/llm-openai-cascade-utils";
import { isModelAvailable, type LlmCatalogEntry, type LlmModelCatalogResponse } from "@ai/llm-model-catalog";
import { LlmModelFilterablePicker } from "@web/components/llm-model-filterable-picker";
import { ChatMarkdown } from "@web/components/chat-markdown";
import { ProjectChatAssistantReplyChrome } from "@web/components/project-chat-assistant-reply-chrome";
import { useProjectChatSources } from "@web/components/project-chat-sources-context";
import type { ProjectChatSource } from "@web/components/project-chat-sources-context";
import type { ChatAnswerSegment } from "@domain/research-ai/chat-segments";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from "@web/components/ui/dropdown-menu";
import { cn } from "@web/lib/utils";

export type { ProjectChatSource } from "@web/components/project-chat-sources-context";

type Props = {
  projectId: string;
  disabled?: boolean;
};

type ProjectChatLlmDebug = Record<string, unknown>;

type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  sources?: ProjectChatSource[];
  /** Grounded MCP-style segments when API returns structured grounding */
  segments?: ChatAnswerSegment[];
  /** User question that produced this assistant reply (for sources panel header). */
  userPrompt?: string;
  llmDebug?: ProjectChatLlmDebug;
};

type ChatThread = {
  id: string;
  title: string;
  updatedAt: number;
  messages: ChatMessage[];
};

type ChatStoreV1 = {
  v: 1;
  threads: ChatThread[];
  activeThreadId: string | null;
  model: ProjectChatModelId;
  /** Newest-first model ids for picker (max 3). */
  recentModels?: string[];
};

function storageKey(projectId: string) {
  return `ux-platform-project-chat-v1-${projectId}`;
}

/** Allow persisted unknown ids (e.g. Groq catalogue) until catalog fetch validates them. */
function isPersistedChatModelIdAllowed(raw: string): boolean {
  const t = raw.trim();
  return /^[a-zA-Z0-9_.:/-]{1,160}$/.test(t);
}

function normalizeRecentModels(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
    .map(x => x.trim())
    .slice(0, 3);
}

function pushRecentModelIds(prev: string[], modelId: string): string[] {
  return [modelId, ...prev.filter(x => x !== modelId)].slice(0, 3);
}

function canKeepCustomModelId(
  modelId: string,
  ctx?: LlmModelCatalogResponse["backendReachability"]
): boolean {
  if (!ctx || !isPersistedChatModelIdAllowed(modelId)) return false;
  const kind = classifyModelProvider(modelId);
  if (kind === "groq") return Boolean(ctx.hasGroq);
  if (kind === "google") return Boolean(ctx.hasGoogleGemini);
  return Boolean(ctx.hasLocalOpenAi || ctx.hasGroq);
}

function loadStore(projectId: string): ChatStoreV1 {
  if (typeof window === "undefined") {
    return {
      v: 1,
      threads: [],
      activeThreadId: null,
      model: DEFAULT_PROJECT_CHAT_MODEL,
      recentModels: []
    };
  }
  try {
    const raw = window.localStorage.getItem(storageKey(projectId));
    if (!raw) {
      return {
        v: 1,
        threads: [],
        activeThreadId: null,
        model: DEFAULT_PROJECT_CHAT_MODEL,
        recentModels: []
      };
    }
    const parsed = JSON.parse(raw) as Partial<ChatStoreV1>;
    const rawModel =
      typeof parsed.model === "string" && parsed.model.trim()
        ? parsed.model.trim()
        : DEFAULT_PROJECT_CHAT_MODEL;
    const model =
      PROJECT_CHAT_MODELS.some(m => m.id === rawModel) ||
      isPersistedChatModelIdAllowed(rawModel)
        ? (rawModel as ProjectChatModelId)
        : DEFAULT_PROJECT_CHAT_MODEL;
    const threads = Array.isArray(parsed.threads)
      ? parsed.threads.filter(
          (t): t is ChatThread =>
            t &&
            typeof t.id === "string" &&
            Array.isArray(t.messages)
        )
      : [];
    let activeThreadId =
      typeof parsed.activeThreadId === "string" ? parsed.activeThreadId : null;
    if (activeThreadId && !threads.some(t => t.id === activeThreadId)) {
      activeThreadId = threads[0]?.id ?? null;
    }
    return {
      v: 1,
      threads,
      activeThreadId,
      model,
      recentModels: normalizeRecentModels(parsed.recentModels)
    };
  } catch {
    return {
      v: 1,
      threads: [],
      activeThreadId: null,
      model: DEFAULT_PROJECT_CHAT_MODEL,
      recentModels: []
    };
  }
}

function saveStore(projectId: string, store: ChatStoreV1) {
  try {
    window.localStorage.setItem(storageKey(projectId), JSON.stringify(store));
  } catch {
    /* ignore quota */
  }
}

export function ProjectChatPanel({ projectId, disabled = false }: Props) {
  const [pickerModels, setPickerModels] = useState<LlmCatalogEntry[]>(() =>
    PROJECT_CHAT_MODELS.map(m => ({
      ...m,
      providerKind: "curated" as const,
      recommended: (CURATED_SHARED_LLM_MODEL_IDS as readonly string[]).includes(m.id)
    }))
  );
  const [catalogDegraded, setCatalogDegraded] = useState(false);
  const [catalogAlertDismissed, setCatalogAlertDismissed] = useState(false);
  const [model, setModel] = useState<ProjectChatModelId>(DEFAULT_PROJECT_CHAT_MODEL);
  const [recentModels, setRecentModels] = useState<string[]>([]);
  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState<{ id: string; title: string } | null>(
    null
  );
  const [chatFailureDetail, setChatFailureDetail] = useState<{
    llmDebug?: ProjectChatLlmDebug;
    debug?: Record<string, unknown>;
  } | null>(null);
  const { closeSourcesPanel } = useProjectChatSources();
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const skipSaveRef = useRef(true);

  const apiPath = useMemo(
    () => `/api/v1/projects/${projectId}/chat`,
    [projectId]
  );

  const activeThread = useMemo(
    () => threads.find(t => t.id === activeThreadId) ?? null,
    [threads, activeThreadId]
  );

  const messages = activeThread?.messages ?? [];

  useEffect(() => {
    const s = loadStore(projectId);
    setThreads(s.threads);
    setActiveThreadId(s.activeThreadId);
    setModel(s.model);
    setRecentModels(s.recentModels ?? []);
    skipSaveRef.current = true;
    setHydrated(true);
  }, [projectId]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/v1/llm/models", { cache: "no-store" });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as LlmModelCatalogResponse;
        if (cancelled) return;
        setPickerModels(data.models);
        setCatalogDegraded(Boolean(data.degraded));
        const ctx = data.backendReachability;
        setModel(prev => {
          const catalogPayload: LlmModelCatalogResponse = data;
          if (ctx && !isModelAvailable(prev, catalogPayload, ctx)) {
            return canKeepCustomModelId(prev, ctx)
              ? (prev as ProjectChatModelId)
              : (data.defaultModelId as ProjectChatModelId);
          }
          return data.models.some(m => m.id === prev) || canKeepCustomModelId(prev, ctx)
            ? prev
            : (data.defaultModelId as ProjectChatModelId);
        });
      } catch {
        /* keep static picker */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    if (skipSaveRef.current) {
      skipSaveRef.current = false;
      return;
    }
    saveStore(projectId, {
      v: 1,
      threads,
      activeThreadId,
      model,
      recentModels
    });
  }, [hydrated, projectId, threads, activeThreadId, model, recentModels]);

  const ensureActiveThread = useCallback(() => {
    let id = activeThreadId;
    if (!id) {
      id = crypto.randomUUID();
      const thread: ChatThread = {
        id,
        title: "New chat",
        updatedAt: Date.now(),
        messages: []
      };
      setThreads(prev => [thread, ...prev]);
      setActiveThreadId(id);
    }
    return id;
  }, [activeThreadId]);

  const deleteThread = useCallback(
    (threadId: string) => {
      if (
        !window.confirm(
          "Delete this chat? Messages in this thread will be removed from this browser."
        )
      ) {
        return;
      }
      const filtered = threads.filter(t => t.id !== threadId);
      setThreads(filtered);
      if (activeThreadId === threadId) {
        setActiveThreadId(filtered[0]?.id ?? null);
      }
      closeSourcesPanel();
    },
    [threads, activeThreadId, closeSourcesPanel]
  );

  const commitRename = useCallback(() => {
    if (!renameDraft) return;
    const title = renameDraft.title.trim() || "New chat";
    setThreads(prev =>
      prev.map(t =>
        t.id === renameDraft.id ? { ...t, title, updatedAt: Date.now() } : t
      )
    );
    setRenameDraft(null);
  }, [renameDraft]);

  const newChat = useCallback(() => {
    const id = crypto.randomUUID();
    const thread: ChatThread = {
      id,
      title: "New chat",
      updatedAt: Date.now(),
      messages: []
    };
    setThreads(prev => [thread, ...prev]);
    setActiveThreadId(id);
    setError(null);
    closeSourcesPanel();
  }, [closeSourcesPanel]);

  const updateThreadMessages = useCallback(
    (threadId: string, nextMessages: ChatMessage[]) => {
      setThreads(prev => {
        const idx = prev.findIndex(t => t.id === threadId);
        if (idx < 0) return prev;
        const t = prev[idx]!;
        const firstUser = nextMessages.find(m => m.role === "user");
        const title =
          firstUser && firstUser.content.trim()
            ? firstUser.content.trim().slice(0, 56) +
              (firstUser.content.trim().length > 56 ? "…" : "")
            : t.title;
        const copy = [...prev];
        copy[idx] = {
          ...t,
          title,
          updatedAt: Date.now(),
          messages: nextMessages
        };
        return copy.sort((a, b) => b.updatedAt - a.updatedAt);
      });
    },
    []
  );

  async function onSubmit(e?: FormEvent<HTMLFormElement>) {
    e?.preventDefault();
    if (disabled) return;
    const text = input.trim();
    if (!text || isLoading) return;
    const tid = ensureActiveThread();
    setInput("");
    setError(null);
    setChatFailureDetail(null);

    const userMessage: ChatMessage = {
      id: crypto.randomUUID(),
      role: "user",
      content: text
    };
    const thread = threads.find(t => t.id === tid);
    const nextMessages = [...(thread?.messages ?? []), userMessage];
    updateThreadMessages(tid, nextMessages);
    setIsLoading(true);

    const modelUsed = model;

    try {
      const res = await fetch(apiPath, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: modelUsed,
          modelProvider:
            pickerModels.find(m => m.id === modelUsed)?.providerKind ??
            (classifyModelProvider(modelUsed) === "groq"
              ? "groq"
              : classifyModelProvider(modelUsed) === "google"
                ? "google"
                : undefined),
          messages: nextMessages.map(m => ({ role: m.role, content: m.content }))
        })
      });
      const body = (await res.json().catch(() => ({}))) as {
        answer?: string;
        error?: string;
        sources?: ProjectChatSource[];
        segments?: ChatAnswerSegment[];
        llmDebug?: ProjectChatLlmDebug;
        debug?: Record<string, unknown>;
        modelSwapped?: { from: string; to: string; reason: string };
      };
      if (!res.ok) {
        setChatFailureDetail({
          llmDebug: body.llmDebug,
          debug: body.debug
        });
        throw new Error(body.error || `HTTP ${res.status}`);
      }

      setChatFailureDetail(null);

      if (body.modelSwapped?.to?.trim()) {
        const nextId = body.modelSwapped.to.trim() as ProjectChatModelId;
        setModel(nextId);
        setRecentModels(p => pushRecentModelIds(p, nextId));
      } else {
        setRecentModels(p => pushRecentModelIds(p, modelUsed));
      }

      const rawSources = Array.isArray(body.sources) ? body.sources : [];
      const sources: ProjectChatSource[] = rawSources
        .map(s => {
          const uri = typeof s.uri === "string" ? s.uri : "";
          if (!uri) return null;
          const label =
            typeof (s as { label?: string }).label === "string"
              ? (s as { label: string }).label
              : uri.split(/[/\\]/).filter(Boolean).pop()?.replace(/\.(md|txt)$/i, "") ||
                "source";
          const ext = s as {
            previewSnippet?: string;
            chain?: ProjectChatSource["chain"];
            links?: ProjectChatSource["links"];
            sourceMeta?: ProjectChatSource["sourceMeta"];
            fetchUri?: string;
          };
          return {
            uri,
            label: label.slice(0, 48),
            title:
              (s as { title?: string | null }).title != null &&
              typeof (s as { title?: string | null }).title === "string"
                ? (s as { title: string }).title
                : null,
            score: typeof s.score === "number" ? s.score : null,
            snippet: typeof s.snippet === "string" ? s.snippet : "",
            ...(typeof ext.previewSnippet === "string"
              ? { previewSnippet: ext.previewSnippet }
              : {}),
            ...(ext.chain && ext.chain.length > 0 ? { chain: ext.chain } : {}),
            ...(ext.links ? { links: ext.links } : {}),
            ...(ext.sourceMeta ? { sourceMeta: ext.sourceMeta } : {}),
            ...(typeof ext.fetchUri === "string" ? { fetchUri: ext.fetchUri } : {})
          };
        })
        .filter((x): x is ProjectChatSource => x != null);

      const assistant: ChatMessage = {
        id: crypto.randomUUID(),
        role: "assistant",
        content: (body.answer ?? "").trim() || "(No response generated.)",
        sources,
        ...(Array.isArray(body.segments) && body.segments.length > 0
          ? { segments: body.segments }
          : {}),
        userPrompt: text,
        ...(body.llmDebug ? { llmDebug: body.llmDebug } : {})
      };
      updateThreadMessages(tid, [...nextMessages, assistant]);
      requestAnimationFrame(() => {
        scrollerRef.current?.scrollTo({
          top: scrollerRef.current.scrollHeight,
          behavior: "smooth"
        });
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsLoading(false);
    }
  }

  function onComposerKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void onSubmit();
    }
  }

  const showCatalogAlert = catalogDegraded && !catalogAlertDismissed;

  return (
    <>
    <div className="grid min-h-[72vh] gap-0 rounded-md border border-border/40 bg-background/30 md:grid-cols-[220px_minmax(0,1fr)]">
      <aside className="flex flex-col border-b border-border/40 md:border-b-0 md:border-r md:border-border/40">
        <div className="border-b border-border/40 px-3 py-2.5">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Chats
          </h2>
          <p className="mt-0.5 text-[10px] text-muted-foreground">
            Stored in this browser only
          </p>
        </div>
        <div className="flex-1 overflow-y-auto p-2">
          <button
            type="button"
            onClick={newChat}
            className="mb-2 w-full rounded-lg border border-border/50 bg-card/80 px-2 py-2 text-left text-xs font-medium text-foreground hover:border-border/55"
          >
            + New chat
          </button>
          <ul className="space-y-1">
            {threads.map(t => (
              <li key={t.id} className="flex items-stretch gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setActiveThreadId(t.id);
                    closeSourcesPanel();
                  }}
                  className={cn(
                    "min-w-0 flex-1 rounded-lg border px-2 py-2 text-left text-xs transition-colors",
                    t.id === activeThreadId
                      ? "border-border/55 bg-muted/60 text-foreground"
                      : "border-transparent text-muted-foreground hover:border-border/40 hover:bg-card/50 hover:text-foreground"
                  )}
                >
                  <span className="line-clamp-2 font-medium">{t.title}</span>
                  <span className="mt-0.5 block text-[10px] text-muted-foreground">
                    {new Date(t.updatedAt).toLocaleString()}
                  </span>
                </button>
                <DropdownMenu>
                  <DropdownMenuTrigger
                    type="button"
                    className="flex shrink-0 items-start rounded-md border border-border/45 bg-card/70 px-0 py-2 text-muted-foreground shadow-sm hover:border-border/55 hover:bg-muted/50 hover:text-foreground dark:border-border/35 dark:bg-card/50"
                    aria-label={`Actions for ${t.title}`}
                  >
                    <span className="inline-flex size-7 items-center justify-center rounded-md">
                      <MoreHorizontal className="size-4" aria-hidden />
                    </span>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent
                    align="end"
                    side="bottom"
                    sideOffset={4}
                    className="min-w-[10rem] border-border/40 bg-popover p-1 shadow-lg dark:bg-popover"
                  >
                    <DropdownMenuItem
                      className="gap-2 text-xs"
                      onClick={() =>
                        setRenameDraft({ id: t.id, title: t.title })
                      }
                    >
                      <Pencil className="size-3.5 shrink-0" aria-hidden />
                      Rename
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      variant="destructive"
                      className="gap-2 text-xs"
                      onClick={() => deleteThread(t.id)}
                    >
                      <Trash2 className="size-3.5 shrink-0" aria-hidden />
                      Delete
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </li>
            ))}
          </ul>
        </div>
      </aside>

      <div className="min-h-[72vh] min-w-0 md:col-span-1">
        <section className="flex min-h-[72vh] min-w-0 flex-col border-border/40">
          <div className="border-b border-border/40 px-4 py-3">
            <h2 className="text-sm font-semibold text-foreground">Project chat</h2>
          </div>

          {disabled && (
            <div className="border-b border-amber-600/35 bg-amber-500/10 px-4 py-2 text-xs text-amber-800 dark:text-amber-300">
              SAFE_LOCAL_MODE is enabled. Project chat is disabled in this deployment.
            </div>
          )}

          <div
            ref={scrollerRef}
            className="flex-1 space-y-6 overflow-y-auto px-4 py-4"
          >
            {messages.length === 0 ? (
              <div className="mx-auto mt-10 max-w-xl rounded-lg border border-border/40 bg-muted/15 p-4 text-center text-xs text-muted-foreground dark:bg-muted/10">
                Ask about findings, themes, participant evidence, or what changed in this
                project. Citations sit inline on supported claims; hover a pill for
                excerpts, or open the source list from the row below the answer.
              </div>
            ) : (
              messages.map(m => (
                <div
                  key={m.id}
                  className="mx-auto max-w-3xl space-y-2 xl:max-w-4xl 2xl:max-w-5xl"
                >
                  {m.role === "user" ? (
                    <div className="flex justify-end">
                      <div className="max-w-[min(90%,42rem)] rounded-2xl border border-border/45 bg-muted/45 px-3.5 py-2.5 text-sm text-foreground shadow-sm dark:border-border/35 dark:bg-muted/25">
                        <ChatMarkdown content={m.content} />
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2 text-sm text-foreground">
                      <ChatMarkdown
                        content={m.content}
                        citationSources={
                          m.sources && m.sources.length > 0 ? m.sources : undefined
                        }
                        contextLine={m.userPrompt ?? ""}
                      />
                      {m.llmDebug && Object.keys(m.llmDebug).length > 0 && (
                        <details className="mt-1 rounded-lg border border-border/35 bg-muted/25 px-2 py-1.5 text-[10px] text-muted-foreground dark:bg-muted/15">
                          <summary className="cursor-pointer select-none font-medium text-foreground/80">
                            LLM debug
                          </summary>
                          <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap break-words font-mono leading-snug">
                            {JSON.stringify(m.llmDebug, null, 2)}
                          </pre>
                        </details>
                      )}
                      <ProjectChatAssistantReplyChrome
                        answerPlain={m.content}
                        sources={m.sources ?? []}
                        contextLine={m.userPrompt ?? ""}
                      />
                    </div>
                  )}
                </div>
              ))
            )}
            {isLoading && (
              <div className="mx-auto max-w-3xl text-xs text-muted-foreground xl:max-w-4xl 2xl:max-w-5xl">
                Thinking…
              </div>
            )}
          </div>

          <form
            onSubmit={onSubmit}
            className="sticky bottom-0 border-t border-border/40 bg-card/90 p-3 backdrop-blur-md dark:bg-card/85"
          >
            <div className="mx-auto max-w-3xl xl:max-w-4xl 2xl:max-w-5xl">
              <div className="relative rounded-2xl border border-border/45 bg-muted/25 px-3 pb-10 pt-2 shadow-sm dark:border-border/35 dark:bg-muted/15">
                <textarea
                  value={input}
                  onChange={e => setInput(e.target.value)}
                  onKeyDown={onComposerKeyDown}
                  rows={3}
                  placeholder={
                    disabled
                      ? "Chat is disabled in SAFE_LOCAL_MODE"
                      : "Ask a follow-up"
                  }
                  disabled={disabled}
                  className="w-full resize-none border-0 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
                />
                <button
                  type="button"
                  title="More actions (coming soon)"
                  className="absolute bottom-2 left-2 flex h-8 w-8 items-center justify-center rounded-lg text-lg text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                >
                  +
                </button>
                <div className="absolute bottom-2 right-2 flex flex-wrap items-center justify-end gap-2">
                  <label className="flex min-w-0 flex-1 flex-col gap-1 text-[11px] text-muted-foreground sm:min-w-[12rem]">
                    <span className="text-muted-foreground">Model</span>
                    <LlmModelFilterablePicker
                      models={pickerModels}
                      value={model}
                      onChange={v => {
                        const id = v as ProjectChatModelId;
                        setModel(id);
                        setRecentModels(p => pushRecentModelIds(p, id));
                      }}
                      recentModelIds={recentModels}
                      dropdownPlacement="above"
                      selectClassName="w-full max-w-none cursor-pointer rounded-lg border border-border/50 bg-background/80 px-2 py-1 text-[11px] text-foreground outline-none hover:border-border/60 sm:max-w-[16rem] dark:bg-background/50"
                      filterInputClassName="w-full text-[11px]"
                      containerClassName="min-w-0 w-full"
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={disabled || isLoading || !input.trim()}
                    title="Send"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border/55 bg-muted text-foreground hover:bg-muted/90 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <span className="text-base leading-none">↑</span>
                  </button>
                </div>
              </div>
              <p className="mt-2 text-center text-[10px] text-muted-foreground">
                Press Enter to send
              </p>
            </div>
          </form>

          {error && (
            <div className="space-y-2 px-4 pb-2">
              <p className="text-xs text-destructive">Chat request failed: {error}</p>
              {chatFailureDetail?.llmDebug && (
                <details className="rounded-lg border border-border/45 bg-muted/40 px-2 py-1.5 text-[10px] text-muted-foreground">
                  <summary className="cursor-pointer select-none font-medium text-foreground/80">
                    LLM debug (error response)
                  </summary>
                  <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap break-words font-mono leading-snug">
                    {JSON.stringify(chatFailureDetail.llmDebug, null, 2)}
                  </pre>
                </details>
              )}
            </div>
          )}
        </section>
      </div>
    </div>

    {renameDraft ? (
      <div
        className="fixed inset-0 z-[120] flex items-center justify-center bg-background/75 p-4 backdrop-blur-sm"
        role="presentation"
        onClick={() => setRenameDraft(null)}
      >
        <div
          role="dialog"
          aria-labelledby="project-chat-rename-title"
          className="w-full max-w-sm rounded-lg border border-border/45 bg-card p-4 shadow-xl dark:border-border/35"
          onClick={e => e.stopPropagation()}
        >
          <h3
            id="project-chat-rename-title"
            className="text-sm font-semibold text-foreground"
          >
            Rename chat
          </h3>
          <label className="mt-3 block text-[11px] font-medium text-muted-foreground">
            Title
            <input
              type="text"
              value={renameDraft.title}
              onChange={e =>
                setRenameDraft({ ...renameDraft, title: e.target.value })
              }
              className="mt-1 w-full rounded-md border border-border/50 bg-background px-2.5 py-2 text-sm text-foreground outline-none ring-offset-background focus-visible:ring-2 focus-visible:ring-ring/40"
              maxLength={120}
              autoFocus
              onKeyDown={e => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  commitRename();
                }
                if (e.key === "Escape") setRenameDraft(null);
              }}
            />
          </label>
          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              className="rounded-md px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-muted/60 hover:text-foreground"
              onClick={() => setRenameDraft(null)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="rounded-md border border-border/50 bg-muted/40 px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted/70"
              onClick={() => commitRename()}
            >
              Save
            </button>
          </div>
        </div>
      </div>
    ) : null}

    {showCatalogAlert ? (
      <div
        role="alert"
        className="fixed bottom-[max(1rem,env(safe-area-inset-bottom,0px))] right-[max(1rem,env(safe-area-inset-right,0px))] z-[100] flex w-[min(22rem,calc(100vw-2rem))] gap-3 rounded-lg border border-destructive/40 bg-card/95 p-3 pr-10 text-left shadow-lg ring-1 ring-border/30 backdrop-blur-md dark:bg-card/90"
      >
        <AlertTriangle
          className="mt-0.5 size-4 shrink-0 text-destructive"
          aria-hidden
        />
        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-sm font-medium leading-snug text-destructive">
            Model list may be incomplete
          </p>
          <p className="text-sm leading-snug text-muted-foreground">
            Discovery partially failed; the catalogue could be missing providers or models.
            Try again later or check server reachability.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCatalogAlertDismissed(true)}
          className="absolute right-2 top-2 rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          aria-label="Dismiss"
        >
          <X className="size-4" />
        </button>
      </div>
    ) : null}
    </>
  );
}
