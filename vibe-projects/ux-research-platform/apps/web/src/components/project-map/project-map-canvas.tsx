"use client";

import { useEffect, useMemo, useState } from "react";

type Connector = {
  id: string;
  fromNodeId: string;
  toNodeId: string;
  polarity: "PROVES" | "DISPROVES" | "NEUTRAL";
};

type Anchor = { x: number; y: number };
type Branch = {
  id: string;
  to: Anchor;
};
type SentimentGroup = {
  id: string;
  from: Anchor;
  polarity: Connector["polarity"];
  trunkX: number;
  branches: Branch[];
};

type Props = {
  containerId: string;
  connectors: Connector[];
};

function colorForPolarity(polarity: Connector["polarity"]): string {
  if (polarity === "PROVES") return "#10b981";
  if (polarity === "DISPROVES") return "#f87171";
  return "#94a3b8";
}

export function ProjectMapCanvas({ containerId, connectors }: Props) {
  const [groups, setGroups] = useState<SentimentGroup[]>([]);
  const [dims, setDims] = useState({ width: 0, height: 0 });

  const sorted = useMemo(
    () => [...connectors].sort((a, b) => a.id.localeCompare(b.id)),
    [connectors]
  );

  useEffect(() => {
    const root = document.getElementById(containerId);
    if (!root) return;

    const measure = () => {
      const rootRect = root.getBoundingClientRect();
      const grouped = new Map<string, SentimentGroup>();
      const polarityYOffset: Record<Connector["polarity"], number> = {
        PROVES: -12,
        NEUTRAL: 0,
        DISPROVES: 12
      };

      for (const edge of sorted) {
        const from = root.querySelector<HTMLElement>(`[data-node-id="${edge.fromNodeId}"]`);
        const to = root.querySelector<HTMLElement>(`[data-node-id="${edge.toNodeId}"]`);
        if (!from || !to) continue;
        const fromRect = from.getBoundingClientRect();
        const toRect = to.getBoundingClientRect();
        const sourceY =
          fromRect.top - rootRect.top + fromRect.height / 2 + polarityYOffset[edge.polarity];
        const targetY = toRect.top - rootRect.top + toRect.height / 2;
        const sourceX = fromRect.right - rootRect.left;
        const targetX = toRect.left - rootRect.left;
        const key = `${edge.fromNodeId}:${edge.polarity}`;
        const current = grouped.get(key);
        if (!current) {
          grouped.set(key, {
            id: key,
            polarity: edge.polarity,
            from: { x: sourceX, y: sourceY },
            trunkX: Math.min(sourceX + 78, targetX - 24),
            branches: [{ id: edge.id, to: { x: targetX, y: targetY } }]
          });
        } else {
          current.trunkX = Math.min(current.trunkX, Math.min(sourceX + 78, targetX - 24));
          current.branches.push({ id: edge.id, to: { x: targetX, y: targetY } });
        }
      }
      setDims({ width: rootRect.width, height: rootRect.height });
      setGroups([...grouped.values()]);
    };

    measure();
    const ro = new ResizeObserver(() => measure());
    ro.observe(root);
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [containerId, sorted]);

  return (
    <svg
      className="pointer-events-none absolute inset-0 z-0"
      width={dims.width}
      height={dims.height}
      aria-hidden
    >
      {groups.map(group => {
        const ys = [group.from.y, ...group.branches.map(branch => branch.to.y)];
        const yMin = Math.min(...ys);
        const yMax = Math.max(...ys);
        return (
          <g key={group.id}>
            <circle
              cx={group.from.x}
              cy={group.from.y}
              r={3}
              fill={colorForPolarity(group.polarity)}
              opacity={0.95}
            />
            <path
              d={`M ${group.from.x} ${group.from.y} L ${group.trunkX} ${group.from.y}`}
              fill="none"
              stroke={colorForPolarity(group.polarity)}
              strokeWidth={1.5}
              strokeOpacity={0.9}
              strokeDasharray={group.polarity === "DISPROVES" ? "6 4" : undefined}
            />
            {yMax !== yMin && (
              <path
                d={`M ${group.trunkX} ${yMin} L ${group.trunkX} ${yMax}`}
                fill="none"
                stroke={colorForPolarity(group.polarity)}
                strokeWidth={1.5}
                strokeOpacity={0.9}
                strokeDasharray={group.polarity === "DISPROVES" ? "6 4" : undefined}
              />
            )}
            {group.branches.map(branch => (
              <path
                key={branch.id}
                d={`M ${group.trunkX} ${branch.to.y} L ${branch.to.x} ${branch.to.y}`}
                fill="none"
                stroke={colorForPolarity(group.polarity)}
                strokeWidth={1.5}
                strokeOpacity={0.9}
                strokeDasharray={group.polarity === "DISPROVES" ? "6 4" : undefined}
              />
            ))}
          </g>
        );
      })}
    </svg>
  );
}

