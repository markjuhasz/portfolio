"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@web/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle
} from "@web/components/ui/sheet";

type CodeRow = {
  id?: string;
  /** Stable key for new codes so sample dropdown values stay unique before save */
  tempKey?: string;
  label: string;
  description?: string | null;
  sortOrder?: number;
  deprecatedAt?: string | null;
  supersededByCodeId?: string | null;
};

type SampleCodeLinkRow = {
  codeId?: string | null;
  codeTempKey?: string | null;
  /** 0..1, null = unspecified */
  confidence?: number | null;
};

type SampleChunkRow = {
  id?: string;
  text: string;
  notes?: string | null;
  sortOrder?: number;
  codeLinks: SampleCodeLinkRow[];
};

type CodebookRow = {
  id: string;
  name: string;
  description?: string | null;
  codes: CodeRow[];
  sampleChunks: SampleChunkRow[];
};

function newCodeTempKey() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `t-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
}

function linkSelectValue(link: SampleCodeLinkRow): string {
  if (link.codeId) return link.codeId;
  if (link.codeTempKey) return `temp:${link.codeTempKey}`;
  return "";
}

function normalizeSampleChunkFromApi(raw: {
  id?: string;
  text?: string;
  notes?: string | null;
  sortOrder?: number;
  codeLinks?: Array<{
    codeId?: string;
    confidence?: number | null;
    code?: { id: string; label: string } | null;
  }>;
}): SampleChunkRow {
  const links = Array.isArray(raw.codeLinks) ? raw.codeLinks : [];
  return {
    id: raw.id,
    text: typeof raw.text === "string" ? raw.text : "",
    notes: raw.notes ?? null,
    sortOrder: raw.sortOrder,
    codeLinks: links.map(l => ({
      codeId: l.codeId ?? l.code?.id ?? null,
      codeTempKey: null,
      confidence:
        typeof l.confidence === "number" && Number.isFinite(l.confidence)
          ? Math.max(0, Math.min(1, l.confidence))
          : null
    }))
  };
}

function normalizeCodeFromApi(raw: Record<string, unknown>): CodeRow {
  const id = typeof raw.id === "string" ? raw.id : undefined;
  const label = typeof raw.label === "string" ? raw.label : "";
  const description =
    typeof raw.description === "string" || raw.description === null
      ? (raw.description as string | null)
      : null;
  const sortOrder = typeof raw.sortOrder === "number" ? raw.sortOrder : undefined;
  const deprecatedAt =
    raw.deprecatedAt instanceof Date
      ? raw.deprecatedAt.toISOString()
      : typeof raw.deprecatedAt === "string"
        ? raw.deprecatedAt
        : null;
  const supersededByCodeId =
    typeof raw.supersededByCodeId === "string" ? raw.supersededByCodeId : null;
  return {
    id,
    label,
    description,
    sortOrder,
    deprecatedAt,
    supersededByCodeId
  };
}

function normalizeCodebooksFromApi(rows: Record<string, unknown>[]): CodebookRow[] {
  return rows.map(cb => {
    const rawCodes = Array.isArray(cb.codes) ? cb.codes : [];
    const codes = (rawCodes as Record<string, unknown>[]).map(normalizeCodeFromApi);
    return {
      ...(cb as unknown as CodebookRow),
      codes,
      sampleChunks: (
        (Array.isArray(cb.sampleChunks) ? cb.sampleChunks : []) as Parameters<
          typeof normalizeSampleChunkFromApi
        >[0][]
      ).map(normalizeSampleChunkFromApi)
    };
  });
}

function parseConfidenceInput(raw: string): number | null {
  const t = raw.trim();
  if (t === "") return null;
  const n = Number(t);
  if (!Number.isFinite(n)) return null;
  return Math.max(0, Math.min(1, n));
}

export function CodebookManager({
  projectId,
  initialCodebooks
}: {
  projectId: string;
  /** Prisma-shaped rows; normalized on load */
  initialCodebooks: Record<string, unknown>[];
}) {
  const [codebooks, setCodebooks] = useState<CodebookRow[]>(() =>
    normalizeCodebooksFromApi(initialCodebooks)
  );
  const [selectedId, setSelectedId] = useState<string | null>(() => {
    const id = initialCodebooks[0]?.id;
    return typeof id === "string" ? id : null;
  });
  const [busy, setBusy] = useState(false);
  const [usageByCodeId, setUsageByCodeId] = useState<Map<string, number>>(() => new Map());
  const [mergeOpen, setMergeOpen] = useState(false);
  const [mergeSelectedIds, setMergeSelectedIds] = useState<Set<string>>(() => new Set());
  const [mergeKeepId, setMergeKeepId] = useState<string>("");
  const [deprecateOpen, setDeprecateOpen] = useState(false);
  const [deprecateCodeId, setDeprecateCodeId] = useState<string | null>(null);
  const [deprecateReplaceId, setDeprecateReplaceId] = useState<string>("");

  const selected = useMemo(
    () => codebooks.find(c => c.id === selectedId) ?? null,
    [codebooks, selectedId]
  );

  const loadUsage = useCallback(async () => {
    try {
      const res = await fetch(`/api/v1/projects/${projectId}/codes/usage`);
      const data = (await res.json()) as {
        usage?: Array<{ codeId: string; assignmentCount: number }>;
      };
      const m = new Map<string, number>();
      for (const u of data.usage ?? []) {
        m.set(u.codeId, u.assignmentCount);
      }
      setUsageByCodeId(m);
    } catch {
      /* ignore */
    }
  }, [projectId]);

  const reloadCodebooks = useCallback(async () => {
    const res = await fetch(`/api/v1/projects/${projectId}/codebooks`);
    const data = (await res.json()) as { codebooks?: Record<string, unknown>[] };
    const rows = normalizeCodebooksFromApi(data.codebooks ?? []);
    setCodebooks(rows);
  }, [projectId]);

  useEffect(() => {
    void loadUsage();
  }, [loadUsage]);

  const replaceSelected = (next: CodebookRow) => {
    setCodebooks(prev => prev.map(c => (c.id === next.id ? next : c)));
  };

  const unsavedCodeFingerprint = selected
    ? selected.codes.map(c => `${c.id ?? ""}:${c.tempKey ?? ""}`).join("|")
    : "";

  useEffect(() => {
    if (!selected) return;
    const idx = selected.codes.findIndex(c => !c.id && !c.tempKey);
    if (idx === -1) return;
    const nextCodes = [...selected.codes];
    nextCodes[idx] = { ...nextCodes[idx]!, tempKey: newCodeTempKey() };
    replaceSelected({ ...selected, codes: nextCodes });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only normalize rows missing tempKey
  }, [selected?.id, unsavedCodeFingerprint]);

  const createCodebook = async () => {
    const name = window.prompt("Codebook name");
    if (!name?.trim()) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/v1/projects/${projectId}/codebooks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim() })
      });
      const j = await res.json();
      if (!res.ok) throw new Error(typeof j?.error === "string" ? j.error : "Create failed");
      const row = normalizeCodebooksFromApi([j as Record<string, unknown>])[0]!;
      setCodebooks(prev => [row, ...prev]);
      setSelectedId(row.id);
    } catch (e) {
      window.alert(e instanceof Error ? e.message : "Failed to create codebook");
    } finally {
      setBusy(false);
    }
  };

  const saveSelected = async () => {
    if (!selected) return;
    setBusy(true);
    try {
      const payload = {
        name: selected.name,
        description: selected.description ?? null,
        codes: selected.codes.map((c, i) => ({
          id: c.id,
          tempKey: c.id ? undefined : c.tempKey,
          label: c.label,
          description: c.description ?? null,
          sortOrder: i
        })),
        sampleChunks: selected.sampleChunks.map((s, i) => ({
          id: s.id,
          text: s.text,
          notes: s.notes ?? null,
          sortOrder: i,
          codeLinks: s.codeLinks
            .filter(l => !!(l.codeId || l.codeTempKey))
            .map(l => ({
              codeId: l.codeId ?? null,
              codeTempKey: l.codeTempKey ?? null,
              confidence: l.confidence ?? null
            }))
        }))
      };
      const res = await fetch(
        `/api/v1/projects/${projectId}/codebooks/${selected.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        }
      );
      const j = await res.json();
      if (!res.ok) throw new Error(typeof j?.error === "string" ? j.error : "Save failed");
      replaceSelected(normalizeCodebooksFromApi([j as Record<string, unknown>])[0]!);
      void loadUsage();
    } catch (e) {
      window.alert(e instanceof Error ? e.message : "Failed to save codebook");
    } finally {
      setBusy(false);
    }
  };

  const deleteSelected = async () => {
    if (!selected) return;
    if (!window.confirm(`Delete codebook "${selected.name}"?`)) return;
    setBusy(true);
    try {
      const res = await fetch(
        `/api/v1/projects/${projectId}/codebooks/${selected.id}`,
        { method: "DELETE" }
      );
      const j = await res.json().catch(() => null);
      if (!res.ok) throw new Error(typeof j?.error === "string" ? j.error : "Delete failed");
      setCodebooks(prev => prev.filter(c => c.id !== selected.id));
      setSelectedId(prev => {
        if (prev !== selected.id) return prev;
        const next = codebooks.find(c => c.id !== selected.id);
        return next?.id ?? null;
      });
    } catch (e) {
      window.alert(e instanceof Error ? e.message : "Failed to delete codebook");
    } finally {
      setBusy(false);
    }
  };

  const openMergeSheet = () => {
    const ids = [...mergeSelectedIds].filter(id => selected?.codes.some(c => c.id === id));
    if (ids.length < 2) {
      window.alert("Select at least two saved codes (with checkboxes) to merge.");
      return;
    }
    setMergeKeepId(ids[0]!);
    setMergeOpen(true);
  };

  const runMerge = async () => {
    if (!selected || !mergeKeepId) return;
    const sources = [...mergeSelectedIds].filter(id => id !== mergeKeepId);
    if (sources.length === 0) {
      window.alert("Choose a different code to keep, or select codes to merge away.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/v1/projects/${projectId}/codes/merge`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetCodeId: mergeKeepId,
          sourceCodeIds: sources
        })
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof j?.error === "string" ? j.error : "Merge failed");
      setMergeOpen(false);
      setMergeSelectedIds(new Set());
      await reloadCodebooks();
      await loadUsage();
    } catch (e) {
      window.alert(e instanceof Error ? e.message : "Merge failed");
    } finally {
      setBusy(false);
    }
  };

  const openDeprecate = (codeId: string) => {
    setDeprecateCodeId(codeId);
    setDeprecateReplaceId("");
    setDeprecateOpen(true);
  };

  const runDeprecate = async () => {
    if (!deprecateCodeId) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/v1/projects/${projectId}/codes/${deprecateCodeId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          deprecated: true,
          supersededByCodeId: deprecateReplaceId.trim() || null
        })
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof j?.error === "string" ? j.error : "Update failed");
      setDeprecateOpen(false);
      setDeprecateCodeId(null);
      await reloadCodebooks();
    } catch (e) {
      window.alert(e instanceof Error ? e.message : "Update failed");
    } finally {
      setBusy(false);
    }
  };

  const runUndeprecate = async (codeId: string) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/v1/projects/${projectId}/codes/${codeId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deprecated: false })
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof j?.error === "string" ? j.error : "Update failed");
      await reloadCodebooks();
    } catch (e) {
      window.alert(e instanceof Error ? e.message : "Update failed");
    } finally {
      setBusy(false);
    }
  };

  const toggleMergeSelect = (codeId: string) => {
    setMergeSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(codeId)) next.delete(codeId);
      else next.add(codeId);
      return next;
    });
  };

  return (
    <div className="grid gap-4 md:grid-cols-[260px_1fr]">
      <section className="space-y-2 rounded-md border border-border/40 bg-card/40 p-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Codebooks
          </h2>
          <Button type="button" size="sm" onClick={() => void createCodebook()} disabled={busy}>
            New
          </Button>
        </div>
        <div className="space-y-1">
          {codebooks.map(cb => (
            <button
              key={cb.id}
              type="button"
              onClick={() => setSelectedId(cb.id)}
              className={`w-full rounded border px-2 py-1 text-left text-xs ${
                selectedId === cb.id
                  ? "border-sky-500 bg-muted text-foreground"
                  : "border-border/40 bg-background/40 text-foreground/90 hover:bg-muted/60"
              }`}
            >
              {cb.name}
            </button>
          ))}
          {codebooks.length === 0 && (
            <p className="text-xs text-muted-foreground">No codebooks yet.</p>
          )}
        </div>
      </section>

      <section className="space-y-3 rounded-md border border-border/40 bg-card/40 p-3">
        {!selected ? (
          <p className="text-sm text-muted-foreground">Select or create a codebook.</p>
        ) : (
          <>
            <div className="grid gap-2 md:grid-cols-2">
              <label className="space-y-1">
                <span className="block text-xs text-muted-foreground">Name</span>
                <input
                  className="w-full rounded border border-border/50 bg-background px-2 py-1 text-sm"
                  value={selected.name}
                  onChange={e =>
                    replaceSelected({ ...selected, name: e.target.value })
                  }
                />
              </label>
              <label className="space-y-1">
                <span className="block text-xs text-muted-foreground">Description</span>
                <input
                  className="w-full rounded border border-border/50 bg-background px-2 py-1 text-sm"
                  value={selected.description ?? ""}
                  onChange={e =>
                    replaceSelected({ ...selected, description: e.target.value })
                  }
                />
              </label>
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Codes
                </h3>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => void openMergeSheet()}
                  >
                    Merge selected
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      replaceSelected({
                        ...selected,
                        codes: [
                          ...selected.codes,
                          { label: "", description: "", tempKey: newCodeTempKey() }
                        ]
                      })
                    }
                  >
                    Add code
                  </Button>
                </div>
              </div>
              <p className="text-[11px] text-muted-foreground">
                Groundedness shows chunk assignments for each code. Merge moves assignments and example
                links into the code you keep; source codes are removed. Deprecate hides a code from
                primary use while keeping history.
              </p>
              {selected.codes.map((c, i) => {
                const isDeprecated = !!c.deprecatedAt;
                const canMergeSelect = !!c.id;
                return (
                  <div
                    key={c.id ?? c.tempKey ?? `new-${i}`}
                    className={`grid gap-2 rounded border border-border/30 p-2 md:grid-cols-[auto_1fr_2fr_auto] ${isDeprecated ? "opacity-70" : ""}`}
                  >
                    <div className="flex flex-col items-center justify-start gap-1 pt-1">
                      {canMergeSelect ? (
                        <input
                          type="checkbox"
                          checked={mergeSelectedIds.has(c.id!)}
                          onChange={() => toggleMergeSelect(c.id!)}
                          title="Include in merge"
                          className="h-4 w-4 accent-sky-500"
                        />
                      ) : (
                        <span className="w-4" />
                      )}
                      <span
                        className="text-[10px] tabular-nums text-muted-foreground"
                        title="Chunk assignments (groundedness)"
                      >
                        {c.id ? (usageByCodeId.get(c.id) ?? 0) : "—"}
                      </span>
                    </div>
                    <input
                      className="rounded border border-border/50 bg-background px-2 py-1 text-sm"
                      placeholder="Code label"
                      value={c.label}
                      onChange={e => {
                        const next = [...selected.codes];
                        next[i] = { ...next[i]!, label: e.target.value };
                        replaceSelected({ ...selected, codes: next });
                      }}
                    />
                    <input
                      className="rounded border border-border/50 bg-background px-2 py-1 text-sm"
                      placeholder="Definition"
                      value={c.description ?? ""}
                      onChange={e => {
                        const next = [...selected.codes];
                        next[i] = { ...next[i]!, description: e.target.value };
                        replaceSelected({ ...selected, codes: next });
                      }}
                    />
                    <div className="flex flex-col gap-1 md:items-end">
                      {isDeprecated && (
                        <span className="text-[10px] font-medium uppercase text-amber-600/90">
                          Deprecated
                        </span>
                      )}
                      <div className="flex flex-wrap gap-1">
                        {c.id &&
                          (isDeprecated ? (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={busy}
                              onClick={() => void runUndeprecate(c.id!)}
                            >
                              Reactivate
                            </Button>
                          ) : (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={busy}
                              onClick={() => openDeprecate(c.id!)}
                            >
                              Deprecate
                            </Button>
                          ))}
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            const next = selected.codes.filter((_, idx) => idx !== i);
                            replaceSelected({ ...selected, codes: next });
                          }}
                        >
                          Remove
                        </Button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Sample chunks
                </h3>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    replaceSelected({
                      ...selected,
                      sampleChunks: [
                        ...selected.sampleChunks,
                        { text: "", notes: "", codeLinks: [] }
                      ]
                    })
                  }
                >
                  Add sample
                </Button>
              </div>
              {selected.sampleChunks.map((s, i) => (
                <div key={s.id ?? `sample-${i}`} className="space-y-2 rounded border border-border/40 p-2">
                  <textarea
                    className="w-full rounded border border-border/50 bg-background px-2 py-1 text-sm"
                    rows={3}
                    placeholder="Example chunk text"
                    value={s.text}
                    onChange={e => {
                      const next = [...selected.sampleChunks];
                      next[i] = { ...next[i]!, text: e.target.value };
                      replaceSelected({ ...selected, sampleChunks: next });
                    }}
                  />
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs text-muted-foreground">
                        Linked codes (optional, multiple) and confidence 0–1 per link
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          const next = [...selected.sampleChunks];
                          next[i] = {
                            ...next[i]!,
                            codeLinks: [
                              ...next[i]!.codeLinks,
                              { codeId: null, codeTempKey: null, confidence: null }
                            ]
                          };
                          replaceSelected({ ...selected, sampleChunks: next });
                        }}
                      >
                        Add linked code
                      </Button>
                    </div>
                    {s.codeLinks.length === 0 && (
                      <p className="text-xs text-muted-foreground">No codes linked to this example.</p>
                    )}
                    {s.codeLinks.map((link, li) => (
                      <div
                        key={`sample-${i}-link-${li}`}
                        className="grid gap-2 md:grid-cols-[1fr_minmax(6rem,8rem)_auto]"
                      >
                        <select
                          className="rounded border border-border/50 bg-background px-2 py-1 text-sm"
                          value={linkSelectValue(link)}
                          onChange={e => {
                            const v = e.target.value;
                            const next = [...selected.sampleChunks];
                            const links = [...next[i]!.codeLinks];
                            if (!v) {
                              links[li] = {
                                ...links[li]!,
                                codeId: null,
                                codeTempKey: null
                              };
                            } else if (v.startsWith("temp:")) {
                              links[li] = {
                                ...links[li]!,
                                codeId: null,
                                codeTempKey: v.slice("temp:".length)
                              };
                            } else {
                              links[li] = {
                                ...links[li]!,
                                codeId: v,
                                codeTempKey: null
                              };
                            }
                            next[i] = { ...next[i]!, codeLinks: links };
                            replaceSelected({ ...selected, sampleChunks: next });
                          }}
                        >
                          <option value="">(pick code)</option>
                          {selected.codes.map((c, ci) => {
                            const optValue = c.id ?? (c.tempKey ? `temp:${c.tempKey}` : "");
                            return (
                              <option
                                key={c.id ?? c.tempKey ?? `opt-${ci}`}
                                value={optValue}
                                disabled={!optValue}
                              >
                                {c.label || "(unnamed)"}
                              </option>
                            );
                          })}
                        </select>
                        <label className="flex items-center gap-2 text-xs text-muted-foreground">
                          <span className="shrink-0">conf.</span>
                          <input
                            type="number"
                            min={0}
                            max={1}
                            step={0.05}
                            className="w-full rounded border border-border/50 bg-background px-2 py-1 text-sm text-foreground"
                            placeholder="0–1"
                            value={
                              link.confidence === null || link.confidence === undefined
                                ? ""
                                : String(link.confidence)
                            }
                            onChange={e => {
                              const next = [...selected.sampleChunks];
                              const links = [...next[i]!.codeLinks];
                              links[li] = {
                                ...links[li]!,
                                confidence: parseConfidenceInput(e.target.value)
                              };
                              next[i] = { ...next[i]!, codeLinks: links };
                              replaceSelected({ ...selected, sampleChunks: next });
                            }}
                          />
                        </label>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="justify-self-end"
                          onClick={() => {
                            const next = [...selected.sampleChunks];
                            next[i] = {
                              ...next[i]!,
                              codeLinks: next[i]!.codeLinks.filter((_, j) => j !== li)
                            };
                            replaceSelected({ ...selected, sampleChunks: next });
                          }}
                        >
                          Remove
                        </Button>
                      </div>
                    ))}
                  </div>
                  <div className="grid gap-2 md:grid-cols-[1fr_auto]">
                    <input
                      className="rounded border border-border/50 bg-background px-2 py-1 text-sm"
                      placeholder="Notes"
                      value={s.notes ?? ""}
                      onChange={e => {
                        const next = [...selected.sampleChunks];
                        next[i] = { ...next[i]!, notes: e.target.value };
                        replaceSelected({ ...selected, sampleChunks: next });
                      }}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        const next = selected.sampleChunks.filter((_, idx) => idx !== i);
                        replaceSelected({ ...selected, sampleChunks: next });
                      }}
                    >
                      Remove sample
                    </Button>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <Button type="button" onClick={() => void saveSelected()} disabled={busy}>
                Save codebook
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => void deleteSelected()}
                disabled={busy}
              >
                Delete
              </Button>
            </div>
          </>
        )}
      </section>

      <Sheet open={mergeOpen} onOpenChange={setMergeOpen}>
        <SheetContent side="right" className="sm:max-w-md">
          <SheetHeader>
            <SheetTitle>Merge codes</SheetTitle>
            <SheetDescription>
              The code you keep keeps its id and gains assignments from the others. Merged codes are
              deleted. This cannot be undone.
            </SheetDescription>
          </SheetHeader>
          <div className="space-y-3 px-4">
            <label className="block space-y-1 text-sm">
              <span className="text-muted-foreground">Keep (target)</span>
              <select
                className="w-full rounded border border-border/50 bg-background px-2 py-2 text-sm"
                value={mergeKeepId}
                onChange={e => setMergeKeepId(e.target.value)}
              >
                {[...mergeSelectedIds].map(id => {
                  const row = selected?.codes.find(c => c.id === id);
                  if (!row) return null;
                  return (
                    <option key={id} value={id}>
                      {row.label || id}
                    </option>
                  );
                })}
              </select>
            </label>
            <p className="text-xs text-muted-foreground">
              Sources to absorb:{" "}
              {[...mergeSelectedIds]
                .filter(id => id !== mergeKeepId)
                .map(id => selected?.codes.find(c => c.id === id)?.label || id)
                .join(", ") || "—"}
            </p>
          </div>
          <SheetFooter>
            <Button type="button" variant="outline" onClick={() => setMergeOpen(false)}>
              Cancel
            </Button>
            <Button type="button" disabled={busy} onClick={() => void runMerge()}>
              Merge
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <Sheet open={deprecateOpen} onOpenChange={setDeprecateOpen}>
        <SheetContent side="right" className="sm:max-w-md">
          <SheetHeader>
            <SheetTitle>Deprecate code</SheetTitle>
            <SheetDescription>
              Deprecated codes stay in the codebook for audit but should not receive new assignments.
              Optionally point researchers to a replacement code.
            </SheetDescription>
          </SheetHeader>
          <div className="space-y-3 px-4">
            <label className="block space-y-1 text-sm">
              <span className="text-muted-foreground">Replacement (optional)</span>
              <select
                className="w-full rounded border border-border/50 bg-background px-2 py-2 text-sm"
                value={deprecateReplaceId}
                onChange={e => setDeprecateReplaceId(e.target.value)}
              >
                <option value="">None</option>
                {(selected?.codes ?? [])
                  .filter(c => c.id && c.id !== deprecateCodeId && !c.deprecatedAt)
                  .map(c => (
                    <option key={c.id} value={c.id!}>
                      {c.label || c.id}
                    </option>
                  ))}
              </select>
            </label>
          </div>
          <SheetFooter>
            <Button type="button" variant="outline" onClick={() => setDeprecateOpen(false)}>
              Cancel
            </Button>
            <Button type="button" disabled={busy} onClick={() => void runDeprecate()}>
              Deprecate
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </div>
  );
}
