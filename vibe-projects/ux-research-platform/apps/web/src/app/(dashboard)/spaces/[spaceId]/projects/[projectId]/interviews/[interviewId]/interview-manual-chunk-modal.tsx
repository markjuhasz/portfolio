"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties
} from "react";
import { useRouter } from "next/navigation";
import { createPortal } from "react-dom";

export type CodebookOption = { id: string; name: string };
export type CodeOption = { id: string; label: string; codebookId: string | null };

type Draft = {
  text: string;
  startCharIndex: number;
  endCharIndex: number;
  transcriptSegmentId?: string;
};

type AssignmentRow = {
  /** When user picks a suggestion, set until input diverges from that code's label */
  pickedCodeId: string | null;
  inputValue: string;
  confidenceStr: string;
};

type Props = {
  open: boolean;
  onClose: () => void;
  projectId: string;
  interviewId?: string;
  /** Manual chunk creation for a feedback session (no interview row). */
  feedbackItemId?: string;
  draft: Draft | null;
  codebooks: CodebookOption[];
  codes: CodeOption[];
  defaultCodebookId: string | null;
};

function parseConfidenceForApi(raw: string): number | null {
  const t = raw.trim();
  if (t === "") return null;
  const n = parseFloat(t);
  if (!Number.isFinite(n)) return null;
  return Math.max(0, Math.min(1, n));
}

function normalizeLabel(s: string) {
  return s.trim().toLowerCase();
}

function computeCodeSuggestDropdownStyle(anchorEl: HTMLElement | null): CSSProperties {
  if (!anchorEl) return { visibility: "hidden", pointerEvents: "none" };
  const rect = anchorEl.getBoundingClientRect();
  const gap = 6;
  const pad = 10;
  const maxListPx = 360;
  const vv = typeof window !== "undefined" ? window.visualViewport : null;
  const vh = vv?.height ?? window.innerHeight;
  const topInset = vv?.offsetTop ?? 0;
  const leftInset = vv?.offsetLeft ?? 0;
  const bottomEdge = topInset + vh;
  const rightEdge = leftInset + (vv?.width ?? window.innerWidth);
  const spaceBelow = bottomEdge - rect.bottom - gap - pad;
  const spaceAbove = rect.top - topInset - gap - pad;
  const openDown = spaceBelow >= spaceAbove || spaceBelow >= 160;
  const maxH = Math.min(maxListPx, Math.max(96, openDown ? spaceBelow : spaceAbove));
  const top = openDown
    ? rect.bottom + gap
    : Math.max(topInset + pad, rect.top - gap - maxH);
  const width = Math.min(rect.width, rightEdge - leftInset - 2 * pad);
  const left = Math.max(
    leftInset + pad,
    Math.min(rect.left, rightEdge - width - pad)
  );
  return {
    position: "fixed",
    left,
    width,
    top,
    maxHeight: maxH,
    zIndex: 100
  };
}

