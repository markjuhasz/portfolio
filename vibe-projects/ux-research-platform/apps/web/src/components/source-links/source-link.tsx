"use client";

import type { ReactNode } from "react";

import Link from "next/link";

import { cn } from "@web/lib/utils";
import { sourceHref, sourceRefAriaLabel, type SourceRef } from "@web/lib/source-links";

export type SourceLinkProps = {
  spaceId: string;
  projectId: string;
  sourceRef: SourceRef;
  /** Visible text; falls back to a short default per kind */
  children?: ReactNode;
  className?: string;
  /** `block` allows multi-line clamped excerpt (e.g. chunk preview in tables). */
  layout?: "chip" | "block";
  /** Native title tooltip (e.g. full chunk text). */
  title?: string;
};

const defaultLabel: Record<SourceRef["kind"], string> = {
  interview: "Interview",
  feedback: "Feedback session",
  chunk: "Chunk",
  highlight: "Highlight",
  observation: "Observation",
  theme: "Theme",
  recommendation: "Recommendation",
  participant: "Participant"
};

export function SourceLink({
  spaceId,
  projectId,
  sourceRef,
  children,
  className,
  layout = "chip",
  title: titleProp
}: SourceLinkProps) {
  const href = sourceHref(spaceId, projectId, sourceRef);
  if (!href) return null;

  const aria = sourceRefAriaLabel(sourceRef);
  const text = children ?? sourceRef.label ?? defaultLabel[sourceRef.kind];
  const titleAttr = titleProp ?? (typeof text === "string" ? text : aria);

  return (
    <Link
      href={href}
      aria-label={aria}
      title={titleAttr}
      className={cn(
        layout === "chip"
          ? "inline-flex max-w-full items-center rounded-md bg-muted/50 px-2 py-1 text-[11px] font-medium text-foreground transition-colors hover:bg-muted/80 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          : "inline-flex max-w-full items-start rounded-md bg-muted/50 px-2 py-1 text-[10px] font-medium leading-snug text-foreground transition-colors hover:bg-muted/80 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        className
      )}
    >
      <span
        className={cn(
          "min-w-0",
          layout === "chip" ? "truncate" : "line-clamp-2 whitespace-normal break-words text-left"
        )}
      >
        {text}
      </span>
    </Link>
  );
}
