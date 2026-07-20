"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";

import { parseFeedbackCaptureContext } from "@web/lib/feedback-capture-context";

type LinkPolarity = "PROVES" | "DISPROVES" | "NEUTRAL";

export type MapFormData = {
  chunks: { id: string; label: string; interviewId: string | null; interviewTitle: string | null }[];
  highlights: { id: string; label: string; interviewId: string | null; interviewTitle: string | null }[];
  observations: { id: string; title: string }[];
  recommendations: { id: string; title: string }[];
};

async function fetchMapFormData(projectId: string): Promise<MapFormData> {
  const res = await fetch(
    `/api/v1/projects/${encodeURIComponent(projectId)}/project-map/form-data`
  );
  if (!res.ok) throw new Error("Could not load form data");
  return (await res.json()) as MapFormData;
}

async function postMapLink(
  projectId: string,
  body: {
    fromEntityType: string;
    fromEntityId: string;
    toEntityType: string;
    toEntityId: string;
    polarity?: LinkPolarity;
  }
) {
  const res = await fetch(
    `/api/v1/projects/${encodeURIComponent(projectId)}/project-map/links`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ polarity: "PROVES", ...body })
    }
  );
  const j = (await res.json().catch(() => null)) as { error?: string } | null;
  if (!res.ok) throw new Error(j?.error ?? `Link failed (${res.status})`);
}

type ModalFrameProps = {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  busy?: boolean;
  /** Wider modals for multi-section forms (e.g. feedback intake). */
  maxWidthClass?: string;
};

function ModalFrame({ title, onClose, children, busy, maxWidthClass = "max-w-2xl" }: ModalFrameProps) {
  const [portalEl] = useState<HTMLElement | null>(() =>
    typeof document !== "undefined" ? document.body : null
  );

  const shell = (
    <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 sm:p-6">
      <button
        type="button"
        aria-label="Close"
        className="absolute inset-0 bg-black/50"
        onClick={() => !busy && onClose()}
      />
      <div
        className={`relative z-10 max-h-[min(92vh,900px)] w-full ${maxWidthClass} overflow-y-auto rounded-lg border border-border/60 bg-card p-5 shadow-lg`}
      >
        <h2 className="text-sm font-semibold text-foreground">{title}</h2>
        {children}
      </div>
    </div>
  );

  if (!portalEl || typeof document === "undefined") return null;
  return createPortal(shell, portalEl);
}

// —— Add observation —— //

type EvidenceRow = { kind: "chunk" | "highlight"; id: string; polarity: LinkPolarity };

