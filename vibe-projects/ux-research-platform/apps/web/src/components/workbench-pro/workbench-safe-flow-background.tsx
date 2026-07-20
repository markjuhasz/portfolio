"use client";

import { Background, BackgroundVariant, useStore } from "@xyflow/react";
import {
  WorkbenchDotHighlight,
  WORKBENCH_DOT_GRID_GAP,
  WORKBENCH_DOT_PATTERN_SIZE
} from "./workbench-dot-highlight";

type Props = {
  baseDotColor: string;
  pointer: { x: number; y: number };
};

function isSafeViewportTransform(t: readonly [number, number, number]): boolean {
  return (
    Number.isFinite(t[0]) &&
    Number.isFinite(t[1]) &&
    Number.isFinite(t[2]) &&
    t[2] > 0
  );
}

/**
 * Renders Background + dot highlight only once the flow store has a finite pan/zoom.
 * Avoids `<pattern x={NaN}>` from React Flow when transform is briefly invalid during mount.
 */
export function WorkbenchSafeFlowBackground({ baseDotColor, pointer }: Props) {
  const transform = useStore(s => s.transform);
  if (!isSafeViewportTransform(transform)) return null;

  return (
    <>
      <Background
        variant={BackgroundVariant.Dots}
        gap={WORKBENCH_DOT_GRID_GAP}
        size={WORKBENCH_DOT_PATTERN_SIZE}
        color={baseDotColor}
        bgColor="transparent"
      />
      <WorkbenchDotHighlight pointer={pointer} />
    </>
  );
}
