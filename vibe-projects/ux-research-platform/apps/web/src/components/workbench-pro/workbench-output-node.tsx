"use client";

import type { CSSProperties } from "react";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import { cn } from "@web/lib/utils";

const HANDLE_HIT =
  "workbench-flow-handle !h-6 !w-6 !min-h-6 !min-w-6 !rounded-full !border-0 !bg-transparent";

export function WorkbenchOutputNode(props: NodeProps) {
  const { data, type, selected } = props;
  const label =
    typeof data?.label === "string" ? data.label : (type ?? "output");
  const typeLine =
    type === "output.synthesis"
      ? "Executive document"
      : type === "output.summary"
        ? "Executive summary"
        : type === "output.personas"
          ? "Personas"
          : (type ?? "output");
  const status =
    typeof data?.workflowJobStatus === "string"
      ? data.workflowJobStatus
      : null;

  const targetStyle: CSSProperties = {
    background:
      "radial-gradient(circle 6px at 50% 50%, rgb(196 181 253) 99%, transparent 100%)"
  };

  return (
    <div
      className={cn(
        "min-w-[140px] max-w-[200px] rounded-md border bg-card/95 px-2 py-2 text-left text-[11px] shadow-md transition-[box-shadow,border-color]",
        selected
          ? "border-violet-400 ring-2 ring-violet-400/80 ring-offset-2 ring-offset-background"
          : "border-violet-700/60"
      )}
    >
      <Handle
        type="target"
        position={Position.Left}
        id="default"
        className={HANDLE_HIT}
        style={targetStyle}
      />
      <div className="font-semibold text-foreground">{label}</div>
      <div className="mt-0.5 truncate text-[10px] text-muted-foreground">
        {typeLine}
      </div>
      {status ? (
        <div className="mt-2 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
          {status === "complete"
            ? "Done"
            : status === "running"
              ? "Running"
              : status === "failed"
                ? "Failed"
                : status === "canceled"
                  ? "Stopped"
                  : status === "queued"
                  ? "Queued"
                  : status}
        </div>
      ) : (
        <p className="mt-2 text-[10px] text-muted-foreground">
          Select for output
        </p>
      )}
    </div>
  );
}
