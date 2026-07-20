"use client";

import { ChevronDown, ChevronRight, Search } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { cn } from "@web/lib/utils";

export type SessionChunkRow = {
  id: string;
  textPreview: string;
  interviewTitle: string | null;
  interviewId: string | null;
  feedbackItemId?: string | null;
  sequenceIndex: number | null;
};

type Group = {
  key: string;
  label: string;
  chunkIds: string[];
  rows: SessionChunkRow[];
};

function groupKey(row: SessionChunkRow): string {
  if (row.interviewId) return `i:${row.interviewId}`;
  if (row.feedbackItemId) return `f:${row.feedbackItemId}`;
  return "u:unassigned";
}

function groupLabel(row: SessionChunkRow): string {
  if (row.interviewId) {
    return row.interviewTitle?.trim() || `Session ${row.interviewId.slice(0, 8)}…`;
  }
  if (row.feedbackItemId) {
    return `Feedback ${row.feedbackItemId.slice(0, 8)}…`;
  }
  return "Unassigned chunks";
}

function sortRows(a: SessionChunkRow, b: SessionChunkRow): number {
  const ai = a.sequenceIndex ?? Number.POSITIVE_INFINITY;
  const bi = b.sequenceIndex ?? Number.POSITIVE_INFINITY;
  if (ai !== bi) return ai - bi;
  return a.textPreview.localeCompare(b.textPreview, undefined, { sensitivity: "base" });
}

function uniq<T>(xs: T[]): T[] {
  return [...new Set(xs)];
}

function allSelected(allIds: string[], selectedIds: string[]): boolean {
  if (allIds.length === 0) return false;
  const set = new Set(selectedIds);
  return allIds.every(id => set.has(id));
}

function someSelected(allIds: string[], selectedIds: string[]): boolean {
  if (allIds.length === 0) return false;
  const set = new Set(selectedIds);
  const any = allIds.some(id => set.has(id));
  return any && !allIds.every(id => set.has(id));
}

function toggleMany(selectedIds: string[], ids: string[], nextOn: boolean): string[] {
  const set = new Set(selectedIds);
  if (nextOn) {
    for (const id of ids) set.add(id);
  } else {
    for (const id of ids) set.delete(id);
  }
  return [...set];
}

