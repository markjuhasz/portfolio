"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { DeleteEntityButton } from "@web/components/delete-entity-button";

type Props = {
  projectId: string;
  spaceId: string;
  chunkId: string;
  initialText: string;
};

export function ChunkEditForm({ projectId, spaceId, chunkId, initialText }: Props) {
  const router = useRouter();
  const [text, setText] = useState(initialText);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/projects/${projectId}/chunks/${chunkId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text })
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => null)) as { error?: string } | null;
        setError(j?.error ?? "Save failed");
        return;
      }
      router.refresh();
    } catch {
      setError("Save failed");
    } finally {
      setSaving(false);
    }
  };

  const catalogHref = `/spaces/${spaceId}/projects/${projectId}/processing/coding/chunks`;

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <label className="block text-[11px] font-medium text-muted-foreground">Chunk text</label>
        <textarea
          value={text}
          onChange={e => setText(e.target.value)}
          rows={14}
          className="w-full rounded-md border border-border/50 bg-background px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground"
        />
        {error && <p className="text-[11px] text-red-400">{error}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={save}
          disabled={saving}
          className="rounded bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
        >
          {saving ? "Saving…" : "Save"}
        </button>
        <DeleteEntityButton
          action={`/api/v1/projects/${projectId}/chunks/${chunkId}`}
          label="Delete chunk"
          confirmMessage="Remove this chunk and its code assignments? This cannot be undone."
          redirectTo={catalogHref}
        />
      </div>
    </div>
  );
}
