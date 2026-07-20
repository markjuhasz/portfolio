"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";

import type { FeedbackCaptureContext } from "@web/lib/feedback-capture-context";
import { parseFeedbackCaptureContext } from "@web/lib/feedback-capture-context";

function toFormState(ctx: FeedbackCaptureContext) {
  return {
    contributorRole: ctx.contributorRole ?? "",
    contributorLabel: ctx.contributorLabel ?? "",
    relatedUrl: ctx.relatedUrl ?? "",
    productFocus: ctx.productFocus ?? "",
    situation: ctx.situation ?? "",
    intakeNotes: ctx.intakeNotes ?? "",
    sentiment: ctx.sentiment ?? "",
    urgency: ctx.urgency ?? "",
    captureMode: ctx.captureMode ?? "",
    sensitivity: ctx.sensitivity ?? ""
  };
}

type FormState = ReturnType<typeof toFormState>;

export function FeedbackCaptureContextPanel({
  projectId,
  feedbackId,
  initialCaptureContext
}: {
  projectId: string;
  feedbackId: string;
  initialCaptureContext: unknown;
}) {
  const router = useRouter();
  const parsedInitial = useMemo(
    () => parseFeedbackCaptureContext(initialCaptureContext),
    [initialCaptureContext]
  );
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<FormState>(() => toFormState(parsedInitial));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    setForm(toFormState(parsedInitial));
  }, [parsedInitial]);

  const update = useCallback(<K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm(f => ({ ...f, [key]: value }));
  }, []);

  const save = useCallback(async () => {
    setBusy(true);
    setMessage(null);
    try {
      const rawCtx: Record<string, unknown> = {
        contributorRole: form.contributorRole.trim() || undefined,
        contributorLabel: form.contributorLabel.trim() || undefined,
        relatedUrl: form.relatedUrl.trim() || undefined,
        productFocus: form.productFocus.trim() || undefined,
        situation: form.situation.trim() || undefined,
        intakeNotes: form.intakeNotes.trim() || undefined,
        sentiment: form.sentiment || undefined,
        urgency: form.urgency || undefined,
        captureMode: form.captureMode || undefined,
        sensitivity: form.sensitivity || undefined
      };
      const captureContext = parseFeedbackCaptureContext(rawCtx);
      const res = await fetch(
        `/api/v1/projects/${encodeURIComponent(projectId)}/feedback/${encodeURIComponent(feedbackId)}`,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ captureContext })
        }
      );
      const j = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) throw new Error(j?.error ?? "Save failed");
      setMessage("Saved");
      setOpen(false);
      router.refresh();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  }, [form, projectId, feedbackId, router]);

  const fieldClass =
    "w-full rounded border border-border/50 bg-background px-2 py-1.5 text-xs text-foreground";

  const summary = useMemo(() => {
    const c = parseFeedbackCaptureContext({
      contributorRole: form.contributorRole || undefined,
      contributorLabel: form.contributorLabel || undefined,
      relatedUrl: form.relatedUrl || undefined,
      productFocus: form.productFocus || undefined,
      situation: form.situation || undefined,
      intakeNotes: form.intakeNotes || undefined,
      sentiment: form.sentiment || undefined,
      urgency: form.urgency || undefined,
      captureMode: form.captureMode || undefined,
      sensitivity: form.sensitivity || undefined
    });
    const parts: string[] = [];
    if (c.contributorRole || c.contributorLabel) {
      parts.push([c.contributorRole, c.contributorLabel].filter(Boolean).join(" · "));
    }
    if (c.productFocus) parts.push(c.productFocus);
    if (c.sentiment && c.sentiment !== "unknown") parts.push(c.sentiment);
    if (c.urgency && c.urgency !== "unknown") parts.push(`urgency: ${c.urgency}`);
    if (c.captureMode) parts.push(c.captureMode);
    if (c.sensitivity === "sensitive") parts.push("sensitive");
    return parts;
  }, [form]);

  return (
    <div className="rounded-md border border-border/40 bg-card/30 px-3 py-3 text-xs">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            Intake context
          </h3>
          {summary.length > 0 ? (
            <ul className="mt-2 list-inside list-disc space-y-0.5 text-muted-foreground">
              {summary.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-muted-foreground">No structured intake fields yet.</p>
          )}
          {form.situation.trim() && (
            <p className="mt-2 whitespace-pre-wrap text-foreground/90">{form.situation.trim()}</p>
          )}
          {form.relatedUrl.trim() && (
            <a
              href={form.relatedUrl.trim()}
              target="_blank"
              rel="noreferrer"
              className="mt-2 inline-block text-[11px] text-primary underline underline-offset-2"
            >
              Related link
            </a>
          )}
        </div>
        <button
          type="button"
          onClick={() => {
            setOpen(v => !v);
            setMessage(null);
          }}
          className="shrink-0 rounded border border-border/50 px-2 py-1 text-[11px] font-medium hover:bg-muted"
        >
          {open ? "Close" : "Edit"}
        </button>
      </div>
      {message && <p className="mt-2 text-[11px] text-muted-foreground">{message}</p>}
      {open && (
        <div className="mt-4 space-y-3 border-t border-border/30 pt-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="text-muted-foreground">Stakeholder role</span>
              <input
                value={form.contributorRole}
                onChange={e => update("contributorRole", e.target.value)}
                className={fieldClass}
              />
            </label>
            <label className="block space-y-1">
              <span className="text-muted-foreground">Stakeholder label</span>
              <input
                value={form.contributorLabel}
                onChange={e => update("contributorLabel", e.target.value)}
                className={fieldClass}
              />
            </label>
          </div>
          <label className="block space-y-1">
            <span className="text-muted-foreground">Related link (https)</span>
            <input
              value={form.relatedUrl}
              onChange={e => update("relatedUrl", e.target.value)}
              className={fieldClass}
            />
          </label>
          <label className="block space-y-1">
            <span className="text-muted-foreground">Product / journey focus</span>
            <input
              value={form.productFocus}
              onChange={e => update("productFocus", e.target.value)}
              className={fieldClass}
            />
          </label>
          <label className="block space-y-1">
            <span className="text-muted-foreground">What prompted this?</span>
            <textarea
              value={form.situation}
              onChange={e => update("situation", e.target.value)}
              rows={3}
              className={fieldClass}
            />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="text-muted-foreground">Sentiment</span>
              <select
                value={form.sentiment}
                onChange={e => update("sentiment", e.target.value)}
                className={fieldClass}
              >
                <option value="">Not set</option>
                <option value="positive">Positive</option>
                <option value="neutral">Neutral</option>
                <option value="negative">Negative</option>
                <option value="mixed">Mixed</option>
                <option value="unknown">Unknown</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-muted-foreground">Urgency</span>
              <select
                value={form.urgency}
                onChange={e => update("urgency", e.target.value)}
                className={fieldClass}
              >
                <option value="">Not set</option>
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="unknown">Unknown</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-muted-foreground">Capture mode</span>
              <select
                value={form.captureMode}
                onChange={e => update("captureMode", e.target.value)}
                className={fieldClass}
              >
                <option value="">Not set</option>
                <option value="verbatim">Verbatim</option>
                <option value="paraphrase">Paraphrase</option>
                <option value="synthesis">Synthesis</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-muted-foreground">Sensitivity</span>
              <select
                value={form.sensitivity}
                onChange={e => update("sensitivity", e.target.value)}
                className={fieldClass}
              >
                <option value="">Not set</option>
                <option value="standard">Standard</option>
                <option value="sensitive">Sensitive</option>
              </select>
            </label>
          </div>
          <label className="block space-y-1">
            <span className="text-muted-foreground">Researcher intake notes</span>
            <textarea
              value={form.intakeNotes}
              onChange={e => update("intakeNotes", e.target.value)}
              rows={2}
              className={fieldClass}
            />
          </label>
          <div className="flex justify-end">
            <button
              type="button"
              disabled={busy}
              onClick={() => void save()}
              className="rounded bg-muted px-3 py-1.5 text-[11px] font-medium hover:bg-muted/80 disabled:opacity-50"
            >
              {busy ? "Saving…" : "Save context"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