function SelectAllRow({
  allIds,
  selectedIds,
  onChangeSelectedIds,
  label = "Select all",
  className
}: {
  allIds: string[];
  selectedIds: string[];
  onChangeSelectedIds: (ids: string[]) => void;
  label?: string;
  className?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const checked = allSelected(allIds, selectedIds);
  const indeterminate = someSelected(allIds, selectedIds);

  useEffect(() => {
    if (inputRef.current) inputRef.current.indeterminate = indeterminate;
  }, [indeterminate]);

  return (
    <label
      className={cn(
        "flex cursor-pointer items-center gap-2 rounded border border-border/30 bg-background/40 px-2 py-1.5 text-[11px] text-foreground/90 hover:bg-muted/50",
        className
      )}
    >
      <input
        ref={inputRef}
        type="checkbox"
        checked={checked}
        disabled={allIds.length === 0}
        onChange={e => onChangeSelectedIds(toggleMany(selectedIds, allIds, e.target.checked))}
        className="shrink-0"
      />
      <span className="min-w-0">
        {label}
        {allIds.length > 0 ? (
          <span className="text-muted-foreground"> ({allIds.length})</span>
        ) : null}
      </span>
    </label>
  );
}

export function ChunkSessionChunkPicker({
  chunks,
  selectedChunkIds,
  onChangeSelectedChunkIds,
  placeholder = "Search chunks…",
  className
}: {
  chunks: SessionChunkRow[];
  selectedChunkIds: string[];
  onChangeSelectedChunkIds: (ids: string[]) => void;
  placeholder?: string;
  className?: string;
}) {
  const [q, setQ] = useState("");
  const qNorm = q.trim().toLowerCase();

  const filteredChunks = useMemo(() => {
    if (!qNorm) return chunks;
    return chunks.filter(c => {
      const text = c.textPreview.toLowerCase();
      if (text.includes(qNorm)) return true;
      const title = c.interviewTitle?.toLowerCase() ?? "";
      if (title.includes(qNorm)) return true;
      if ((c.interviewId ?? "").toLowerCase().includes(qNorm)) return true;
      if ((c.feedbackItemId ?? "").toLowerCase().includes(qNorm)) return true;
      return false;
    });
  }, [chunks, qNorm]);

  const groups = useMemo((): Group[] => {
    const byKey = new Map<string, Group>();
    for (const row of filteredChunks) {
      const key = groupKey(row);
      const g = byKey.get(key) ?? {
        key,
        label: groupLabel(row),
        chunkIds: [],
        rows: []
      };
      g.chunkIds.push(row.id);
      g.rows.push(row);
      byKey.set(key, g);
    }
    const list = [...byKey.values()];
    for (const g of list) {
      g.chunkIds = uniq(g.chunkIds);
      g.rows.sort(sortRows);
    }
    return list.sort((a, b) =>
      a.label.localeCompare(b.label, undefined, { sensitivity: "base" })
    );
  }, [filteredChunks]);

  const allFilteredIds = useMemo(
    () => uniq(filteredChunks.map(c => c.id)),
    [filteredChunks]
  );

  const [openKeys, setOpenKeys] = useState<Record<string, boolean>>({});
  useEffect(() => {
    // Default to expanded when the list is small; otherwise keep it compact.
    if (groups.length === 0) return;
    if (Object.keys(openKeys).length > 0) return;
    const defaultOpen: Record<string, boolean> = {};
    const expand = groups.length <= 3;
    for (const g of groups) defaultOpen[g.key] = expand;
    setOpenKeys(defaultOpen);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groups.length]);

  return (
    <div className={cn("space-y-2", className)}>
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <input
          type="search"
          value={q}
          onChange={e => setQ(e.target.value)}
          placeholder={placeholder}
          autoComplete="off"
          className="w-full rounded border border-border/50 bg-background px-7 py-1.5 text-[11px] text-foreground placeholder:text-muted-foreground"
        />
      </div>

      <SelectAllRow
        allIds={allFilteredIds}
        selectedIds={selectedChunkIds}
        onChangeSelectedIds={onChangeSelectedChunkIds}
        label={qNorm ? "Select all (filtered)" : "Select all"}
      />

      <div className="max-h-72 overflow-y-auto rounded border border-border/30 bg-background/40 p-1.5">
        {groups.length === 0 ? (
          <p className="px-1 py-2 text-[11px] text-muted-foreground">
            {chunks.length === 0 ? "No chunks available yet." : "No matches."}
          </p>
        ) : (
          <div className="space-y-1">
            {groups.map(g => {
              const open = openKeys[g.key] ?? false;
              const groupAll = g.chunkIds;
              return (
                <div key={g.key} className="rounded border border-border/25 bg-background/40">
                  <div className="flex items-center gap-2 px-2 py-1.5">
                    <button
                      type="button"
                      className="flex items-center gap-1 rounded px-1 py-0.5 text-[11px] text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                      onClick={() =>
                        setOpenKeys(prev => ({ ...prev, [g.key]: !(prev[g.key] ?? false) }))
                      }
                      aria-expanded={open}
                      aria-controls={`chunk-group-${g.key}`}
                    >
                      {open ? (
                        <ChevronDown className="h-3.5 w-3.5" aria-hidden />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5" aria-hidden />
                      )}
                      <span className="truncate">{g.label}</span>
                    </button>

                    <div className="ml-auto flex items-center gap-2">
                      <SelectAllRow
                        allIds={groupAll}
                        selectedIds={selectedChunkIds}
                        onChangeSelectedIds={onChangeSelectedChunkIds}
                        label="All"
                        className="border-border/20 bg-transparent px-1.5 py-1 hover:bg-muted/50"
                      />
                    </div>
                  </div>

                  {open ? (
                    <ul
                      id={`chunk-group-${g.key}`}
                      className="space-y-0.5 border-t border-border/25 px-2 py-1.5"
                    >
                      {g.rows.map(row => {
                        const checked = selectedChunkIds.includes(row.id);
                        const seq =
                          row.sequenceIndex != null ? `#${row.sequenceIndex}` : null;
                        return (
                          <li key={row.id}>
                            <label className="flex cursor-pointer items-start gap-2 rounded px-1 py-1 hover:bg-muted/60">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={e =>
                                  onChangeSelectedChunkIds(
                                    toggleMany(selectedChunkIds, [row.id], e.target.checked)
                                  )
                                }
                                className="mt-0.5 shrink-0"
                              />
                              <span className="min-w-0">
                                <span className="block text-[11px] font-medium text-foreground line-clamp-2">
                                  {row.textPreview}
                                </span>
                                <span className="mt-0.5 block text-[10px] text-muted-foreground">
                                  {seq ? <span className="font-mono">{seq}</span> : null}
                                  {seq ? " · " : null}
                                  <span className="font-mono">{row.id.slice(0, 8)}…</span>
                                </span>
                              </span>
                            </label>
                          </li>
                        );
                      })}
                    </ul>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

