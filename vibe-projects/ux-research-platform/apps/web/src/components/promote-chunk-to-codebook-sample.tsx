"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Button } from "@web/components/ui/button";

type CodebookOpt = { id: string; name: string };

export function PromoteChunkToCodebookSample({
  projectId,
  chunkId,
  eligibleCodebooks,
  disabledReason
}: {
  projectId: string;
  chunkId: string;
  eligibleCodebooks: CodebookOpt[];
  /** When set, show explanation instead of the form */
  disabledReason: string | null;
}) {
  const router = useRouter();
  const [codebookId, setCodebookId] = useState(() => eligibleCodebooks[0]?.id ?? "");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const resolvedCodebookId = useMemo(() => {
    if (codebookId && eligibleCodebooks.some(cb => cb.id === codebookId)) return codebookId;
    return eligibleCodebooks[0]?.id ?? "";
  }, [codebookId, eligibleCodebooks]);

  if (disabledReason) {
    return (
      <section className="rounded-md border border-border/40 bg-background/40 p-3">
        <h2 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
          Codebook samples
        </h2>
        <p className="mt-2 text-[11px] text-muted-foreground">{disabledReason}</p>
      </section>
    );
  }

  return (
    <section className="rounded-md border border-border/40 bg-background/40 p-3">
      <h2 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        Codebook samples
      </h2>
      <p className="mt-1 text-[11px] text-muted-foreground">
        Copy this chunk&apos;s text and the assignments that use codes from the chosen codebook into
        that codebook&apos;s training examples (no retyping). Duplicate cleaned text in the same
        codebook is skipped.
      </p>
      {done && <p className="mt-2 text-[11px] text-emerald-600 dark:text-emerald-400">{done}</p>}
      {error && <p className="mt-2 text-[11px] text-red-400">{error}</p>}
      <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-end">
        <label className="flex min-w-[12rem] flex-1 flex-col gap-1 text-[10px] text-muted-foreground">
          Codebook
          <select
            className="rounded border border-border/50 bg-background px-2 py-1.5 text-[11px] text-foreground"
            value={resolvedCodebookId}
            onChange={e => {
              setCodebookId(e.target.value);
              setDone(null);
              setError(null);
            }}
            disabled={busy}
          >
            {eligibleCodebooks.map(cb => (
              <option key={cb.id} value={cb.id}>
                {cb.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex min-w-[10rem] flex-1 flex-col gap-1 text-[10px] text-muted-foreground">
          Notes (optional)
          <input
            className="rounded border border-border/50 bg-background px-2 py-1.5 text-[11px] text-foreground"
            value={notes}
            onChange={e => {
              setNotes(e.target.value);
              setDone(null);
            }}
            placeholder="Why this is a good example…"
            disabled={busy}
          />
        </label>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={busy || !resolvedCodebookId}
          onClick={async () => {
            const book = resolvedCodebookId;
            if (!book) return;
            setBusy(true);
            setError(null);
            setDone(null);
            try {
              const res = await fetch(
                `/api/v1/projects/${encodeURIComponent(projectId)}/codebooks/${encodeURIComponent(book)}/sample-chunks/from-analysis-chunk`,
                {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    analysisChunkId: chunkId,
                    notes: notes.trim() || undefined
                  })
                }
              );
              const j = (await res.json().catch(() => null)) as {
                error?: string;
                message?: string;
                skipped?: boolean;
                exampleChunk?: { id: string };
              } | null;
              if (res.status === 409 && j?.skipped) {
                setError(j.message ?? "Sample already exists for this text in that codebook.");
                return;
              }
              if (!res.ok) {
                setError(j?.error ?? `Request failed (${res.status})`);
                return;
              }
              setNotes("");
              setDone("Added to codebook samples.");
              router.refresh();
            } catch {
              setError("Request failed");
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? "Adding…" : "Add to codebook samples"}
        </Button>
      </div>
    </section>
  );
}