export function InterviewManualChunkModal({
  open,
  onClose,
  projectId,
  interviewId,
  feedbackItemId,
  draft,
  codebooks,
  codes,
  defaultCodebookId
}: Props) {
  const router = useRouter();
  const [rows, setRows] = useState<AssignmentRow[]>([
    { pickedCodeId: null, inputValue: "", confidenceStr: "0.85" }
  ]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Codebook used for quick-create when a typed label does not match an existing code */
  const [newCodesCodebookId, setNewCodesCodebookId] = useState(defaultCodebookId ?? "");
  const [suggestRow, setSuggestRow] = useState<number | null>(null);
  const [suggestDropdownStyle, setSuggestDropdownStyle] = useState<CSSProperties>({});
  const suggestAnchorRef = useRef<HTMLDivElement | null>(null);
  const blurCloseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!open) return;
    setRows([{ pickedCodeId: null, inputValue: "", confidenceStr: "0.85" }]);
    setBusy(false);
    setError(null);
    setNewCodesCodebookId(defaultCodebookId ?? codebooks[0]?.id ?? "");
    setSuggestRow(null);
  }, [open, defaultCodebookId, codebooks]);

  useEffect(() => {
    return () => {
      if (blurCloseTimer.current) clearTimeout(blurCloseTimer.current);
    };
  }, []);

  const repositionSuggestDropdown = useCallback(() => {
    setSuggestDropdownStyle(computeCodeSuggestDropdownStyle(suggestAnchorRef.current));
  }, []);

  useLayoutEffect(() => {
    if (suggestRow === null || !open) return;
    repositionSuggestDropdown();
  }, [suggestRow, rows, draft?.text, open, repositionSuggestDropdown]);

  useEffect(() => {
    if (suggestRow === null) return;
    const ro = () => repositionSuggestDropdown();
    window.addEventListener("scroll", ro, true);
    window.addEventListener("resize", ro);
    const vv = window.visualViewport;
    vv?.addEventListener("resize", ro);
    vv?.addEventListener("scroll", ro);
    return () => {
      window.removeEventListener("scroll", ro, true);
      window.removeEventListener("resize", ro);
      vv?.removeEventListener("resize", ro);
      vv?.removeEventListener("scroll", ro);
    };
  }, [suggestRow, repositionSuggestDropdown]);

  const sortedCodes = useMemo(() => {
    const book = newCodesCodebookId.trim();
    const pool =
      book.length > 0 ? codes.filter(c => c.codebookId === book) : [...codes];
    return [...pool].sort((a, b) =>
      a.label.localeCompare(b.label, undefined, { sensitivity: "base" })
    );
  }, [codes, newCodesCodebookId]);

  const updateRow = (index: number, patch: Partial<AssignmentRow>) => {
    setRows(prev => {
      const next = [...prev];
      next[index] = { ...next[index]!, ...patch };
      return next;
    });
  };

  const onCodeInputChange = (index: number, value: string) => {
    setRows(prev => {
      const next = [...prev];
      const cur = next[index]!;
      const picked = cur.pickedCodeId ? codes.find(c => c.id === cur.pickedCodeId) : null;
      const stillMatches = picked != null && picked.label === value.trim();
      next[index] = {
        ...cur,
        inputValue: value,
        pickedCodeId: stillMatches ? cur.pickedCodeId : null
      };
      return next;
    });
  };

  const pickSuggestion = (index: number, codeId: string) => {
    const c = codes.find(x => x.id === codeId);
    updateRow(index, {
      pickedCodeId: codeId,
      inputValue: c?.label ?? ""
    });
    setSuggestRow(null);
  };

  const addRow = () => {
    setRows(prev => [...prev, { pickedCodeId: null, inputValue: "", confidenceStr: "" }]);
  };

  const removeRow = (index: number) => {
    setRows(prev => (prev.length <= 1 ? prev : prev.filter((_, i) => i !== index)));
  };

  const suggestionsForRow = useCallback(
    (index: number) => {
      const row = rows[index];
      if (!row) return [];
      const otherPicked = new Set(
        rows.flatMap((r, j) =>
          j !== index && r.pickedCodeId ? [r.pickedCodeId] : []
        )
      );
      const q = row.inputValue.trim().toLowerCase();
      const pool = sortedCodes.filter(c => !otherPicked.has(c.id));
      if (!q) return pool.slice(0, 10);
      return pool.filter(c => c.label.toLowerCase().includes(q)).slice(0, 12);
    },
    [rows, sortedCodes]
  );

  const submit = useCallback(async () => {
    if (!draft?.text.trim()) {
      setError("Missing selection text.");
      return;
    }
    const bookForNew = newCodesCodebookId.trim();
    if (!bookForNew) {
      setError("Choose which codebook new labels should be added to.");
      return;
    }

    const createdThisSubmit = new Map<string, string>();
    const createdIdsThisSubmit = new Set<string>();

    async function resolveRowToCodeId(row: AssignmentRow): Promise<string> {
      const q = row.inputValue.trim();
      if (!q) throw new Error("Each code row needs a label or an existing code name.");
      if (row.pickedCodeId) {
        const picked = codes.find(c => c.id === row.pickedCodeId);
        if (picked && picked.label === q) return picked.id;
      }
      const key = normalizeLabel(q);
      const cached = createdThisSubmit.get(key);
      if (cached) return cached;

      const inBook = codes.find(
        c => normalizeLabel(c.label) === key && c.codebookId === bookForNew
      );
      if (inBook) return inBook.id;

      const res = await fetch(`/api/v1/projects/${encodeURIComponent(projectId)}/codes/quick-create`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ codebookId: bookForNew, label: q })
      });
      const json = (await res.json().catch(() => null)) as { code?: { id: string }; error?: string } | null;
      if (!res.ok) {
        throw new Error(json?.error ?? `Could not create code “${q}” (${res.status})`);
      }
      const id = json?.code?.id;
      if (!id) throw new Error("No code id returned");
      createdThisSubmit.set(key, id);
      createdIdsThisSubmit.add(id);
      return id;
    }

    const resolved: { codeId: string; confidenceStr: string }[] = [];
    try {
      for (const row of rows) {
        if (!row.inputValue.trim()) continue;
        const conf = parseConfidenceForApi(row.confidenceStr);
        if (row.confidenceStr.trim() !== "" && conf === null) {
          setError("Confidence must be empty or a number between 0 and 1.");
          return;
        }
        const codeId = await resolveRowToCodeId(row);
        resolved.push({ codeId, confidenceStr: row.confidenceStr });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not resolve codes");
      return;
    }

    const unique = [...new Map(resolved.map(r => [r.codeId, r])).values()];
    if (unique.length === 0) {
      setError("Add at least one code (type a name or pick from suggestions).");
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const createUrl =
        feedbackItemId != null
          ? `/api/v1/projects/${encodeURIComponent(projectId)}/feedback/${encodeURIComponent(feedbackItemId)}/analysis-chunks`
          : `/api/v1/interviews/${encodeURIComponent(interviewId!)}/analysis-chunks`;
      const createRes = await fetch(createUrl, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          text: draft.text,
          startCharIndex: draft.startCharIndex,
          endCharIndex: draft.endCharIndex,
          transcriptSegmentId: draft.transcriptSegmentId
        })
      });
      const createJson = (await createRes.json().catch(() => null)) as
        | { chunk?: { id: string }; error?: string }
        | null;
      if (!createRes.ok) {
        throw new Error(createJson?.error ?? `Could not create chunk (${createRes.status})`);
      }
      const chunkId = createJson?.chunk?.id;
      if (!chunkId) throw new Error("No chunk id returned");

      const assignBase = `/api/v1/projects/${encodeURIComponent(projectId)}/chunks/${encodeURIComponent(chunkId)}/assignments`;
      for (const r of unique) {
        const confidence = parseConfidenceForApi(r.confidenceStr);
        const assignRes = await fetch(assignBase, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            codeId: r.codeId,
            confidence
          })
        });
        const assignJson = (await assignRes.json().catch(() => null)) as { error?: string } | null;
        if (!assignRes.ok) {
          throw new Error(assignJson?.error ?? `Could not assign code (${assignRes.status})`);
        }
      }

      const allInChosenBook = unique.every(r => {
        if (createdIdsThisSubmit.has(r.codeId)) return true;
        const c = codes.find(x => x.id === r.codeId);
        return c?.codebookId === bookForNew;
      });
      if (allInChosenBook) {
        const promoteUrl = `/api/v1/projects/${encodeURIComponent(projectId)}/codebooks/${encodeURIComponent(bookForNew)}/sample-chunks/from-analysis-chunk`;
        void fetch(promoteUrl, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ analysisChunkId: chunkId })
        })
          .then(async res => {
            const promoteJson = (await res.json().catch(() => null)) as {
              skipped?: boolean;
              error?: string;
            } | null;
            if (!res.ok && res.status !== 409) {
              console.warn(
                "[manual chunk] codebook sample promote skipped:",
                promoteJson?.error ?? res.status
              );
              return;
            }
            router.refresh();
          })
          .catch(err => {
            console.warn("[manual chunk] codebook sample promote failed:", err);
          });
      }

      onClose();
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }, [
    draft,
    rows,
    interviewId,
    feedbackItemId,
    projectId,
    onClose,
    router,
    codes,
    newCodesCodebookId
  ]);

  const scheduleBlurClose = () => {
    if (blurCloseTimer.current) clearTimeout(blurCloseTimer.current);
    blurCloseTimer.current = setTimeout(() => setSuggestRow(null), 180);
  };

  const cancelBlurClose = () => {
    if (blurCloseTimer.current) clearTimeout(blurCloseTimer.current);
    blurCloseTimer.current = null;
  };

  if (!open || !draft) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto overflow-x-hidden py-4 sm:py-8">
      <button
        type="button"
        aria-label="Close"
        className="fixed inset-0 bg-black/50"
        onClick={() => !busy && onClose()}
      />
      <div className="relative z-10 my-auto flex min-h-[min(58vh,720px)] w-full max-w-[min(72rem,calc(100vw-1.5rem))] max-h-[min(96vh,1400px)] flex-col overflow-visible rounded-lg border border-border/60 bg-card shadow-lg sm:min-h-[min(62vh,820px)]">
        <div className="shrink-0 border-b border-border/40 px-6 py-4">
          <h2 className="text-base font-semibold tracking-tight text-foreground">Add coded chunk</h2>
          {codebooks.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
              <span className="text-muted-foreground">Codebook</span>
              <select
                value={newCodesCodebookId}
                onChange={e => setNewCodesCodebookId(e.target.value)}
                className="min-w-[10rem] flex-1 rounded border border-border/50 bg-background px-2 py-1.5 text-sm text-foreground sm:max-w-xs"
                disabled={busy}
                aria-label="Codebook for new code labels"
              >
                {codebooks.map(b => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div className="max-h-[min(52vh,28rem)] min-h-[7rem] shrink-0 overflow-y-auto border-b border-border/30 bg-muted/15 px-6 py-3 text-sm leading-relaxed text-muted-foreground">
          {draft.text}
        </div>

        {codebooks.length === 0 ? (
          <div className="px-6 py-6">
            <p className="text-sm text-amber-600 dark:text-amber-400">
              Add a codebook under Processing → Coding first.
            </p>
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-6 py-5">
            <div className="flex items-baseline justify-between gap-3">
              <h3 className="text-base font-semibold text-foreground">Codes</h3>
              <button
                type="button"
                className="text-sm text-sky-400 hover:underline"
                onClick={addRow}
                disabled={busy}
              >
                + Add code
              </button>
            </div>

            <div className="space-y-2">
              {rows.map((row, i) => {
                const sug = suggestionsForRow(i);
                const showSuggest = suggestRow === i && sug.length > 0;
                return (
                  <div
                    key={`row-${i}`}
                    className="flex items-center gap-2 rounded-md border border-border/40 bg-muted/15 py-2 pl-2 pr-2"
                  >
                    <div
                      ref={suggestRow === i ? suggestAnchorRef : undefined}
                      className="relative min-w-0 flex-1"
                    >
                      <input
                        type="text"
                        autoComplete="off"
                        role="combobox"
                        aria-autocomplete="list"
                        aria-expanded={showSuggest}
                        aria-controls={
                          showSuggest ? `code-suggest-${i}` : undefined
                        }
                        value={row.inputValue}
                        onChange={e => onCodeInputChange(i, e.target.value)}
                        onFocus={() => {
                          cancelBlurClose();
                          setSuggestRow(i);
                        }}
                        onBlur={scheduleBlurClose}
                        placeholder="Code name…"
                        className="h-9 w-full rounded border border-border/50 bg-background px-3 text-sm text-foreground"
                        disabled={busy}
                      />
                    </div>
                    <input
                      type="number"
                      min={0}
                      max={1}
                      step={0.05}
                      value={row.confidenceStr}
                      onChange={e => updateRow(i, { confidenceStr: e.target.value })}
                      title="Confidence (0–1, optional)"
                      aria-label="Confidence 0 to 1"
                      className="h-9 w-[4.25rem] shrink-0 rounded border border-border/50 bg-background px-2 text-center text-sm tabular-nums text-foreground"
                      placeholder="—"
                      disabled={busy}
                    />
                    <button
                      type="button"
                      className="h-9 shrink-0 rounded border border-border/50 px-2.5 text-xs text-muted-foreground hover:bg-muted disabled:opacity-40"
                      onClick={() => removeRow(i)}
                      disabled={busy || rows.length <= 1}
                      title={rows.length <= 1 ? "At least one code row" : "Remove"}
                    >
                      ×
                    </button>
                  </div>
                );
              })}
            </div>

            {suggestRow !== null &&
              typeof document !== "undefined" &&
              suggestionsForRow(suggestRow).length > 0 &&
              createPortal(
                <ul
                  id={`code-suggest-${suggestRow}`}
                  role="listbox"
                  style={suggestDropdownStyle}
                  className="overflow-y-auto overscroll-contain rounded-md border border-border/60 bg-card py-1 shadow-lg"
                  onMouseDown={e => e.preventDefault()}
                >
                  {suggestionsForRow(suggestRow).map(c => (
                    <li key={c.id} role="presentation">
                      <button
                        type="button"
                        role="option"
                        aria-selected={
                          rows[suggestRow]?.pickedCodeId === c.id
                        }
                        className="w-full px-3 py-2 text-left text-sm text-foreground hover:bg-muted/80"
                        onClick={() => {
                          cancelBlurClose();
                          pickSuggestion(suggestRow, c.id);
                        }}
                      >
                        {c.label}
                      </button>
                    </li>
                  ))}
                </ul>,
                document.body
              )}

            {error && <p className="text-sm text-red-500">{error}</p>}

            <div className="mt-auto flex justify-end gap-2 border-t border-border/30 pt-4">
              <button
                type="button"
                className="rounded border border-border/55 px-4 py-2 text-sm text-foreground hover:bg-muted"
                onClick={onClose}
                disabled={busy}
              >
                Cancel
              </button>
              <button
                type="button"
                className="rounded bg-muted px-4 py-2 text-sm font-medium text-foreground hover:bg-card disabled:opacity-50"
                onClick={() => void submit()}
                disabled={busy || codebooks.length === 0}
              >
                {busy ? "Saving…" : "Save chunk"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
