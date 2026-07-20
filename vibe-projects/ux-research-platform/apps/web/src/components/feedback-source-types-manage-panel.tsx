"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

type Row = { id: string; label: string; archivedAt: string | null };

export function FeedbackSourceTypesManagePanel({ projectId }: { projectId: string }) {
  const router = useRouter();
  const [types, setTypes] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [newLabel, setNewLabel] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch(`/api/v1/projects/${encodeURIComponent(projectId)}/feedback-source-types`);
    const j = (await res.json().catch(() => null)) as { types?: Row[] } | null;
    if (res.ok && j?.types) setTypes(j.types);
    setLoading(false);
  }, [projectId]);

  useEffect(() => {
    void load();
  }, [load]);

  const add = useCallback(async () => {
    const label = newLabel.trim();
    if (!label) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/v1/projects/${encodeURIComponent(projectId)}/feedback-source-types`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ label })
      });
      if (!res.ok) return;
      setNewLabel("");
      await load();
      router.refresh();
    } finally {
      setBusy(false);
    }
  }, [newLabel, projectId, load, router]);

  const archive = useCallback(
    async (id: string) => {
      setBusy(true);
      try {
        const res = await fetch(
          `/api/v1/projects/${encodeURIComponent(projectId)}/feedback-source-types/${encodeURIComponent(id)}`,
          {
            method: "PATCH",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ archivedAt: true })
          }
        );
        if (!res.ok) return;
        await load();
        router.refresh();
      } finally {
        setBusy(false);
      }
    },
    [projectId, load, router]
  );

  const active = types.filter(t => !t.archivedAt);
  const archived = types.filter(t => t.archivedAt);

  return (
    <div className="rounded-md border border-border/40 bg-card/30 p-4 text-xs">
      <h2 className="text-sm font-semibold text-foreground">Feedback source types</h2>
      <p className="mt-1 text-muted-foreground">
        Project-specific labels (meetings, walk-by, product owner, etc.) for classifying sessions.
      </p>
      {loading ? (
        <p className="mt-3 text-muted-foreground">Loading…</p>
      ) : (
        <>
          <ul className="mt-3 space-y-1">
            {active.map(t => (
              <li key={t.id} className="flex items-center justify-between gap-2 rounded bg-muted/25 px-2 py-1.5">
                <span className="text-foreground">{t.label}</span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void archive(t.id)}
                  className="shrink-0 rounded border border-border/50 px-2 py-0.5 text-[11px] hover:bg-muted"
                >
                  Archive
                </button>
              </li>
            ))}
            {active.length === 0 && <li className="text-muted-foreground">No active types yet.</li>}
          </ul>
          {archived.length > 0 && (
            <details className="mt-3">
              <summary className="cursor-pointer text-muted-foreground">Archived ({archived.length})</summary>
              <ul className="mt-2 space-y-1 text-muted-foreground">
                {archived.map(t => (
                  <li key={t.id}>{t.label}</li>
                ))}
              </ul>
            </details>
          )}
          <div className="mt-3 flex flex-wrap items-end gap-2">
            <label className="min-w-[12rem] flex-1 space-y-1">
              <span className="text-muted-foreground">New type</span>
              <input
                value={newLabel}
                onChange={e => setNewLabel(e.target.value)}
                placeholder="e.g. Walk-by"
                className="w-full rounded border border-border/50 bg-background px-2 py-1.5"
              />
            </label>
            <button
              type="button"
              disabled={busy || !newLabel.trim()}
              onClick={() => void add()}
              className="rounded bg-muted px-3 py-1.5 font-medium text-foreground hover:bg-card"
            >
              Add
            </button>
          </div>
        </>
      )}
    </div>
  );
}
