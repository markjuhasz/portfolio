"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";

export type ChunkAssignmentRow = {
  codeId: string;
  label: string;
  confidence: number | null;
  source: string;
};

export type ProjectCodeOption = {
  id: string;
  label: string;
};

function sourceLabel(source: string): string {
  if (source === "manual") return "Manual";
  if (source === "model") return "Model";
  if (source === "ai-suggestion") return "Suggestion";
  if (source === "fallback-general") return "Fallback";
  return source;
}

export function ChunkCodeAssignmentsPanel({
  projectId,
  chunkId,
  spaceId,
  initialAssignments,
  projectCodes,
  codebookOptions
}: {
  projectId: string;
  chunkId: string;
  spaceId: string;
  initialAssignments: ChunkAssignmentRow[];
  projectCodes: ProjectCodeOption[];
  codebookOptions: Array<{ id: string; name: string }>;
}) {
  const router = useRouter();
  const [rows, setRows] = useState<ChunkAssignmentRow[]>(initialAssignments);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const [addCodeId, setAddCodeId] = useState("");
  const [addConf, setAddConf] = useState("0.8");

  const [quickCodebookId, setQuickCodebookId] = useState("");
  const [quickLabel, setQuickLabel] = useState("");
  const [quickDef, setQuickDef] = useState("");
  const [quickBusy, setQuickBusy] = useState(false);

  const codebookHref = `/spaces/${spaceId}/projects/${projectId}/processing/codebook`;

  useEffect(() => {
    if (codebookOptions.length > 0 && !quickCodebookId) {
      setQuickCodebookId(codebookOptions[0]!.id);
    }
  }, [codebookOptions, quickCodebookId]);

  const assignmentsSig = JSON.stringify(
    initialAssignments.map((a) => [a.codeId, a.confidence, a.source, a.label])
  );

  useEffect(() => {
    setRows(initialAssignments);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- initialAssignments is a new array ref each RSC render
  }, [assignmentsSig]);

  const assignedSet = useMemo(() => new Set(rows.map((r) => r.codeId)), [rows]);
  const addOptions = useMemo(
    () => projectCodes.filter((c) => !assignedSet.has(c.id)),
    [projectCodes, assignedSet]
  );

  const base = `/api/v1/projects/${projectId}/chunks/${chunkId}/assignments`;

  async function saveRow(codeId: string, confidenceStr: string) {
    setError(null);
    setBusyId(codeId);
    const t = confidenceStr.trim();
    const confidence =
      t === "" ? null : Math.max(0, Math.min(1, parseFloat(t)));
    if (t !== "" && !Number.isFinite(confidence)) {
      setError("Confidence must be a number between 0 and 1, or empty.");
      setBusyId(null);
      return;
    }
    try {
      const res = await fetch(base, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ codeId, confidence })
      });
      const j = (await res.json().catch(() => null)) as
        | { error?: string; assignment?: ChunkAssignmentRow }
        | null;
      if (!res.ok) {
        setError(j?.error ?? "Save failed");
        return;
      }
      if (j?.assignment) {
        setRows((prev) => {
          const rest = prev.filter((r) => r.codeId !== codeId);
          return [...rest, j.assignment!].sort((a, b) =>
            a.label.localeCompare(b.label, undefined, { sensitivity: "base" })
          );
        });
      }
      router.refresh();
    } catch {
      setError("Save failed");
    } finally {
      setBusyId(null);
    }
  }

  async function removeRow(codeId: string) {
    if (!window.confirm("Remove this code from the chunk?")) return;
    setError(null);
    setBusyId(codeId);
    try {
      const res = await fetch(`${base}?codeId=${encodeURIComponent(codeId)}`, {
        method: "DELETE"
      });
      const j = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        setError(j?.error ?? "Remove failed");
        return;
      }
      setRows((prev) => prev.filter((r) => r.codeId !== codeId));
      router.refresh();
    } catch {
      setError("Remove failed");
    } finally {
      setBusyId(null);
    }
  }

  function fillLabelFromSelection() {
    const t = typeof window !== "undefined" ? window.getSelection()?.toString().trim() : "";
    if (t) setQuickLabel(t.slice(0, 240));
    else setError("Select text in the page first, then click “Use selection”.");
  }

  async function createQuickCodeAndAssign() {
    const label = quickLabel.trim();
    if (!quickCodebookId || !label) {
      setError("Choose a codebook and enter a code label (or use text selection).");
      return;
    }
    setQuickBusy(true);
    setError(null);
    const t = addConf.trim();
    const confidence =
      t === "" ? null : Math.max(0, Math.min(1, parseFloat(t)));
    if (t !== "" && !Number.isFinite(confidence)) {
      setError("Confidence must be between 0 and 1, or empty.");
      setQuickBusy(false);
      return;
    }
    try {
      const cr = await fetch(`/api/v1/projects/${projectId}/codes/quick-create`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          codebookId: quickCodebookId,
          label,
          description: quickDef.trim() || null
        })
      });
      const cj = (await cr.json().catch(() => null)) as
        | { error?: string; code?: { id: string; label: string } }
        | null;
      if (!cr.ok) {
        setError(cj?.error ?? "Could not create code");
        return;
      }
      const newId = cj?.code?.id;
      if (!newId) {
        setError("Create response missing code id");
        return;
      }
      const ar = await fetch(base, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ codeId: newId, confidence })
      });
      const aj = (await ar.json().catch(() => null)) as
        | { error?: string; assignment?: ChunkAssignmentRow }
        | null;
      if (!ar.ok) {
        setError(aj?.error ?? "Code created but assignment failed");
        return;
      }
      if (aj?.assignment) {
        setRows(prev =>
          [...prev.filter(r => r.codeId !== aj.assignment!.codeId), aj.assignment!].sort((a, b) =>
            a.label.localeCompare(b.label, undefined, { sensitivity: "base" })
          )
        );
      }
      setQuickLabel("");
      setQuickDef("");
      router.refresh();
    } catch {
      setError("Quick code failed");
    } finally {
      setQuickBusy(false);
    }
  }

  async function addAssignment() {
    if (!addCodeId) {
      setError("Choose a code to add.");
      return;
    }
    setAdding(true);
    setError(null);
    const t = addConf.trim();
    const confidence =
      t === "" ? null : Math.max(0, Math.min(1, parseFloat(t)));
    if (t !== "" && !Number.isFinite(confidence)) {
      setError("Confidence must be between 0 and 1, or empty.");
      setAdding(false);
      return;
    }
    try {
      const res = await fetch(base, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ codeId: addCodeId, confidence })
      });
      const j = (await res.json().catch(() => null)) as
        | { error?: string; assignment?: ChunkAssignmentRow }
        | null;
      if (!res.ok) {
        setError(j?.error ?? "Add failed");
        return;
      }
      if (j?.assignment) {
        setRows((prev) =>
          [...prev.filter((r) => r.codeId !== j.assignment!.codeId), j.assignment!].sort(
            (a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: "base" })
          )
        );
        setAddCodeId("");
        setAddConf("0.8");
      }
      router.refresh();
    } catch {
      setError("Add failed");
    } finally {
      setAdding(false);
    }
  }

  return (
    <section className="rounded-md border border-border/40 bg-background/40 p-3">
      <h2 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        Code assignments
      </h2>
      <p className="mt-1 text-[11px] text-muted-foreground">
        Add or edit qualitative codes for this chunk. Confidence is optional (0–1). Changes are
        saved to the project code assignments. Deprecated codes are hidden from the picker; manage
        them in{" "}
        <Link href={codebookHref} className="text-sky-400 hover:underline">
          Processing / Codebook
        </Link>
        .
      </p>

      {error && <p className="mt-2 text-[11px] text-red-400">{error}</p>}

      {rows.length === 0 && (
        <p className="mt-2 text-[11px] text-muted-foreground">No codes yet. Add one below.</p>
      )}

      <ul className="mt-3 space-y-3">
        {rows.map((row) => (
          <AssignmentRowEditor
            key={`${row.codeId}:${row.confidence ?? "null"}:${row.source}`}
            row={row}
            disabled={busyId === row.codeId}
            onSave={(confStr) => saveRow(row.codeId, confStr)}
            onRemove={() => removeRow(row.codeId)}
          />
        ))}
      </ul>

      {codebookOptions.length > 0 && (
        <div className="mt-4 border-t border-border/40 pt-3">
          <div className="text-[11px] font-medium text-muted-foreground">Quick code (in-vivo)</div>
          <p className="mt-1 text-[10px] text-muted-foreground">
            Create a new code in a codebook and assign it to this chunk. Select text in the chunk
            body below, then use “Use selection” to prefill the label.
          </p>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-[10px] text-muted-foreground">
              Codebook
              <select
                className="rounded border border-border/50 bg-background px-2 py-1.5 text-[11px] text-foreground"
                value={quickCodebookId}
                onChange={e => setQuickCodebookId(e.target.value)}
                disabled={quickBusy}
              >
                {codebookOptions.map(cb => (
                  <option key={cb.id} value={cb.id}>
                    {cb.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex flex-col gap-1">
              <span className="text-[10px] text-muted-foreground">Label</span>
              <div className="flex flex-wrap gap-1">
                <input
                  className="min-w-0 flex-1 rounded border border-border/50 bg-background px-2 py-1.5 text-[11px] text-foreground"
                  placeholder="New code label"
                  value={quickLabel}
                  onChange={e => setQuickLabel(e.target.value)}
                  disabled={quickBusy}
                />
                <button
                  type="button"
                  disabled={quickBusy}
                  onClick={fillLabelFromSelection}
                  className="shrink-0 rounded border border-border/55 px-2 py-1.5 text-[10px] text-foreground hover:bg-muted disabled:opacity-50"
                >
                  Use selection
                </button>
              </div>
            </div>
            <label className="sm:col-span-2 flex flex-col gap-1 text-[10px] text-muted-foreground">
              Definition (optional)
              <input
                className="rounded border border-border/50 bg-background px-2 py-1.5 text-[11px] text-foreground"
                value={quickDef}
                onChange={e => setQuickDef(e.target.value)}
                disabled={quickBusy}
                placeholder="Short definition for the codebook"
              />
            </label>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={quickBusy || !quickLabel.trim()}
              onClick={() => void createQuickCodeAndAssign()}
              className="rounded bg-emerald-800/80 px-3 py-1.5 text-[11px] font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {quickBusy ? "Creating…" : "Create code & assign"}
            </button>
          </div>
        </div>
      )}

      <div className="mt-4 border-t border-border/40 pt-3">
        <div className="text-[11px] font-medium text-muted-foreground">Add existing code</div>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <div className="min-w-[180px] flex-1">
            <label className="sr-only">Code</label>
            <select
              className="w-full rounded border border-border/50 bg-background px-2 py-1.5 text-[11px] text-foreground"
              value={addCodeId}
              onChange={(e) => setAddCodeId(e.target.value)}
              disabled={adding || addOptions.length === 0}
            >
              <option value="">
                {addOptions.length === 0 ? "(all codes assigned)" : "Select code…"}
              </option>
              {addOptions.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
          <div className="w-[100px]">
            <label className="mb-0.5 block text-[10px] text-muted-foreground">Confidence</label>
            <input
              type="text"
              inputMode="decimal"
              placeholder="0–1"
              className="w-full rounded border border-border/50 bg-background px-2 py-1.5 text-[11px] text-foreground"
              value={addConf}
              onChange={(e) => setAddConf(e.target.value)}
              disabled={adding}
            />
          </div>
          <button
            type="button"
            onClick={addAssignment}
            disabled={adding || !addCodeId || addOptions.length === 0}
            className="rounded bg-sky-700 px-3 py-1.5 text-[11px] font-medium text-white hover:bg-sky-600 disabled:opacity-50"
          >
            {adding ? "Adding…" : "Add"}
          </button>
        </div>
        {projectCodes.length === 0 && (
          <p className="mt-2 text-[11px] text-amber-200/80">
            No project codes yet. Create codes under Processing / Codebook or run LLMCode with a
            codebook.
          </p>
        )}
      </div>
    </section>
  );
}

function AssignmentRowEditor({
  row,
  disabled,
  onSave,
  onRemove
}: {
  row: ChunkAssignmentRow;
  disabled: boolean;
  onSave: (confidenceStr: string) => void;
  onRemove: () => void;
}) {
  const initial =
    row.confidence == null ? "" : String(Math.round(row.confidence * 1000) / 1000);
  const [conf, setConf] = useState(initial);

  return (
    <li className="rounded border border-border/30 bg-card/30 px-2 py-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="font-medium text-foreground">{row.label}</span>
          <span
            className="ml-2 rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground"
            title="How this assignment was created"
          >
            {sourceLabel(row.source)}
          </span>
        </div>
        <button
          type="button"
          onClick={onRemove}
          disabled={disabled}
          className="text-[11px] text-rose-400/90 hover:underline disabled:opacity-50"
        >
          Remove
        </button>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <label className="text-[10px] text-muted-foreground">Confidence (0–1, empty = none)</label>
        <input
          type="text"
          inputMode="decimal"
          className="w-24 rounded border border-border/50 bg-background px-2 py-1 text-[11px] text-foreground"
          value={conf}
          onChange={(e) => setConf(e.target.value)}
          disabled={disabled}
        />
        <button
          type="button"
          disabled={disabled}
          onClick={() => onSave(conf)}
          className="rounded border border-border/55 px-2 py-1 text-[11px] text-foreground hover:bg-muted disabled:opacity-50"
        >
          {disabled ? "…" : "Save"}
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={() => setConf("")}
          className="text-[11px] text-muted-foreground hover:text-foreground/90 disabled:opacity-50"
        >
          Clear confidence
        </button>
      </div>
    </li>
  );
}