export function AddObservationModal({
  projectId,
  open,
  onClose,
  onSuccess
}: {
  projectId: string;
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const [form, setForm] = useState<MapFormData | null>(null);
  const [name, setName] = useState("");
  const [summary, setSummary] = useState("");
  const [confidence, setConfidence] = useState("");
  const [recIds, setRecIds] = useState<Set<string>>(() => new Set());
  const [rows, setRows] = useState<EvidenceRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setName("");
    setSummary("");
    setConfidence("");
    setRecIds(new Set());
    setRows([]);
    void fetchMapFormData(projectId)
      .then(setForm)
      .catch(e => setError(e instanceof Error ? e.message : "Load failed"));
  }, [open, projectId]);

  const addRow = useCallback(() => {
    setRows(r => [...r, { kind: "chunk", id: "", polarity: "PROVES" }]);
  }, []);

  const submit = useCallback(async () => {
    if (!name.trim()) {
      setError("Name is required.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const conf =
        confidence.trim() === "" ? null : Math.min(1, Math.max(0, parseFloat(confidence)));
      if (conf != null && !Number.isFinite(conf)) {
        setError("Confidence must be a number 0–1.");
        setBusy(false);
        return;
      }
      const oRes = await fetch(`/api/v1/projects/${encodeURIComponent(projectId)}/observations`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          summary: summary.trim() || undefined,
          confidence: conf != null && Number.isFinite(conf) ? conf : undefined
        })
      });
      const oJ = (await oRes.json().catch(() => null)) as
        | { observation?: { id: string }; error?: string }
        | null;
      if (!oRes.ok) throw new Error(oJ?.error ?? "Could not create observation");
      const obsId = oJ?.observation?.id;
      if (!obsId) throw new Error("No observation id");

      for (const row of rows) {
        if (!row.id) continue;
        const fromType = row.kind === "chunk" ? "analysis-chunk" : "highlight";
        await postMapLink(projectId, {
          fromEntityType: fromType,
          fromEntityId: row.id,
          toEntityType: "observation",
          toEntityId: obsId,
          polarity: row.polarity
        });
      }
      for (const rid of recIds) {
        await postMapLink(projectId, {
          fromEntityType: "observation",
          fromEntityId: obsId,
          toEntityType: "recommendation",
          toEntityId: rid,
          polarity: "PROVES"
        });
      }
      onClose();
      onSuccess();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  }, [name, summary, confidence, rows, recIds, projectId, onClose, onSuccess]);

  const chunkOptions = form?.chunks ?? [];
  const hlOptions = form?.highlights ?? [];
  const recs = form?.recommendations ?? [];

  if (!open) return null;

  return (
    <ModalFrame title="Add observation" onClose={onClose} busy={busy}>
      {error && <p className="mt-2 text-xs text-red-500">{error}</p>}
      {!form && !error && <p className="mt-2 text-xs text-muted-foreground">Loading…</p>}
      {form && (
        <div className="mt-3 space-y-3 text-xs">
          <label className="block space-y-1">
            <span className="text-muted-foreground">Name</span>
            <input
              value={name}
              onChange={e => setName(e.target.value)}
              className="w-full rounded border border-border/50 bg-background px-2 py-1.5"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-muted-foreground">Summary (optional)</span>
            <textarea
              value={summary}
              onChange={e => setSummary(e.target.value)}
              rows={2}
              className="w-full rounded border border-border/50 bg-background px-2 py-1.5"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-muted-foreground">Confidence 0–1 (optional)</span>
            <input
              value={confidence}
              onChange={e => setConfidence(e.target.value)}
              className="w-full max-w-[10rem] rounded border border-border/50 bg-background px-2 py-1.5"
            />
          </label>

          <div className="space-y-2 border-t border-border/40 pt-2">
            <div className="font-medium text-foreground/90">Link evidence (optional)</div>
            {rows.map((row, i) => {
              const opts = row.kind === "chunk" ? chunkOptions : hlOptions;
              return (
                <div key={i} className="flex flex-wrap items-end gap-2">
                  <select
                    value={row.kind}
                    onChange={e => {
                      const k = e.target.value as "chunk" | "highlight";
                      setRows(r => r.map((x, j) => (j === i ? { ...x, kind: k, id: "" } : x)));
                    }}
                    className="rounded border border-border/50 bg-background px-2 py-1.5"
                  >
                    <option value="chunk">Chunk</option>
                    <option value="highlight">Highlight</option>
                  </select>
                  <select
                    value={row.id}
                    onChange={e => {
                      const v = e.target.value;
                      setRows(r => r.map((x, j) => (j === i ? { ...x, id: v } : x)));
                    }}
                    className="min-w-[8rem] flex-1 rounded border border-border/50 bg-background px-2 py-1.5"
                  >
                    <option value="">Select…</option>
                    {opts.map(o => (
                      <option key={o.id} value={o.id}>
                        {o.label.slice(0, 80)}
                      </option>
                    ))}
                  </select>
                  <select
                    value={row.polarity}
                    onChange={e => {
                      const p = e.target.value as LinkPolarity;
                      setRows(r => r.map((x, j) => (j === i ? { ...x, polarity: p } : x)));
                    }}
                    className="rounded border border-border/50 bg-background px-2 py-1.5"
                  >
                    <option value="PROVES">proves</option>
                    <option value="DISPROVES">disproves</option>
                    <option value="NEUTRAL">neutral</option>
                  </select>
                  <button
                    type="button"
                    className="text-red-400 hover:underline"
                    onClick={() => setRows(r => r.filter((_, j) => j !== i))}
                  >
                    Remove
                  </button>
                </div>
              );
            })}
            <button
              type="button"
              onClick={addRow}
              className="text-[11px] text-sky-400 hover:underline"
            >
              + Add evidence link
            </button>
          </div>

          <div className="space-y-2 border-t border-border/40 pt-2">
            <div className="font-medium text-foreground/90">Link to recommendations (optional)</div>
            <ul className="max-h-36 space-y-1 overflow-y-auto pr-1">
              {recs.map(r => (
                <li key={r.id}>
                  <label className="inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={recIds.has(r.id)}
                      onChange={e => {
                        setRecIds(prev => {
                          const n = new Set(prev);
                          if (e.target.checked) n.add(r.id);
                          else n.delete(r.id);
                          return n;
                        });
                      }}
                    />
                    <span className="line-clamp-1">{r.title}</span>
                  </label>
                </li>
              ))}
            </ul>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              className="rounded border border-border/55 px-3 py-1.5"
              onClick={onClose}
              disabled={busy}
            >
              Cancel
            </button>
            <button
              type="button"
              className="rounded bg-muted px-3 py-1.5 font-medium"
              onClick={() => void submit()}
              disabled={busy}
            >
              {busy ? "Saving…" : "Create"}
            </button>
          </div>
        </div>
      )}
    </ModalFrame>
  );
}

// —— Add evidence (interview quote / feedback) —— //

type EvidenceAddKind = "interview-quote" | "feedback";

