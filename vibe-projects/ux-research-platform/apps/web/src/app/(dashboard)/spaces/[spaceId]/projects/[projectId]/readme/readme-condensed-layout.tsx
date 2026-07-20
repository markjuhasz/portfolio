"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronDown } from "lucide-react";

import { DocumentMarkdown } from "@web/components/document-markdown";
import { cn } from "@web/lib/utils";
import { projectReadmeHubLinks } from "@web/lib/project-entity-links";

type Props = {
  condensedMarkdown: string;
  restMarkdown: string;
  spaceId: string;
  projectId: string;
};

export function ReadmeCondensedLayout({
  condensedMarkdown,
  restMarkdown,
  spaceId,
  projectId
}: Props) {
  const [fullOpen, setFullOpen] = useState(false);
  const hub = projectReadmeHubLinks(spaceId, projectId);
  const hasRest = restMarkdown.trim().length > 0;

  return (
    <div className="space-y-4">
      <div className="rounded-xl bg-card/55 p-4 ring-1 ring-border/25">
        <div className="mb-3 flex flex-wrap gap-2">
          {hub.map(({ href, label }) => (
            <Link
              key={href}
              href={href}
              className={cn(
                "inline-flex items-center rounded-md border border-border/30 bg-muted/25 px-2.5 py-1.5 text-xs font-medium text-foreground/90",
                "transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
              )}
            >
              {label}
            </Link>
          ))}
        </div>
        <div className="min-w-0 [&_h2]:mt-4 [&_h2]:first:mt-0 [&_h2]:text-lg [&_p:first-child]:mt-0">
          {condensedMarkdown.trim() ? (
            <DocumentMarkdown content={condensedMarkdown} />
          ) : (
            <p className="text-sm text-muted-foreground">
              No README body in the current revision yet. Add markdown in the editor below, or
              run <strong>Generate initial README</strong> / <strong>Refresh from project</strong>.
            </p>
          )}
        </div>
      </div>

      {hasRest && (
        <div className="rounded-xl bg-muted/20 ring-1 ring-border/20">
          <button
            type="button"
            onClick={() => setFullOpen(o => !o)}
            className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left text-sm font-medium text-foreground hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
          >
            <span>{fullOpen ? "Hide full README" : "Show full README"}</span>
            <ChevronDown
              className={cn(
                "size-4 shrink-0 text-muted-foreground transition-transform",
                fullOpen && "rotate-180"
              )}
              aria-hidden
            />
          </button>
          {fullOpen && (
            <div className="border-t border-border/25 px-4 pb-4 pt-2">
              <DocumentMarkdown content={restMarkdown} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
