"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type Suggestion = {
  id: string;
  status: string;
  confidence: number | null;
  rationale: string | null;
  code: { id: string; label: string; description: string | null };
};

type Props = {
  projectId: string;
  chunkId: string;
  quoteId: string | null;
  spaceId: string;
};

export function ChunkSuggestionReview({ projectId, chunkId, quoteId, spaceId }: Props) {
  const [rows, setRows] = useState<Suggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setErr(null);
    try {
      const res = await fetch(`/api/v1/projects/${projectId}/chunks/${chunkId}/suggestions`);
      const data = (await res.json()) as { suggestions?: Suggestion[]; error?: string };
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      setRows(Array.isArray(data.suggestions) ? data.suggestions : []);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }

  async function generate() {
    setLoading(true);
    setErr(null);
    try {
      const res = await fetch(`/api/v1/projects/${projectId}/chunks/${chunkId}/suggestions`, {
        method: "POST"
      });
      const data = (await res.json()) as { suggestions?: Suggestion[]; error?: string };
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      setRows(Array.isArray(data.suggestions) ? data.suggestions : []);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }

  async function resolve(id: string, action: "accept" | "reject") {
    const res = await fetch(`/api/v1/projects/${projectId}/code-suggestions/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action })
    });
    if (!res.ok) return;
    setRows(prev => prev.map(r => (r.id === id ? { ...r, status: action === "accept" ? "accepted" : "rejected" } : r)));
  }

  useEffect(() => {
    void load();
  }, [projectId, chunkId]);

  return (
    <section className="rounded-md border border-border/40 bg-background/40 p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
          AI coding suggestions {quoteId ? `(${quoteId})` : ""}
        </h2>
        <button
          type="button"
          onClick={generate}
          disabled={loading}
          className="rounded border border-border/50 px-2 py-1 text-[11px] text-foreground hover:bg-muted disabled:opacity-50"
        >
          Suggest codes
        </button>
      </div>
      {err ? <p className="text-xs text-red-400">{err}</p> : null}
      {loading ? <p className="text-xs text-muted-foreground">Loading suggestions…</p> : null}
      {!loading && rows.length === 0 ? (
        <p className="text-xs text-muted-foreground">No suggestions yet.</p>
      ) : (
        <ul className="space-y-2">
          {rows.map(s => (
            <li key={s.id} className="rounded border border-border/40 bg-card/40 p-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs text-foreground">
                  <span className="font-medium">{s.code.label}</span>
                  {s.confidence != null ? (
                    <span className="ml-2 text-muted-foreground">{Math.round(s.confidence * 100)}%</span>
                  ) : null}
                </div>
                <div className="flex items-center gap-1">
                  <span className="text-[10px] uppercase text-muted-foreground">{s.status}</span>
                  {s.status === "pending" ? (
                    <>
                      <button
                        type="button"
                        onClick={() => resolve(s.id, "accept")}
                        className="rounded border border-emerald-700/70 px-1.5 py-0.5 text-[10px] text-tertiary hover:bg-emerald-900/20"
                      >
                        Accept
                      </button>
                      <button
                        type="button"
                        onClick={() => resolve(s.id, "reject")}
                        className="rounded border border-rose-700/70 px-1.5 py-0.5 text-[10px] text-rose-300 hover:bg-rose-900/20"
                      >
                        Reject
                      </button>
                    </>
                  ) : null}
                </div>
              </div>
              {s.rationale ? <p className="mt-1 text-[11px] text-muted-foreground">{s.rationale}</p> : null}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-[10px] text-muted-foreground">
        Suggestions reference codes in your project codebooks. Edit definitions, merge duplicates, or
        deprecate codes in{" "}
        <Link
          href={`/spaces/${spaceId}/projects/${projectId}/processing/codebook`}
          className="text-sky-400 hover:underline"
        >
          Processing / Codebook
        </Link>
        .
      </p>
    </section>
  );
}
