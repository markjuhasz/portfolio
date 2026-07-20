"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { cn } from "@web/lib/utils";

type Pair = {
  codeAId: string;
  codeALabel: string;
  codeBId: string;
  codeBLabel: string;
  chunkCount: number;
  normalizedScore: number | null;
};

const W = 520;
const H = 400;
const CX = W / 2;
const CY = H / 2;
const R = Math.min(W, H) * 0.36;
/** Unrelated edges / nodes while a node or pair is hovered */
const DIM_OPACITY = 0.1;
const EDGE_STROKE_BASE = 0.45;
const TOP_PAIR_COUNT = 10;

function pairKey(a: string, b: string) {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

function edgeTouchesFocus(
  p: Pair,
  hoveredNodeId: string | null,
  hoveredPair: { a: string; b: string } | null
) {
  if (hoveredPair) {
    const { a, b } = hoveredPair;
    return (
      (p.codeAId === a && p.codeBId === b) || (p.codeAId === b && p.codeBId === a)
    );
  }
  if (hoveredNodeId) {
    return p.codeAId === hoveredNodeId || p.codeBId === hoveredNodeId;
  }
  return true;
}

function nodeTouchesFocus(
  id: string,
  hoveredNodeId: string | null,
  hoveredPair: { a: string; b: string } | null,
  neighborIds: Set<string> | null
) {
  if (hoveredPair) {
    return id === hoveredPair.a || id === hoveredPair.b;
  }
  if (hoveredNodeId) {
    return id === hoveredNodeId || (neighborIds?.has(id) ?? false);
  }
  return true;
}

export function CodingCooccurrenceNetwork({ projectId }: { projectId: string }) {
  const [pairs, setPairs] = useState<Pair[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [hoveredPair, setHoveredPair] = useState<{ a: string; b: string } | null>(
    null
  );

  const load = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const res = await fetch(`/api/v1/projects/${projectId}/codes/cooccurrence?limit=60`);
      const j = (await res.json()) as { pairs?: Pair[]; error?: string };
      if (!res.ok) throw new Error(j.error || `HTTP ${res.status}`);
      setPairs(Array.isArray(j.pairs) ? j.pairs : []);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setPairs([]);
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    void load();
  }, [load]);

  const { nodes, pos, maxCount } = useMemo(() => {
    const idToLabel = new Map<string, string>();
    for (const p of pairs) {
      idToLabel.set(p.codeAId, p.codeALabel);
      idToLabel.set(p.codeBId, p.codeBLabel);
    }
    const ids = [...idToLabel.keys()].sort((a, b) =>
      (idToLabel.get(a) ?? "").localeCompare(idToLabel.get(b) ?? "", undefined, {
        sensitivity: "base"
      })
    );
    const pos = new Map<string, { x: number; y: number }>();
    const n = Math.max(1, ids.length);
    ids.forEach((id, i) => {
      const ang = (i / n) * Math.PI * 2 - Math.PI / 2;
      pos.set(id, {
        x: CX + R * Math.cos(ang),
        y: CY + R * Math.sin(ang)
      });
    });
    const maxCount = pairs.reduce((m, p) => Math.max(m, p.chunkCount), 0) || 1;
    return { nodes: ids, pos, maxCount };
  }, [pairs]);

  const idToLabel = useMemo(() => {
    const m = new Map<string, string>();
    for (const p of pairs) {
      m.set(p.codeAId, p.codeALabel);
      m.set(p.codeBId, p.codeBLabel);
    }
    return m;
  }, [pairs]);

  const neighborIds = useMemo(() => {
    if (!hoveredNodeId || hoveredPair) return null;
    const n = new Set<string>();
    for (const p of pairs) {
      if (p.codeAId === hoveredNodeId) n.add(p.codeBId);
      else if (p.codeBId === hoveredNodeId) n.add(p.codeAId);
    }
    return n;
  }, [pairs, hoveredNodeId, hoveredPair]);

  const topPairs = useMemo(() => {
    const seen = new Set<string>();
    const unique: Pair[] = [];
    for (const p of [...pairs].sort((x, y) => y.chunkCount - x.chunkCount)) {
      const k = pairKey(p.codeAId, p.codeBId);
      if (seen.has(k)) continue;
      seen.add(k);
      unique.push(p);
      if (unique.length >= TOP_PAIR_COUNT) break;
    }
    return unique;
  }, [pairs]);

  if (loading) {
    return (
      <p className="text-xs text-muted-foreground">Loading co-occurrence network…</p>
    );
  }

  if (err) {
    return <p className="text-xs text-red-400">{err}</p>;
  }

  if (pairs.length === 0 || nodes.length === 0) {
    return (
      <p className="text-xs text-muted-foreground">
        No co-occurrence pairs yet. Run coding workflows, then call the co-occurrence endpoint with{" "}
        <code className="text-foreground/80">recompute=1</code> once if needed.
      </p>
    );
  }

  return (
    <div
      className="space-y-4"
      onMouseLeave={() => {
        setHoveredNodeId(null);
        setHoveredPair(null);
      }}
    >
      <p className="text-[11px] text-muted-foreground">
        Edges show codes that co-occur on the same chunk (top pairs by chunk count). Layout is a
        readable ring; thickness reflects co-occurrence strength.
      </p>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-auto w-full max-w-full rounded border border-border/40 bg-background/30"
        aria-label="Code co-occurrence network"
      >
        {pairs.map((p, i) => {
          const a = pos.get(p.codeAId);
          const b = pos.get(p.codeBId);
          if (!a || !b) return null;
          const t = 0.12 + (0.88 * p.chunkCount) / maxCount;
          const touches = edgeTouchesFocus(p, hoveredNodeId, hoveredPair);
          const strokeOpacity = touches
            ? EDGE_STROKE_BASE
            : EDGE_STROKE_BASE * DIM_OPACITY;
          return (
            <line
              key={`${p.codeAId}-${p.codeBId}-${i}`}
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              stroke="hsl(160 55% 42%)"
              strokeOpacity={strokeOpacity}
              strokeWidth={1 + t * 5}
              strokeLinecap="round"
              style={{ transition: "stroke-opacity 0.2s ease" }}
            />
          );
        })}
        {nodes.map(id => {
          const pt = pos.get(id);
          if (!pt) return null;
          const label = idToLabel.get(id) ?? id;
          const focused = nodeTouchesFocus(id, hoveredNodeId, hoveredPair, neighborIds);
          const gOpacity = focused ? 1 : DIM_OPACITY;
          return (
            <g
              key={id}
              style={{
                opacity: gOpacity,
                transition: "opacity 0.2s ease",
                cursor: "default"
              }}
              onMouseEnter={() => {
                setHoveredNodeId(id);
                setHoveredPair(null);
              }}
              onMouseLeave={() => setHoveredNodeId(null)}
            >
              <circle
                cx={pt.x}
                cy={pt.y}
                r={14}
                className="fill-transparent"
              />
              <circle
                cx={pt.x}
                cy={pt.y}
                r={9}
                className="fill-card stroke-border/60 pointer-events-none"
                strokeWidth={1}
              />
              <text
                x={pt.x}
                y={pt.y + 22}
                textAnchor="middle"
                fill="currentColor"
                style={{ fontSize: "9px" }}
                className="pointer-events-none text-foreground/85"
              >
                {label.length > 18 ? `${label.slice(0, 16)}…` : label}
              </text>
            </g>
          );
        })}
      </svg>

      <div className="space-y-2 border-t border-border/25 pt-4">
        <h3 className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground/80">
          Top co-occurring code pairs
        </h3>
        <div className="flex flex-wrap gap-2">
          {topPairs.map(p => (
            <button
              key={pairKey(p.codeAId, p.codeBId)}
              type="button"
              className={cn(
                "rounded border border-border/50 bg-background/60 px-2 py-1 text-left text-[11px] text-foreground/90",
                "hover:bg-background/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
              )}
              title={
                p.normalizedScore != null
                  ? `Score ${p.normalizedScore.toFixed(2)} · ${p.chunkCount} chunks`
                  : `${p.chunkCount} chunks`
              }
              onMouseEnter={() => {
                setHoveredPair({ a: p.codeAId, b: p.codeBId });
                setHoveredNodeId(null);
              }}
              onMouseLeave={() => setHoveredPair(null)}
              onFocus={() => {
                setHoveredPair({ a: p.codeAId, b: p.codeBId });
                setHoveredNodeId(null);
              }}
              onBlur={() => setHoveredPair(null)}
            >
              <span className="font-medium text-foreground">{p.codeALabel}</span>{" "}
              <span className="text-muted-foreground">+</span>{" "}
              <span className="font-medium text-foreground">{p.codeBLabel}</span>{" "}
              <span className="tabular-nums text-muted-foreground">{p.chunkCount}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
