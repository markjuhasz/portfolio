"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

export type ChunkSourceOption = {
  interviewId: string;
  title: string;
  chunkCount: number;
};

export function ChunksCatalogToolbar({
  projectId,
  sources
}: {
  projectId: string;
  sources: ChunkSourceOption[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();
  const [busyDelete, setBusyDelete] = useState(false);
  const [interviewSearchQuery, setInterviewSearchQuery] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false);
  const pickerContainerRef = useRef<HTMLDivElement>(null);

  const selectedIdsOrdered = useMemo(() => {
    const raw = searchParams.get("interviews") ?? "";
    const seen = new Set<string>();
    const ordered: string[] = [];
    for (const segment of raw.split(",")) {
      const id = segment.trim();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      ordered.push(id);
    }
    return ordered;
  }, [searchParams]);

  const selectedIdSet = useMemo(() => new Set(selectedIdsOrdered), [selectedIdsOrdered]);

  const sourceById = useMemo(
    () => new Map(sources.map(s => [s.interviewId, s])),
    [sources]
  );

  const searchSuggestions = useMemo(() => {
    const q = interviewSearchQuery.trim().toLowerCase();
    return sources
      .filter(s => !selectedIdSet.has(s.interviewId))
      .filter(s => q === "" || s.title.toLowerCase().includes(q))
      .slice(0, 80);
  }, [sources, selectedIdSet, interviewSearchQuery]);

  useEffect(() => {
    function onPointerDown(e: MouseEvent) {
      const el = pickerContainerRef.current;
      if (!el || el.contains(e.target as Node)) return;
      setPickerOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, []);

  function applyInterviewFilter(ids: string[]) {
    const q = new URLSearchParams(searchParams.toString());
    if (ids.length === 0) q.delete("interviews");
    else q.set("interviews", ids.join(","));
    const qs = q.toString();
    startTransition(() => {
      router.push(qs ? `${pathname}?${qs}` : pathname);
    });
  }

  function clearFilter() {
    applyInterviewFilter([]);
  }

  function selectOnly(ids: string[]) {
    applyInterviewFilter(ids);
  }

  function removeInterview(id: string) {
    applyInterviewFilter(selectedIdsOrdered.filter(i => i !== id));
  }

  function addInterview(id: string) {
    if (selectedIdSet.has(id)) return;
    applyInterviewFilter([...selectedIdsOrdered, id]);
    setInterviewSearchQuery("");
    setPickerOpen(true);
  }

  async function deleteForInterviews(interviewIds: string[], label: string) {
    if (interviewIds.length === 0) return;
    const ok = window.confirm(
      `Delete all ${label}? This removes chunks and their code assignments for ${interviewIds.length} session(s). This cannot be undone.`
    );
    if (!ok) return;
    setBusyDelete(true);
    try {
      const res = await fetch(`/api/v1/projects/${projectId}/chunks/delete-by-interviews`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ interviewIds })
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => null)) as { error?: string } | null;
        window.alert(j?.error ?? `Delete failed (${res.status})`);
        return;
      }
      clearFilter();
      router.refresh();
    } finally {
      setBusyDelete(false);
    }
  }

  const selectedCount = sources
    .filter(s => selectedIdSet.has(s.interviewId))
    .reduce((n, s) => n + s.chunkCount, 0);

  function pillLabel(id: string): string {
    const s = sourceById.get(id);
    if (s?.title?.trim()) return s.title.trim();
    return id ? `Session ${id.slice(0, 8)}…` : id;
  }

  if (sources.length === 0) return null;

  return (
    <div className="space-y-3 rounded-md border border-border/40 bg-background/40 p-3 text-xs">
      <div className="font-medium text-foreground/90">Filter by session (source)</div>
      <p className="text-[11px] text-muted-foreground">
        Search sessions below and add them as pills—same pattern as observation codes on the project
        map. Multiple sessions show the union of their chunks. The URL updates so you can share the
        view.
      </p>

      <div ref={pickerContainerRef} className="space-y-2 text-xs text-foreground/90">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="block text-[11px] uppercase tracking-wide text-muted-foreground">
            Sessions
          </span>
          {selectedIdsOrdered.length > 0 && (
            <button
              type="button"
              onClick={clearFilter}
              disabled={pending || busyDelete}
              className="text-[11px] text-sky-400 hover:text-sky-300 hover:underline disabled:opacity-50"
            >
              Clear all
            </button>
          )}
        </div>

        {selectedIdsOrdered.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {selectedIdsOrdered.map(id => {
              const src = sourceById.get(id);
              return (
                <span
                  key={id}
                  className="inline-flex max-w-full items-center gap-1 rounded-full border border-border/55 bg-card pl-2 pr-1 py-0.5 text-[11px] text-foreground"
                >
                  <span className="min-w-0 truncate" title={pillLabel(id)}>
                    {pillLabel(id)}
                  </span>
                  {src != null && (
                    <span className="shrink-0 text-muted-foreground">({src.chunkCount})</span>
                  )}
                  <button
                    type="button"
                    onClick={() => removeInterview(id)}
                    disabled={pending || busyDelete}
                    className="shrink-0 rounded px-1 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
                    aria-label={`Remove ${pillLabel(id)}`}
                  >
                    ×
                  </button>
                </span>
              );
            })}
          </div>
        )}

        <div className="relative">
          <input
            type="search"
            value={interviewSearchQuery}
            onChange={e => {
              setInterviewSearchQuery(e.target.value);
              setPickerOpen(true);
            }}
            onFocus={() => setPickerOpen(true)}
            onKeyDown={e => {
              if (e.key === "Escape") {
                e.preventDefault();
                setPickerOpen(false);
              }
            }}
            placeholder="Search sessions to add…"
            className="w-full rounded border border-border/50 bg-background px-2 py-1.5 text-xs text-foreground placeholder:text-muted-foreground"
            autoComplete="off"
            aria-autocomplete="list"
            aria-expanded={pickerOpen}
            aria-controls="chunks-catalog-interview-suggestions"
            disabled={pending || busyDelete}
          />
          {pickerOpen && (
            <div
              id="chunks-catalog-interview-suggestions"
              role="listbox"
              className="absolute left-0 right-0 top-full z-20 mt-1 max-h-48 overflow-y-auto rounded border border-border/50 bg-background py-1 shadow-lg"
            >
              {searchSuggestions.length === 0 ? (
                <p className="px-2 py-2 text-[11px] text-muted-foreground">
                  {sources.length === 0
                    ? "No sessions with chunks yet."
                    : selectedIdSet.size >= sources.length
                      ? "All listed sessions are selected."
                      : "No sessions match your search."}
                </p>
              ) : (
                searchSuggestions.map(s => (
                  <button
                    key={s.interviewId}
                    type="button"
                    role="option"
                    onMouseDown={e => e.preventDefault()}
                    onClick={() => addInterview(s.interviewId)}
                    className="flex w-full items-center justify-between gap-2 px-2 py-1.5 text-left text-[11px] text-foreground hover:bg-muted"
                  >
                    <span className="min-w-0 truncate" title={s.title}>
                      {s.title}
                    </span>
                    <span className="shrink-0 text-muted-foreground">({s.chunkCount})</span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>
        <p className="text-[11px] text-muted-foreground">
          Leave empty to show all sessions (subject to row limits). With pills, only those sessions
          are listed.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className="rounded border border-border/55 px-2 py-1 text-foreground/90 hover:bg-muted disabled:opacity-50"
          onClick={() => {
            const only = sources.filter(s => s.chunkCount > 0).map(s => s.interviewId);
            selectOnly(only);
          }}
          disabled={pending || busyDelete}
        >
          Select all listed
        </button>
        {selectedIdSet.size > 0 && (
          <button
            type="button"
            className="rounded border border-rose-800/80 bg-rose-950/30 px-2 py-1 text-rose-200 hover:bg-rose-950/50 disabled:opacity-50"
            disabled={busyDelete || pending}
            onClick={() =>
              deleteForInterviews(
                [...selectedIdsOrdered],
                `${selectedIdSet.size} filtered session(s) (~${selectedCount} chunks)`
              )
            }
          >
            {busyDelete
              ? "Deleting…"
              : `Delete all chunks in filtered sessions (${selectedIdSet.size})`}
          </button>
        )}
      </div>
    </div>
  );
}

export function DeleteChunksForSessionButton({
  projectId,
  interviewId,
  title,
  chunkCount
}: {
  projectId: string;
  interviewId: string;
  title: string;
  chunkCount: number;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function onDelete() {
    const ok = window.confirm(
      `Delete all ${chunkCount} chunk(s) for “${title}”? This cannot be undone.`
    );
    if (!ok) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/v1/projects/${projectId}/chunks/delete-by-interviews`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ interviewIds: [interviewId] })
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => null)) as { error?: string } | null;
        window.alert(j?.error ?? `Delete failed (${res.status})`);
        return;
      }
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      onClick={onDelete}
      disabled={busy || chunkCount === 0}
      className="shrink-0 rounded border border-rose-900/70 bg-rose-950/25 px-2 py-0.5 text-[11px] text-rose-200/90 hover:bg-rose-950/45 disabled:opacity-40"
    >
      {busy ? "…" : "Delete all in session"}
    </button>
  );
}
