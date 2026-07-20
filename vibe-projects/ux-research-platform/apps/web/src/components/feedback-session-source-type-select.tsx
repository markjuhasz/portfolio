"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

type SourceType = { id: string; label: string };

export function FeedbackSessionSourceTypeSelect({
  projectId,
  feedbackId,
  listHref,
  sourceTypes,
  initialTypeId
}: {
  projectId: string;
  feedbackId: string;
  listHref: string;
  sourceTypes: SourceType[];
  initialTypeId: string | null;
}) {
  const router = useRouter();
  const [value, setValue] = useState(initialTypeId ?? "");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setValue(initialTypeId ?? "");
  }, [initialTypeId]);

  const onChange = useCallback(
    async (next: string) => {
      setBusy(true);
      try {
        const feedbackSourceTypeId = next === "" ? null : next;
        const res = await fetch(
          `/api/v1/projects/${encodeURIComponent(projectId)}/feedback/${encodeURIComponent(feedbackId)}`,
          {
            method: "PATCH",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ feedbackSourceTypeId })
          }
        );
        const j = (await res.json().catch(() => null)) as { error?: string } | null;
        if (!res.ok) throw new Error(j?.error ?? "Failed to update");
        setValue(next);
        router.refresh();
      } catch {
        setValue(initialTypeId ?? "");
      } finally {
        setBusy(false);
      }
    },
    [projectId, feedbackId, router, initialTypeId]
  );

  if (sourceTypes.length === 0) {
    return (
      <div className="text-xs text-muted-foreground">
        No feedback source types yet. Add labels on the{" "}
        <a href={listHref} className="underline underline-offset-2">
          Feedback
        </a>{" "}
        list page.
      </div>
    );
  }

  return (
    <label className="flex flex-wrap items-center gap-2 text-xs">
      <span className="text-muted-foreground">Feedback source</span>
      <select
        value={value}
        disabled={busy}
        onChange={e => void onChange(e.target.value)}
        className="max-w-xs rounded border border-border/50 bg-background px-2 py-1.5 text-foreground"
      >
        <option value="">Unspecified</option>
        {sourceTypes.map(t => (
          <option key={t.id} value={t.id}>
            {t.label}
          </option>
        ))}
      </select>
    </label>
  );
}
