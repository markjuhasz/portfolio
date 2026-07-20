"use client";

import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";

function toDatetimeLocalValue(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function SurveyClosesAtEditor({
  projectId,
  surveyId,
  initialClosesAtIso
}: {
  projectId: string;
  surveyId: string;
  initialClosesAtIso: string | null;
}) {
  const router = useRouter();
  const [value, setValue] = useState(() => toDatetimeLocalValue(initialClosesAtIso));
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const save = useCallback(async () => {
    setSaving(true);
    setMessage(null);
    try {
      const closesAt = value.trim() === "" ? null : new Date(value).toISOString();
      if (value.trim() !== "" && Number.isNaN(new Date(value).getTime())) {
        setMessage("Invalid date");
        setSaving(false);
        return;
      }
      const res = await fetch(
        `/api/v1/projects/${encodeURIComponent(projectId)}/surveys/instances/${encodeURIComponent(surveyId)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ closesAt })
        }
      );
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        setMessage(j.error ?? `Save failed (${res.status})`);
        setSaving(false);
        return;
      }
      setMessage("Saved");
      router.refresh();
    } catch {
      setMessage("Network error");
    } finally {
      setSaving(false);
    }
  }, [projectId, surveyId, value, router]);

  const clear = useCallback(async () => {
    setValue("");
    setSaving(true);
    setMessage(null);
    try {
      const res = await fetch(
        `/api/v1/projects/${encodeURIComponent(projectId)}/surveys/instances/${encodeURIComponent(surveyId)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ closesAt: null })
        }
      );
      if (!res.ok) {
        setMessage("Clear failed");
      } else {
        setMessage("Cleared");
        router.refresh();
      }
    } finally {
      setSaving(false);
    }
  }, [projectId, surveyId, router]);

  return (
    <div className="rounded-lg bg-card/40 p-4 text-xs ring-1 ring-border/20">
      <h3 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        Survey close / deadline
      </h3>
      <p className="mt-1 text-muted-foreground">
        Shown on the project dashboard calendar when set.
      </p>
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <label className="flex min-w-[12rem] flex-1 flex-col gap-1">
          <span className="text-foreground/90">Date &amp; time</span>
          <input
            type="datetime-local"
            value={value}
            onChange={e => setValue(e.target.value)}
            className="rounded-md border border-border/35 bg-input-fill px-2 py-1.5 text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
          />
        </label>
        <button
          type="button"
          disabled={saving}
          onClick={() => void save()}
          className="rounded-md bg-muted/60 px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-50"
        >
          Save
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={() => void clear()}
          className="rounded-md px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground disabled:opacity-50"
        >
          Clear
        </button>
      </div>
      {message ? <p className="mt-2 text-muted-foreground">{message}</p> : null}
    </div>
  );
}

export function FeedbackSessionAtEditor({
  projectId,
  feedbackId,
  initialSessionAtIso
}: {
  projectId: string;
  feedbackId: string;
  initialSessionAtIso: string | null;
}) {
  const router = useRouter();
  const [value, setValue] = useState(() => toDatetimeLocalValue(initialSessionAtIso));
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const save = useCallback(async () => {
    setSaving(true);
    setMessage(null);
    try {
      const sessionAt = value.trim() === "" ? null : new Date(value).toISOString();
      if (value.trim() !== "" && Number.isNaN(new Date(value).getTime())) {
        setMessage("Invalid date");
        setSaving(false);
        return;
      }
      const res = await fetch(
        `/api/v1/projects/${encodeURIComponent(projectId)}/feedback/${encodeURIComponent(feedbackId)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sessionAt })
        }
      );
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        setMessage(j.error ?? `Save failed (${res.status})`);
        setSaving(false);
        return;
      }
      setMessage("Saved");
      router.refresh();
    } catch {
      setMessage("Network error");
    } finally {
      setSaving(false);
    }
  }, [projectId, feedbackId, value, router]);

  const clear = useCallback(async () => {
    setValue("");
    setSaving(true);
    setMessage(null);
    try {
      const res = await fetch(
        `/api/v1/projects/${encodeURIComponent(projectId)}/feedback/${encodeURIComponent(feedbackId)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sessionAt: null })
        }
      );
      if (!res.ok) {
        setMessage("Clear failed");
      } else {
        setMessage("Cleared");
        router.refresh();
      }
    } finally {
      setSaving(false);
    }
  }, [projectId, feedbackId, router]);

  return (
    <div className="rounded-lg bg-card/40 p-4 text-xs ring-1 ring-border/20">
      <h3 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        Session time (calendar)
      </h3>
      <p className="mt-1 text-muted-foreground">
        Optional scheduled or session time for the project dashboard calendar.
      </p>
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <label className="flex min-w-[12rem] flex-1 flex-col gap-1">
          <span className="text-foreground/90">Date &amp; time</span>
          <input
            type="datetime-local"
            value={value}
            onChange={e => setValue(e.target.value)}
            className="rounded-md border border-border/35 bg-input-fill px-2 py-1.5 text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
          />
        </label>
        <button
          type="button"
          disabled={saving}
          onClick={() => void save()}
          className="rounded-md bg-muted/60 px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-50"
        >
          Save
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={() => void clear()}
          className="rounded-md px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground disabled:opacity-50"
        >
          Clear
        </button>
      </div>
      {message ? <p className="mt-2 text-muted-foreground">{message}</p> : null}
    </div>
  );
}
