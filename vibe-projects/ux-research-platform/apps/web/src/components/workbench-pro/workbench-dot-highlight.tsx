"use client";

import { useId, useMemo, type CSSProperties } from "react";
import { useStore } from "@xyflow/react";
import { useTheme } from "next-themes";
import { cn } from "@web/lib/utils";

/** Grid spacing for the dot background; must match `<Background gap={…} />` in `pro-workbench`. */
export const WORKBENCH_DOT_GRID_GAP = 16;

/** Dot pattern size; must match `<Background size={…} />` (scales with zoom; too small disappears when zoomed out). */
export const WORKBENCH_DOT_PATTERN_SIZE = 2;

const containerStyle: CSSProperties = {
  position: "absolute",
  width: "100%",
  height: "100%",
  top: 0,
  left: 0
};

type Props = {
  /** Pointer position relative to the React Flow wrapper (same box as `react-flow__background`). */
  pointer: { x: number; y: number };
};

/**
 * Second dot layer: same grid as Background, masked so only dots near the cursor show.
 * Keeps the pane background unchanged; only adds brighter dots in a soft radius.
 */
export function WorkbenchDotHighlight({ pointer }: Props) {
  const transform = useStore(s => s.transform);
  const rfId = useStore(s => s.rfId);
  const rawId = useId().replace(/:/g, "");
  const { resolvedTheme } = useTheme();

  const ids = useMemo(
    () => ({
      mask: `wb-mask-${rfId}-${rawId}`,
      grad: `wb-grad-${rfId}-${rawId}`,
      pattern: `wb-hi-${rfId}-${rawId}`
    }),
    [rfId, rawId]
  );

  const highlightFill =
    resolvedTheme === "light"
      ? "rgba(0, 0, 0, 0.38)"
      : "rgba(255, 255, 255, 0.42)";

  const gap = WORKBENCH_DOT_GRID_GAP;
  const patternSize = WORKBENCH_DOT_PATTERN_SIZE;
  const tx = Number.isFinite(transform[0]) ? transform[0] : 0;
  const ty = Number.isFinite(transform[1]) ? transform[1] : 0;
  const zoom =
    Number.isFinite(transform[2]) && transform[2] > 0 ? transform[2] : 1;
  const gapXY: [number, number] = [gap, gap];
  const scaledGap: [number, number] = [
    Math.max(gapXY[0] * zoom, 0.001),
    Math.max(gapXY[1] * zoom, 0.001)
  ];
  const scaledSize = Math.max(patternSize * zoom, 0.001);
  const offsetXY: [number, number] = [0, 0];
  /* Match @xyflow Background: `(o * zoom) || (1 + gap/2)` when offset is 0 */
  const scaledOffset: [number, number] = [
    offsetXY[0] * zoom || 1 + scaledGap[0] / 2,
    offsetXY[1] * zoom || 1 + scaledGap[1] / 2
  ];
  const patX = ((tx % scaledGap[0]) + scaledGap[0]) % scaledGap[0];
  const patY = ((ty % scaledGap[1]) + scaledGap[1]) % scaledGap[1];
  const cx = Number.isFinite(pointer.x) ? pointer.x : 0;
  const cy = Number.isFinite(pointer.y) ? pointer.y : 0;

  return (
    <svg
      className={cn("react-flow__background workbench-pro-dot-highlight")}
      style={{
        ...containerStyle,
        backgroundColor: "transparent",
        pointerEvents: "none",
        zIndex: -1
      }}
      data-testid="wb-dot-highlight"
    >
      <defs>
        <radialGradient
          id={ids.grad}
          cx={cx}
          cy={cy}
          r="102"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="white" />
          <stop offset="45%" stopColor="white" stopOpacity="0.65" />
          <stop offset="100%" stopColor="black" />
        </radialGradient>
        <mask id={ids.mask}>
          <rect width="100%" height="100%" fill={`url(#${ids.grad})`} />
        </mask>
        <pattern
          id={ids.pattern}
          x={patX}
          y={patY}
          width={scaledGap[0]}
          height={scaledGap[1]}
          patternUnits="userSpaceOnUse"
          patternTransform={`translate(-${scaledOffset[0]},-${scaledOffset[1]})`}
        >
          <circle
            cx={scaledSize / 2}
            cy={scaledSize / 2}
            r={scaledSize / 2}
            fill={highlightFill}
          />
        </pattern>
      </defs>
      <rect
        x="0"
        y="0"
        width="100%"
        height="100%"
        fill={`url(#${ids.pattern})`}
        mask={`url(#${ids.mask})`}
      />
    </svg>
  );
}
