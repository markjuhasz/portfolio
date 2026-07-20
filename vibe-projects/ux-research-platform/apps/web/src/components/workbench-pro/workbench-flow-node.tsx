"use client";

import type { CSSProperties } from "react";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import { NODE_REGISTRY } from "@ux-platform/synthesis-workflow";
import { cn } from "@web/lib/utils";

/** 24×24 hit target; ~12px visible disk (plan: h-6 interactive, h-3 look). */
const HANDLE_HIT = {
  className:
    "workbench-flow-handle !h-6 !w-6 !min-h-6 !min-w-6 !rounded-full !border-0 !bg-transparent"
} as const;

export function WorkbenchFlowNode(props: NodeProps) {
  const { data, type, selected } = props;
  const label =
    typeof data?.label === "string" ? data.label : (type ?? "node");
  const reg = NODE_REGISTRY[type] ?? { inputs: {}, outputs: {} };
  const isEngine = type === "engine.llm";
  const hasTarget =
    Object.keys(reg.inputs).length > 0 || type.startsWith("output.");
  const hasSource = Object.keys(reg.outputs).length > 0;

  const defaultHandleStyle: CSSProperties = {
    background:
      "radial-gradient(circle 6px at 50% 50%, hsl(var(--muted-foreground)) 99%, transparent 100%)"
  };
  const skyHandleStyle: CSSProperties = {
    background:
      "radial-gradient(circle 6px at 50% 50%, rgb(56 189 248) 99%, transparent 100%)"
  };
  const amberHandleStyle: CSSProperties = {
    background:
      "radial-gradient(circle 6px at 50% 50%, rgb(251 191 36) 99%, transparent 100%)"
  };

  return (
    <div
      className={cn(
        "min-w-[150px] rounded-md border bg-card/95 px-2 py-2 text-left text-[11px] shadow-md transition-[box-shadow,border-color]",
        selected
          ? "border-sky-500 ring-2 ring-sky-400/90 ring-offset-2 ring-offset-background"
          : "border-border/55"
      )}
    >
      {type.startsWith("output.") && (
        <Handle
          type="target"
          position={Position.Left}
          id="default"
          className={HANDLE_HIT.className}
          style={defaultHandleStyle}
        />
      )}
      {!type.startsWith("output.") && hasTarget && !isEngine && (
        <Handle
          type="target"
          position={Position.Left}
          id="default"
          className={HANDLE_HIT.className}
          style={defaultHandleStyle}
        />
      )}
      {isEngine && (
        <>
          <Handle
            type="target"
            position={Position.Left}
            id="default"
            className={HANDLE_HIT.className}
            style={{ ...skyHandleStyle, top: "35%" }}
          />
          <Handle
            type="target"
            position={Position.Left}
            id="role"
            className={HANDLE_HIT.className}
            style={{ ...amberHandleStyle, top: "70%" }}
          />
        </>
      )}
      <div className="font-semibold capitalize text-foreground">{label}</div>
      <div className="mt-0.5 truncate text-[10px] text-muted-foreground">
        {type}
      </div>
      {hasSource && (
        <Handle
          type="source"
          position={Position.Right}
          id="default"
          className={HANDLE_HIT.className}
          style={defaultHandleStyle}
        />
      )}
    </div>
  );
}