export function AddEvidenceModal({
  projectId,
  spaceId,
  open,
  onClose,
  onSuccess
}: {
  projectId: string;
  /** When set, creating a feedback session navigates to its detail page after save. */
  spaceId?: string;
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const router = useRouter();
  const [form, setForm] = useState<MapFormData | null>(null);
  const [kind, setKind] = useState<EvidenceAddKind>("interview-quote");
  const [quoteText, setQuoteText] = useState("");
  const [saidBy, setSaidBy] = useState("");
  const [saidAtLocal, setSaidAtLocal] = useState("");
  const [observationIds, setObservationIds] = useState<Set<string>>(() => new Set());
  const [polarity, setPolarity] = useState<LinkPolarity>("PROVES");
  const [title, setTitle] = useState("");
  const [bodyText, setBodyText] = useState("");
  const [sessionAtLocal, setSessionAtLocal] = useState("");
  const [sourceTypes, setSourceTypes] = useState<{ id: string; label: string }[]>([]);
  const [feedbackSourceTypeId, setFeedbackSourceTypeId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setKind("interview-quote");
    setQuoteText("");
    setSaidBy("");
    setSaidAtLocal("");
    setObservationIds(new Set());
    setPolarity("PROVES");
    setTitle("");
    setBodyText("");
    setSessionAtLocal("");
    setFeedbackSourceTypeId("");
    void fetchMapFormData(projectId)
      .then(setForm)
      .catch(e => setError(e instanceof Error ? e.message : "Load failed"));
    void fetch(`/api/v1/projects/${encodeURIComponent(projectId)}/feedback-source-types`)
      .then(r => r.json())
      .then(
        (j: { types?: Array<{ id: string; label: string; archivedAt: string | null }> }) => {
          setSourceTypes((j.types ?? []).filter(t => !t.archivedAt));
        }
      )
      .catch(() => setSourceTypes([]));
  }, [open, projectId]);

  const submitInterviewQuote = useCallback(async () => {
    const quote = quoteText.trim();
    const who = saidBy.trim();
    if (!quote) {
      setError("Quote text is required.");
      return;
    }
    if (!who) {
      setError("Who said it is required (speaker or participant label).");
      return;
    }
    if (!saidAtLocal.trim()) {
      setError("When they said it is required.");
      return;
    }
    const saidAt = new Date(saidAtLocal);
    if (Number.isNaN(saidAt.getTime())) {
      setError("When they said it must be a valid date and time.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const cRes = await fetch(
        `/api/v1/projects/${encodeURIComponent(projectId)}/map-interview-quotes`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            quoteText: quote,
            saidBy: who,
            saidAt: saidAt.toISOString()
          })
        }
      );
      const cJ = (await cRes.json().catch(() => null)) as
        | { chunk?: { id: string }; error?: string }
        | null;
      if (!cRes.ok) throw new Error(cJ?.error ?? "Could not create interview quote");
      const newChunkId = cJ?.chunk?.id;
      if (!newChunkId) throw new Error("No chunk id returned");

      const obsList = [...observationIds];
      for (const obsId of obsList) {
        await postMapLink(projectId, {
          fromEntityType: "analysis-chunk",
          fromEntityId: newChunkId,
          toEntityType: "observation",
          toEntityId: obsId,
          polarity
        });
      }
      onClose();
      onSuccess();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  }, [
    quoteText,
    saidBy,
    saidAtLocal,
    observationIds,
    polarity,
    projectId,
    onClose,
    onSuccess
  ]);

  const submitFeedback = useCallback(async () => {
    if (!title.trim()) {
      setError("Session title is required.");
      return;
    }
    if (!bodyText.trim()) {
      setError("Notes or quotes are required for a feedback session.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const payload: Record<string, unknown> = {
        title: title.trim(),
        bodyText: bodyText.trim()
      };
      if (feedbackSourceTypeId) payload.feedbackSourceTypeId = feedbackSourceTypeId;
      if (sessionAtLocal.trim()) {
        const d = new Date(sessionAtLocal);
        if (!Number.isNaN(d.getTime())) payload.sessionAt = d.toISOString();
      }

      const res = await fetch(`/api/v1/projects/${encodeURIComponent(projectId)}/feedback`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload)
      });
      const j = (await res.json().catch(() => null)) as {
        error?: string;
        feedback?: { id: string };
      } | null;
      if (!res.ok) throw new Error(j?.error ?? "Failed to create feedback");
      const id = j?.feedback?.id;
      if (!id) throw new Error("Missing feedback id");
      onClose();
      onSuccess();
      if (spaceId) {
        router.push(
          `/spaces/${encodeURIComponent(spaceId)}/projects/${encodeURIComponent(projectId)}/evidence/feedback/${encodeURIComponent(id)}`
        );
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  }, [
    title,
    bodyText,
    feedbackSourceTypeId,
    sessionAtLocal,
    projectId,
    spaceId,
    router,
    onClose,
    onSuccess
  ]);

  const submit = useCallback(async () => {
    if (kind === "interview-quote") await submitInterviewQuote();
    else await submitFeedback();
  }, [kind, submitInterviewQuote, submitFeedback]);

  const toggleBtn = (active: boolean) =>
    `flex-1 rounded-md px-3 py-2 text-xs font-medium transition-colors ${
      active
        ? "bg-card text-foreground shadow-sm ring-1 ring-border/30"
        : "text-muted-foreground hover:text-foreground"
    }`;

  const fieldClass =
    "w-full rounded border border-border/50 bg-background px-2 py-1.5 text-foreground placeholder:text-muted-foreground/60";

  if (!open) return null;

  return (
    <ModalFrame title="Add evidence" onClose={onClose} busy={busy} maxWidthClass="max-w-3xl">
      {error && <p className="mt-2 text-xs text-red-500">{error}</p>}
      {!form && !error && <p className="mt-2 text-xs text-muted-foreground">Loading…</p>}
      {form && (
        <div className="mt-4 space-y-4 text-xs">
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            Add a new verbatim interview quote (saved as project evidence) or start a feedback session to
            capture qualitative input—then refine it on the session page.
          </p>

          <div className="flex rounded-lg bg-muted/25 p-0.5 ring-1 ring-border/25">
            <button
              type="button"
              className={toggleBtn(kind === "interview-quote")}
              onClick={() => {
                setKind("interview-quote");
                setError(null);
              }}
            >
              Interview quote
            </button>
            <button
              type="button"
              className={toggleBtn(kind === "feedback")}
              onClick={() => {
                setKind("feedback");
                setError(null);
              }}
            >
              Feedback session
            </button>
          </div>

          {kind === "interview-quote" ? (
            <div className="space-y-3 rounded-md bg-muted/15 p-3 ring-1 ring-border/20">
              <p className="text-[11px] text-muted-foreground">
                Creates a new analysis-chunk row. The quote, who said it, and when are required. Linking to
                observations is optional: you can save without selecting any and add links later from the map.
              </p>
              <label className="block space-y-1">
                <span className="text-muted-foreground">Quote</span>
                <textarea
                  value={quoteText}
                  onChange={e => setQuoteText(e.target.value)}
                  rows={5}
                  className={fieldClass}
                  placeholder="Verbatim quote…"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-muted-foreground">Who said it</span>
                <input
                  value={saidBy}
                  onChange={e => setSaidBy(e.target.value)}
                  className={fieldClass}
                  placeholder="Speaker name, role, or anonymized label"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-muted-foreground">When they said it</span>
                <input
                  type="datetime-local"
                  value={saidAtLocal}
                  onChange={e => setSaidAtLocal(e.target.value)}
                  className={fieldClass}
                />
              </label>

              <div className="space-y-2 border-t border-border/25 pt-3">
                <div className="font-medium text-foreground/90">Linked observations (optional)</div>
                <p className="text-[11px] text-muted-foreground">
                  Leave every box unchecked to save an unlinked quote. To browse those later, open Filters and
                  turn off &quot;Hide unlinked evidence&quot;. If you select observations, each link uses the same
                  relation type below.
                </p>
                {form.observations.length === 0 ? (
                  <p className="text-[11px] text-muted-foreground">No observations in this project yet.</p>
                ) : (
                  <ul className="max-h-40 space-y-1 overflow-y-auto pr-1">
                    {form.observations.map(o => (
                      <li key={o.id}>
                        <label className="inline-flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={observationIds.has(o.id)}
                            onChange={e => {
                              setObservationIds(prev => {
                                const n = new Set(prev);
                                if (e.target.checked) n.add(o.id);
                                else n.delete(o.id);
                                return n;
                              });
                            }}
                          />
                          <span className="line-clamp-1">{o.title}</span>
                        </label>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {observationIds.size > 0 ? (
                <label className="block space-y-1">
                  <span className="text-muted-foreground">How these links relate</span>
                  <select
                    value={polarity}
                    onChange={e => setPolarity(e.target.value as LinkPolarity)}
                    className={`${fieldClass} max-w-[14rem]`}
                  >
                    <option value="PROVES">Supports (proves)</option>
                    <option value="DISPROVES">Contradicts (disproves)</option>
                    <option value="NEUTRAL">Related (neutral)</option>
                  </select>
                </label>
              ) : null}
            </div>
          ) : (
            <div className="space-y-3 rounded-md bg-muted/15 p-3 ring-1 ring-border/20">
              <p className="text-[11px] text-muted-foreground">
                Required: session title and verbatim notes. Optional scheduling and channel help downstream
                coding and traceability.
              </p>
              <label className="block space-y-1">
                <span className="text-muted-foreground">Session title</span>
                <input
                  value={title}
                  onChange={e => setTitle(e.target.value)}
                  className={fieldClass}
                  placeholder="e.g. Checkout — stakeholder sync"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-muted-foreground">Notes, quotes, or bullets</span>
                <textarea
                  value={bodyText}
                  onChange={e => setBodyText(e.target.value)}
                  rows={6}
                  className={fieldClass}
                  placeholder="Paste raw notes or quotes…"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-muted-foreground">When it happened (optional)</span>
                <input
                  type="datetime-local"
                  value={sessionAtLocal}
                  onChange={e => setSessionAtLocal(e.target.value)}
                  className={fieldClass}
                />
              </label>
              {sourceTypes.length > 0 ? (
                <label className="block space-y-1">
                  <span className="text-muted-foreground">Channel / source type (optional)</span>
                  <select
                    value={feedbackSourceTypeId}
                    onChange={e => setFeedbackSourceTypeId(e.target.value)}
                    className={fieldClass}
                  >
                    <option value="">Unspecified</option>
                    {sourceTypes.map(t => (
                      <option key={t.id} value={t.id}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
            </div>
          )}

          <div className="flex justify-end gap-2 border-t border-border/25 pt-3">
            <button
              type="button"
              className="rounded border border-border/55 px-3 py-1.5"
              onClick={onClose}
              disabled={busy}
            >
              Cancel
            </button>
            <button
              type="button"
              className="rounded bg-muted px-3 py-1.5 font-medium"
              onClick={() => void submit()}
              disabled={busy}
            >
              {busy ? "Saving…" : kind === "interview-quote" ? "Create quote" : "Create session"}
            </button>
          </div>
        </div>
      )}
    </ModalFrame>
  );
}

// —— Link evidence → observation —— //

export function LinkEvidenceModal({
  projectId,
  open,
  onClose,
  onSuccess
}: {
  projectId: string;
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const [form, setForm] = useState<MapFormData | null>(null);
  const [kind, setKind] = useState<"chunk" | "highlight">("chunk");
  const [evidenceId, setEvidenceId] = useState("");
  const [observationId, setObservationId] = useState("");
  const [polarity, setPolarity] = useState<LinkPolarity>("PROVES");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setEvidenceId("");
    setObservationId("");
    setPolarity("PROVES");
    setKind("chunk");
    void fetchMapFormData(projectId)
      .then(setForm)
      .catch(e => setError(e instanceof Error ? e.message : "Load failed"));
  }, [open, projectId]);

  const options = useMemo(
    () => (kind === "chunk" ? form?.chunks ?? [] : form?.highlights ?? []),
    [form, kind]
  );

  const submit = useCallback(async () => {
    if (!evidenceId || !observationId) {
      setError("Select source evidence and a target observation.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await postMapLink(projectId, {
        fromEntityType: kind === "chunk" ? "analysis-chunk" : "highlight",
        fromEntityId: evidenceId,
        toEntityType: "observation",
        toEntityId: observationId,
        polarity
      });
      onClose();
      onSuccess();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  }, [evidenceId, observationId, kind, polarity, projectId, onClose, onSuccess]);

  if (!open) return null;

  return (
    <ModalFrame title="Link evidence to observation" onClose={onClose} busy={busy}>
      {error && <p className="mt-2 text-xs text-red-500">{error}</p>}
      {!form && !error && <p className="mt-2 text-xs text-muted-foreground">Loading…</p>}
      {form && (
        <div className="mt-3 space-y-2 text-xs">
          <label className="block space-y-1">
            <span className="text-muted-foreground">Source</span>
            <select
              value={kind}
              onChange={e => {
                setKind(e.target.value as "chunk" | "highlight");
                setEvidenceId("");
              }}
              className="w-full rounded border border-border/50 bg-background px-2 py-1.5"
            >
              <option value="chunk">Analysis chunk</option>
              <option value="highlight">Interview highlight</option>
            </select>
          </label>
          <label className="block space-y-1">
            <span className="text-muted-foreground">Item</span>
            <select
              value={evidenceId}
              onChange={e => setEvidenceId(e.target.value)}
              className="w-full rounded border border-border/50 bg-background px-2 py-1.5"
            >
              <option value="">Select…</option>
              {options.map(o => (
                <option key={o.id} value={o.id}>
                  {o.label.slice(0, 100)}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1">
            <span className="text-muted-foreground">Observation</span>
            <select
              value={observationId}
              onChange={e => setObservationId(e.target.value)}
              className="w-full rounded border border-border/50 bg-background px-2 py-1.5"
            >
              <option value="">Select…</option>
              {form.observations.map(o => (
                <option key={o.id} value={o.id}>
                  {o.title}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1">
            <span className="text-muted-foreground">Polarity</span>
            <select
              value={polarity}
              onChange={e => setPolarity(e.target.value as LinkPolarity)}
              className="w-full max-w-[12rem] rounded border border-border/50 bg-background px-2 py-1.5"
            >
              <option value="PROVES">proves</option>
              <option value="DISPROVES">disproves</option>
              <option value="NEUTRAL">neutral</option>
            </select>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              className="rounded border border-border/55 px-3 py-1.5"
              onClick={onClose}
              disabled={busy}
            >
              Cancel
            </button>
            <button
              type="button"
              className="rounded bg-muted px-3 py-1.5 font-medium"
              onClick={() => void submit()}
              disabled={busy}
            >
              {busy ? "Saving…" : "Create link"}
            </button>
          </div>
        </div>
      )}
    </ModalFrame>
  );
}

// —— Add recommendation —— //

export function AddRecommendationModal({
  projectId,
  open,
  onClose,
  onSuccess
}: {
  projectId: string;
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const [form, setForm] = useState<MapFormData | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState("backlog");
  const [obsIds, setObsIds] = useState<Set<string>>(() => new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setTitle("");
    setDescription("");
    setStatus("backlog");
    setObsIds(new Set());
    void fetchMapFormData(projectId)
      .then(setForm)
      .catch(e => setError(e instanceof Error ? e.message : "Load failed"));
  }, [open, projectId]);

  const submit = useCallback(async () => {
    if (!title.trim()) {
      setError("Title is required.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/projects/${encodeURIComponent(projectId)}/recommendations`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim() || undefined,
          status,
          observationIds: [...obsIds]
        })
      });
      const j = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) throw new Error(j?.error ?? "Failed");
      onClose();
      onSuccess();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  }, [title, description, status, obsIds, projectId, onClose, onSuccess]);

  if (!open) return null;

  return (
    <ModalFrame title="Add recommendation" onClose={onClose} busy={busy}>
      {error && <p className="mt-2 text-xs text-red-500">{error}</p>}
      {!form && !error && <p className="mt-2 text-xs text-muted-foreground">Loading…</p>}
      {form && (
        <div className="mt-3 space-y-2 text-xs">
          <label className="block space-y-1">
            <span className="text-muted-foreground">Title</span>
            <input
              value={title}
              onChange={e => setTitle(e.target.value)}
              className="w-full rounded border border-border/50 bg-background px-2 py-1.5"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-muted-foreground">Description (optional)</span>
            <textarea
              value={description}
              onChange={e => setDescription(e.target.value)}
              rows={2}
              className="w-full rounded border border-border/50 bg-background px-2 py-1.5"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-muted-foreground">Status</span>
            <select
              value={status}
              onChange={e => setStatus(e.target.value)}
              className="w-full max-w-[14rem] rounded border border-border/50 bg-background px-2 py-1.5"
            >
              <option value="backlog">backlog</option>
              <option value="in_progress">in progress</option>
              <option value="done">done</option>
            </select>
          </label>
          <div className="space-y-2 border-t border-border/40 pt-2">
            <div className="font-medium">Link to observations (optional)</div>
            <ul className="max-h-40 space-y-1 overflow-y-auto pr-1">
              {form.observations.map(o => (
                <li key={o.id}>
                  <label className="inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={obsIds.has(o.id)}
                      onChange={e => {
                        setObsIds(prev => {
                          const n = new Set(prev);
                          if (e.target.checked) n.add(o.id);
                          else n.delete(o.id);
                          return n;
                        });
                      }}
                    />
                    <span className="line-clamp-1">{o.title}</span>
                  </label>
                </li>
              ))}
            </ul>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              className="rounded border border-border/55 px-3 py-1.5"
              onClick={onClose}
              disabled={busy}
            >
              Cancel
            </button>
            <button
              type="button"
              className="rounded bg-muted px-3 py-1.5 font-medium"
              onClick={() => void submit()}
              disabled={busy}
            >
              {busy ? "Saving…" : "Create"}
            </button>
          </div>
        </div>
      )}
    </ModalFrame>
  );
}

// —— Feedback —— //

export function AddFeedbackModal({
  projectId,
  open,
  onClose,
  onSuccess
}: {
  projectId: string;
  open: boolean;
  onClose: () => void;
  onSuccess: (feedbackId: string) => void;
}) {
  const [title, setTitle] = useState("");
  const [sessionAtLocal, setSessionAtLocal] = useState("");
  const [bodyText, setBodyText] = useState("");
  const [sourceTypes, setSourceTypes] = useState<{ id: string; label: string }[]>([]);
  const [feedbackSourceTypeId, setFeedbackSourceTypeId] = useState("");
  const [contributorRole, setContributorRole] = useState("");
  const [contributorLabel, setContributorLabel] = useState("");
  const [relatedUrl, setRelatedUrl] = useState("");
  const [productFocus, setProductFocus] = useState("");
  const [situation, setSituation] = useState("");
  const [intakeNotes, setIntakeNotes] = useState("");
  const [sentiment, setSentiment] = useState("");
  const [urgency, setUrgency] = useState("");
  const [captureMode, setCaptureMode] = useState("");
  const [sensitivity, setSensitivity] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setTitle("");
    setSessionAtLocal("");
    setBodyText("");
    setFeedbackSourceTypeId("");
    setContributorRole("");
    setContributorLabel("");
    setRelatedUrl("");
    setProductFocus("");
    setSituation("");
    setIntakeNotes("");
    setSentiment("");
    setUrgency("");
    setCaptureMode("");
    setSensitivity("");
    setError(null);
    void fetch(`/api/v1/projects/${encodeURIComponent(projectId)}/feedback-source-types`)
      .then(r => r.json())
      .then(
        (j: { types?: Array<{ id: string; label: string; archivedAt: string | null }> }) => {
          setSourceTypes((j.types ?? []).filter(t => !t.archivedAt));
        }
      )
      .catch(() => setSourceTypes([]));
  }, [open, projectId]);

  const submit = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const rawCtx: Record<string, unknown> = {
        contributorRole: contributorRole.trim() || undefined,
        contributorLabel: contributorLabel.trim() || undefined,
        relatedUrl: relatedUrl.trim() || undefined,
        productFocus: productFocus.trim() || undefined,
        situation: situation.trim() || undefined,
        intakeNotes: intakeNotes.trim() || undefined,
        sentiment: sentiment || undefined,
        urgency: urgency || undefined,
        captureMode: captureMode || undefined,
        sensitivity: sensitivity || undefined
      };
      const captureContext = parseFeedbackCaptureContext(rawCtx);
      const hasCapture = Object.keys(captureContext).length > 0;

      const payload: Record<string, unknown> = {
        title: title.trim(),
        bodyText: bodyText.trim()
      };
      if (feedbackSourceTypeId) payload.feedbackSourceTypeId = feedbackSourceTypeId;
      if (sessionAtLocal.trim()) {
        const d = new Date(sessionAtLocal);
        if (!Number.isNaN(d.getTime())) payload.sessionAt = d.toISOString();
      }
      if (hasCapture) payload.captureContext = captureContext;

      const res = await fetch(`/api/v1/projects/${encodeURIComponent(projectId)}/feedback`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload)
      });
      const j = (await res.json().catch(() => null)) as {
        error?: string;
        feedback?: { id: string };
      } | null;
      if (!res.ok) throw new Error(j?.error ?? "Failed");
      const id = j?.feedback?.id;
      if (!id) throw new Error("Missing feedback id");
      onClose();
      onSuccess(id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  }, [
    title,
    bodyText,
    sessionAtLocal,
    feedbackSourceTypeId,
    contributorRole,
    contributorLabel,
    relatedUrl,
    productFocus,
    situation,
    intakeNotes,
    sentiment,
    urgency,
    captureMode,
    sensitivity,
    projectId,
    onClose,
    onSuccess
  ]);

  if (!open) return null;

  const fieldClass =
    "w-full rounded border border-border/50 bg-background px-2 py-1.5 text-foreground placeholder:text-muted-foreground/60";

  return (
    <ModalFrame title="New feedback session" onClose={onClose} busy={busy} maxWidthClass="max-w-3xl">
      {error && <p className="mt-2 text-xs text-red-500">{error}</p>}
      <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
        Capture qualitative feedback the way UX research teams log it: provenance, scope, material type,
        and optional traceability—before you code highlights or chunks on the session page.
      </p>

      <div className="mt-4 space-y-6 text-xs">
        <section className="space-y-3 rounded-md bg-muted/20 p-3 ring-1 ring-border/25">
          <h3 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            Session
          </h3>
          <label className="block space-y-1">
            <span className="text-foreground/90">Session title</span>
            <span className="block text-[11px] text-muted-foreground">
              Short label for this capture (e.g. &quot;Checkout — PO sync May&quot;).
            </span>
            <input
              value={title}
              onChange={e => setTitle(e.target.value)}
              className={fieldClass}
              placeholder="Required"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-foreground/90">When it happened</span>
            <span className="block text-[11px] text-muted-foreground">
              Optional. Used for calendar and timelines; can be edited later.
            </span>
            <input
              type="datetime-local"
              value={sessionAtLocal}
              onChange={e => setSessionAtLocal(e.target.value)}
              className={fieldClass}
            />
          </label>
        </section>

        <section className="space-y-3 rounded-md bg-muted/20 p-3 ring-1 ring-border/25">
          <h3 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            Provenance
          </h3>
          {sourceTypes.length > 0 && (
            <label className="block space-y-1">
              <span className="text-foreground/90">Channel / source type</span>
              <span className="block text-[11px] text-muted-foreground">
                Project-specific list (walk-by, sprint review, support digests, etc.). Configure on the
                Feedback list page.
              </span>
              <select
                value={feedbackSourceTypeId}
                onChange={e => setFeedbackSourceTypeId(e.target.value)}
                className={fieldClass}
              >
                <option value="">Unspecified</option>
                {sourceTypes.map(t => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="block space-y-1">
            <span className="text-foreground/90">Stakeholder role</span>
            <span className="block text-[11px] text-muted-foreground">
              Who the signal came from in org terms (not PII): e.g. Product owner, CS tier-2, Exec sponsor.
            </span>
            <input
              value={contributorRole}
              onChange={e => setContributorRole(e.target.value)}
              className={fieldClass}
              placeholder="e.g. Product owner"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-foreground/90">Stakeholder label (optional)</span>
            <span className="block text-[11px] text-muted-foreground">
              Anonymized team or segment label if you must avoid names: e.g. &quot;Enterprise pilot cohort&quot;.
            </span>
            <input
              value={contributorLabel}
              onChange={e => setContributorLabel(e.target.value)}
              className={fieldClass}
              placeholder="Optional"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-foreground/90">Related link</span>
            <span className="block text-[11px] text-muted-foreground">
              Ticket, doc, or thread URL (https only). Optional audit trail.
            </span>
            <input
              value={relatedUrl}
              onChange={e => setRelatedUrl(e.target.value)}
              className={fieldClass}
              placeholder="https://…"
            />
          </label>
        </section>

        <section className="space-y-3 rounded-md bg-muted/20 p-3 ring-1 ring-border/25">
          <h3 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            Scope and framing
          </h3>
          <label className="block space-y-1">
            <span className="text-foreground/90">Product or journey focus</span>
            <span className="block text-[11px] text-muted-foreground">
              What part of the experience this refers to (feature, flow, or journey stage).
            </span>
            <input
              value={productFocus}
              onChange={e => setProductFocus(e.target.value)}
              className={fieldClass}
              placeholder="e.g. Onboarding checklist, Settings → Billing"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-foreground/90">What prompted this?</span>
            <span className="block text-[11px] text-muted-foreground">
              Situation or trigger: demo, incident, hallway conversation, roadmap review, etc.
            </span>
            <textarea
              value={situation}
              onChange={e => setSituation(e.target.value)}
              rows={3}
              className={fieldClass}
              placeholder="Optional context"
            />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="text-foreground/90">Sentiment (signal)</span>
              <select
                value={sentiment}
                onChange={e => setSentiment(e.target.value)}
                className={fieldClass}
              >
                <option value="">Not set</option>
                <option value="positive">Positive / appreciative</option>
                <option value="neutral">Neutral / factual</option>
                <option value="negative">Negative / friction</option>
                <option value="mixed">Mixed</option>
                <option value="unknown">Unknown</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-foreground/90">Urgency</span>
              <select value={urgency} onChange={e => setUrgency(e.target.value)} className={fieldClass}>
                <option value="">Not set</option>
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="unknown">Unknown</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-foreground/90">How this text was captured</span>
              <select
                value={captureMode}
                onChange={e => setCaptureMode(e.target.value)}
                className={fieldClass}
              >
                <option value="">Not set</option>
                <option value="verbatim">Verbatim (quotes / paste)</option>
                <option value="paraphrase">Paraphrase (your words)</option>
                <option value="synthesis">Synthesis (rolled up from multiple sources)</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-foreground/90">Sensitivity</span>
              <select
                value={sensitivity}
                onChange={e => setSensitivity(e.target.value)}
                className={fieldClass}
              >
                <option value="">Standard</option>
                <option value="standard">Standard (internal research)</option>
                <option value="sensitive">Sensitive — handle carefully</option>
              </select>
            </label>
          </div>
          <label className="block space-y-1">
            <span className="text-foreground/90">Researcher intake notes</span>
            <span className="block text-[11px] text-muted-foreground">
              Private-to-team reminders: what to follow up, caveats, or consent boundaries. Not shown to
              participants.
            </span>
            <textarea
              value={intakeNotes}
              onChange={e => setIntakeNotes(e.target.value)}
              rows={2}
              className={fieldClass}
              placeholder="Optional"
            />
          </label>
        </section>

        <section className="space-y-3 rounded-md bg-muted/20 p-3 ring-1 ring-border/25">
          <h3 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            Verbatim material
          </h3>
          <label className="block space-y-1">
            <span className="text-foreground/90">Notes, quotes, or bullets</span>
            <span className="block text-[11px] text-muted-foreground">
              Optional at creation—you can paste on the session page. Avoid personal identifiers unless
              policy allows; this field is stored as session body text.
            </span>
            <textarea
              value={bodyText}
              onChange={e => setBodyText(e.target.value)}
              rows={6}
              className={fieldClass}
              placeholder="Paste raw notes, Slack excerpt, or bullet list…"
            />
          </label>
        </section>

        <div className="flex justify-end gap-2 border-t border-border/30 pt-3">
          <button
            type="button"
            className="rounded border border-border/55 px-3 py-1.5"
            onClick={onClose}
            disabled={busy}
          >
            Cancel
          </button>
          <button
            type="button"
            className="rounded bg-muted px-3 py-1.5 font-medium"
            onClick={() => void submit()}
            disabled={busy || !title.trim()}
          >
            {busy ? "Saving…" : "Create session"}
          </button>
        </div>
      </div>
    </ModalFrame>
  );
}

export async function refreshProjectMapData(
  projectId: string
): Promise<import("@web/lib/project-map-data").ProjectMapData> {
  const res = await fetch(`/api/v1/projects/${encodeURIComponent(projectId)}/project-map/data`);
  if (!res.ok) throw new Error("Failed to refresh map");
  return (await res.json()) as import("@web/lib/project-map-data").ProjectMapData;
}

function runAfterCreate(
  onDataUpdated: (() => void | Promise<void>) | undefined,
  setOpen: (v: boolean) => void,
  refresh: () => void
) {
  setOpen(false);
  if (onDataUpdated) {
    void Promise.resolve(onDataUpdated());
  } else {
    refresh();
  }
}

export function AddEvidenceMapButton({
  spaceId,
  projectId,
  className,
  label = "Add evidence",
  onDataUpdated
}: {
  spaceId?: string;
  projectId: string;
  className?: string;
  label?: string;
  onDataUpdated?: () => void | Promise<void>;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={
          className ??
          "w-full rounded border border-border/55 bg-background px-2 py-1.5 text-[11px] font-medium text-foreground hover:bg-muted"
        }
      >
        {label}
      </button>
      <AddEvidenceModal
        projectId={projectId}
        spaceId={spaceId}
        open={open}
        onClose={() => setOpen(false)}
        onSuccess={() => runAfterCreate(onDataUpdated, setOpen, () => router.refresh())}
      />
    </>
  );
}

export function AddObservationMapButton({
  projectId,
  className,
  label = "Add observation",
  onDataUpdated
}: {
  projectId: string;
  className?: string;
  label?: string;
  onDataUpdated?: () => void | Promise<void>;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={
          className ??
          "w-full rounded border border-border/55 bg-background px-2 py-1.5 text-[11px] font-medium text-foreground hover:bg-muted"
        }
      >
        {label}
      </button>
      <AddObservationModal
        projectId={projectId}
        open={open}
        onClose={() => setOpen(false)}
        onSuccess={() => runAfterCreate(onDataUpdated, setOpen, () => router.refresh())}
      />
    </>
  );
}

export function AddRecommendationMapButton({
  projectId,
  className,
  label = "Add recommendation",
  onDataUpdated
}: {
  projectId: string;
  className?: string;
  label?: string;
  onDataUpdated?: () => void | Promise<void>;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={
          className ??
          "w-full rounded border border-border/55 bg-background px-2 py-1.5 text-[11px] font-medium text-foreground hover:bg-muted"
        }
      >
        {label}
      </button>
      <AddRecommendationModal
        projectId={projectId}
        open={open}
        onClose={() => setOpen(false)}
        onSuccess={() => runAfterCreate(onDataUpdated, setOpen, () => router.refresh())}
      />
    </>
  );
}

export function AddFeedbackMapButton({
  spaceId,
  projectId,
  className,
  label = "Add feedback",
  onDataUpdated
}: {
  spaceId: string;
  projectId: string;
  className?: string;
  label?: string;
  onDataUpdated?: () => void | Promise<void>;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={
          className ??
          "w-full rounded border border-border/55 bg-background px-2 py-1.5 text-[11px] font-medium text-foreground hover:bg-muted"
        }
      >
        {label}
      </button>
      <AddFeedbackModal
        projectId={projectId}
        open={open}
        onClose={() => setOpen(false)}
        onSuccess={feedbackId => {
          setOpen(false);
          if (onDataUpdated) {
            void Promise.resolve(onDataUpdated());
          }
          router.push(
            `/spaces/${encodeURIComponent(spaceId)}/projects/${encodeURIComponent(projectId)}/evidence/feedback/${encodeURIComponent(feedbackId)}`
          );
        }}
      />
    </>
  );
}
