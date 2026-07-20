"use client";

import { useCallback, useMemo } from "react";
import { useNodes, useReactFlow, useStore, type Node } from "@xyflow/react";
import { X } from "lucide-react";

const MINIMAP_WIDTH = 260;
const MINIMAP_HEIGHT = 152;
const MINIMAP_PADDING = 18;
const NODE_FILL = "rgba(76, 29, 149, 0.18)";
const NODE_FILL_SELECTED = "rgba(168, 85, 247, 0.38)";
const NODE_STROKE = "rgba(107, 33, 168, 0.72)";
const VIEWPORT_FILL = "rgba(168, 85, 247, 0.18)";
const VIEWPORT_STROKE = "rgba(168, 85, 247, 0.95)";
const VIEWPORT_STROKE_WIDTH = 1.5;
const CANVAS_BG = "rgba(250, 250, 252, 0.96)";

function clampSize(value: number | undefined, fallback: number) {
  return Number.isFinite(value) && (value as number) > 0 ? (value as number) : fallback;
}

type Props = {
  onClose: () => void;
};

/**
 * Light overview map: sits to the right of the canvas toolbar (bottom-aligned in parent flex).
 */
export function WorkbenchFlowMinimap({ onClose }: Props) {
  const nodes = useNodes<Node>();
  const reactFlow = useReactFlow<Node>();
  const transform = useStore(s => s.transform);
  const flowWidth = useStore(s => s.width);
  const flowHeight = useStore(s => s.height);

  const centerViewportAt = useCallback(
    (x: number, y: number) => {
      const { zoom } = reactFlow.getViewport();
      void reactFlow.setCenter(x, y, { zoom, duration: 180 });
    },
    [reactFlow]
  );

  const minimapModel = useMemo(() => {
    const viewportX = Number.isFinite(transform[0]) && Number.isFinite(transform[2]) && transform[2] > 0
      ? -transform[0] / transform[2]
      : 0;
    const viewportY = Number.isFinite(transform[1]) && Number.isFinite(transform[2]) && transform[2] > 0
      ? -transform[1] / transform[2]
      : 0;
    const viewportWidth = clampSize(
      Number.isFinite(transform[2]) && transform[2] > 0 ? flowWidth / transform[2] : 0,
      1
    );
    const viewportHeight = clampSize(
      Number.isFinite(transform[2]) && transform[2] > 0 ? flowHeight / transform[2] : 0,
      1
    );

    const nodeRects = nodes.map(node => {
      const positionAbsolute = (node as Node & {
        positionAbsolute?: { x: number; y: number };
      }).positionAbsolute;
      const x = positionAbsolute?.x ?? node.position.x;
      const y = positionAbsolute?.y ?? node.position.y;
      const width = clampSize(node.measured?.width ?? node.width, 160);
      const height = clampSize(node.measured?.height ?? node.height, 56);

      return {
        id: node.id,
        x,
        y,
        width,
        height,
        selected: !!node.selected
      };
    });

    let minX = viewportX;
    let minY = viewportY;
    let maxX = viewportX + viewportWidth;
    let maxY = viewportY + viewportHeight;

    for (const rect of nodeRects) {
      minX = Math.min(minX, rect.x);
      minY = Math.min(minY, rect.y);
      maxX = Math.max(maxX, rect.x + rect.width);
      maxY = Math.max(maxY, rect.y + rect.height);
    }

    const boundsWidth = Math.max(maxX - minX, 1);
    const boundsHeight = Math.max(maxY - minY, 1);
    const drawableWidth = MINIMAP_WIDTH - MINIMAP_PADDING * 2;
    const drawableHeight = MINIMAP_HEIGHT - MINIMAP_PADDING * 2;
    const scale = Math.min(drawableWidth / boundsWidth, drawableHeight / boundsHeight);
    const offsetX = (MINIMAP_WIDTH - boundsWidth * scale) / 2;
    const offsetY = (MINIMAP_HEIGHT - boundsHeight * scale) / 2;
    const projectX = (x: number) => offsetX + (x - minX) * scale;
    const projectY = (y: number) => offsetY + (y - minY) * scale;

    return {
      nodeRects: nodeRects.map(rect => ({
        ...rect,
        drawX: projectX(rect.x),
        drawY: projectY(rect.y),
        drawWidth: Math.max(rect.width * scale, 6),
        drawHeight: Math.max(rect.height * scale, 6)
      })),
      viewport: {
        x: projectX(viewportX),
        y: projectY(viewportY),
        width: Math.max(viewportWidth * scale, 10),
        height: Math.max(viewportHeight * scale, 10)
      },
      toFlowPosition(clientX: number, clientY: number, rect: DOMRect) {
        const localX = ((clientX - rect.left) / rect.width) * MINIMAP_WIDTH;
        const localY = ((clientY - rect.top) / rect.height) * MINIMAP_HEIGHT;

        return {
          x: minX + (localX - offsetX) / scale,
          y: minY + (localY - offsetY) / scale
        };
      }
    };
  }, [flowHeight, flowWidth, nodes, transform]);

  return (
    <div className="w-[260px] max-w-full min-w-[200px] shrink-0 overflow-hidden rounded-lg border border-zinc-200 bg-white text-zinc-900 shadow-lg">
      <div className="flex h-7 shrink-0 items-center justify-end border-b border-zinc-200 bg-zinc-50/80 px-1">
        <button
          type="button"
          className="inline-flex h-6 w-6 items-center justify-center rounded-md text-zinc-500 transition-colors hover:bg-zinc-200/80 hover:text-zinc-900"
          onClick={onClose}
          aria-label="Hide minimap"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      <svg
        viewBox={`0 0 ${MINIMAP_WIDTH} ${MINIMAP_HEIGHT}`}
        className="block h-[152px] w-full cursor-pointer"
        role="img"
        aria-label="Workflow overview. Click to center the canvas."
        onClick={event => {
          const rect = event.currentTarget.getBoundingClientRect();
          const position = minimapModel.toFlowPosition(event.clientX, event.clientY, rect);
          centerViewportAt(position.x, position.y);
        }}
      >
        <rect
          x="0"
          y="0"
          width={MINIMAP_WIDTH}
          height={MINIMAP_HEIGHT}
          fill={CANVAS_BG}
        />
        {minimapModel.nodeRects.map(rect => (
          <rect
            key={rect.id}
            x={rect.drawX}
            y={rect.drawY}
            width={rect.drawWidth}
            height={rect.drawHeight}
            rx="4"
            fill={rect.selected ? NODE_FILL_SELECTED : NODE_FILL}
            stroke={NODE_STROKE}
            strokeWidth="1"
            vectorEffect="non-scaling-stroke"
            onClick={event => {
              event.stopPropagation();
              centerViewportAt(rect.x + rect.width / 2, rect.y + rect.height / 2);
            }}
          />
        ))}
        <rect
          x={minimapModel.viewport.x}
          y={minimapModel.viewport.y}
          width={minimapModel.viewport.width}
          height={minimapModel.viewport.height}
          rx="6"
          fill={VIEWPORT_FILL}
          stroke={VIEWPORT_STROKE}
          strokeWidth={VIEWPORT_STROKE_WIDTH}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </div>
  );
}
