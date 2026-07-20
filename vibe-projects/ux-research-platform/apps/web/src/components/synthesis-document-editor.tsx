"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@web/components/ui/button";

type Props = {
  documentId: string;
  projectId: string;
  initialTitle: string;
  initialMarkdown: string;
  initialCreatorLabel: string | null;
  canEditCreatorLabel: boolean;
};

export function SynthesisDocumentEditor({
  documentId,
  projectId,
  initialTitle,
  initialMarkdown,
  initialCreatorLabel,
  canEditCreatorLabel
}: Props) {
  const router = useRouter();
  const [title, setTitle] = useState(initialTitle);
  const [markdown, setMarkdown] = useState(initialMarkdown);
  const [creatorLabel, setCreatorLabel] = useState(initialCreatorLabel ?? "");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const onSave = async () => {
    setSaving(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/v1/projects/${projectId}/documents/${documentId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          contentMarkdown: markdown,
          ...(canEditCreatorLabel ? { creatorLabel: creatorLabel.trim() || null } : {})
        })
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(typeof err?.error === "string" ? err.error : "Save failed");
      }
      setMessage("Saved");
      router.refresh();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Save failed");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <label className="block min-w-[min(100%,280px)] flex-1 space-y-1 text-sm">
          <span className="text-foreground">Title</span>
          <input
            value={title}
            onChange={e => setTitle(e.target.value)}
            className="w-full rounded-lg border-0 bg-input-fill px-3 py-2 text-sm text-foreground outline-none ring-1 ring-border/35 transition-colors focus:bg-surface-bright focus:ring-primary/20"
          />
        </label>
        {canEditCreatorLabel && (
          <label className="block min-w-[200px] flex-1 space-y-1 text-sm">
            <span className="text-muted-foreground">Attributed to (optional)</span>
            <input
              value={creatorLabel}
              onChange={e => setCreatorLabel(e.target.value)}
              placeholder="Name or team"
              className="w-full rounded-lg border-0 bg-input-fill px-3 py-2 text-sm text-foreground outline-none ring-1 ring-border/35 transition-colors focus:bg-surface-bright focus:ring-primary/20"
            />
          </label>
        )}
        <Button
          type="button"
          variant="default"
          size="sm"
          className="h-9 shrink-0"
          disabled={saving}
          onClick={onSave}
        >
          {saving ? "Saving…" : "Save"}
        </Button>
      </div>
      {message && (
        <p
          className={
            message === "Saved"
              ? "text-[11px] text-muted-foreground"
              : "text-[11px] text-destructive"
          }
        >
          {message}
        </p>
      )}
      <label className="block space-y-1 text-sm">
        <span className="text-foreground">Body (Markdown)</span>
        <textarea
          value={markdown}
          onChange={e => setMarkdown(e.target.value)}
          rows={28}
          className="w-full resize-y rounded-lg border-0 bg-input-fill px-3 py-2 font-mono text-[13px] leading-relaxed text-foreground outline-none ring-1 ring-border/35 transition-colors focus:bg-surface-bright focus:ring-primary/20"
        />
      </label>
    </div>
  );
}
